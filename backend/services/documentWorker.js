const fs = require('fs');
const Document = require('../models/Document');
const Reminder = require('../models/Reminder');
const { JobQueue } = require('../core/os/JobQueue');
const { decryptFileToBuffer } = require('../core/os/StreamCrypto');
const { PipelineStep, DocumentPipeline } = require('../core/patterns/DocumentPipeline');
const { eventBus, EVENTS } = require('../core/patterns/DomainEventBus');
const { REMINDER_STATES, getReminderTypeForCategory } = require('../core/patterns/ReminderStateMachine');
const { PiiFirewall } = require('../core/security/PiiFirewall');
const { extractTextFromBuffer } = require('./ocr');
const { classifyDocument } = require('./classification');
const { extractFields } = require('./extraction');
const { generateSummary } = require('./summary');
const config = require('../config/env');

// Bounded-concurrency OS job queue for CPU-heavy OCR & AI extraction
const ocrQueue = new JobQueue({
  name: 'document-intelligence',
  concurrency: config.ocrWorkerConcurrency,
  maxRetries: 2,
  baseRetryMs: 800
});

// Chain of Responsibility Steps
class LoadFileBufferStep extends PipelineStep {
  constructor() { super('loading_file'); }
  async execute(ctx) {
    if (ctx.encryptedPath && ctx.encryptionMeta?.isEncrypted) {
      ctx.fileBuffer = await decryptFileToBuffer(ctx.encryptedPath, ctx.encryptionMeta);
    } else if (ctx.tempFilePath && fs.existsSync(ctx.tempFilePath)) {
      ctx.fileBuffer = await fs.promises.readFile(ctx.tempFilePath);
    } else if (ctx.remoteUrl) {
      const response = await fetch(ctx.remoteUrl);
      if (!response.ok) throw new Error(`Failed to fetch remote file (${response.status})`);
      ctx.fileBuffer = Buffer.from(await response.arrayBuffer());
    } else {
      throw new Error('No readable file source available for OCR processing');
    }
  }
}

class ExtractTextStep extends PipelineStep {
  constructor() { super('ocr_extraction'); }
  async execute(ctx) {
    ctx.ocrText = await extractTextFromBuffer(ctx.fileBuffer, ctx.mimeType);
    ctx.doc.ocrText = ctx.ocrText;
    // Release raw buffer promptly for GC
    ctx.fileBuffer = null;
  }
}

class PiiRedactionStep extends PipelineStep {
  constructor() { super('pii_redaction'); }
  async execute(ctx) {
    const firewall = new PiiFirewall();
    ctx.redactedText = firewall.redactText(ctx.ocrText || '');
    ctx.redactionStats = firewall.getSummary();
  }
}

class ClassifyStep extends PipelineStep {
  constructor() { super('classification'); }
  async execute(ctx) {
    if (!ctx.requestedCategory || ctx.requestedCategory === 'Auto-Detect') {
      ctx.finalCategory = await classifyDocument(ctx.redactedText || ctx.ocrText, ctx.doc.name);
    } else {
      ctx.finalCategory = ctx.requestedCategory;
    }
    ctx.doc.category = ctx.finalCategory;
  }
}

class ExtractFieldsStep extends PipelineStep {
  constructor() { super('field_extraction'); }
  async execute(ctx) {
    // Run extractor on local OCR text (Gemini returns null for missing fields, never fake PII)
    const { extractedData, fieldMeta, expiryDate } = await extractFields(ctx.ocrText, ctx.finalCategory);
    ctx.extractedData = extractedData;
    ctx.doc.extractedData = extractedData;
    ctx.doc.fieldMeta = fieldMeta;

    if (expiryDate) {
      ctx.expiryDate = expiryDate;
      ctx.doc.expiryDate = expiryDate;

      const now = new Date();
      const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      if (expiryDate < now) ctx.doc.status = 'Expired';
      else if (expiryDate <= thirtyDays) ctx.doc.status = 'Expiring';
      else ctx.doc.status = 'Active';
    }
  }
}

class SummarizeStep extends PipelineStep {
  constructor() { super('summarization'); }
  async execute(ctx) {
    ctx.doc.summary = await generateSummary(ctx.redactedText || ctx.ocrText, ctx.finalCategory, ctx.extractedData);
  }
}

class SyncReminderStep extends PipelineStep {
  constructor() { super('reminder_sync'); }
  async execute(ctx) {
    if (!ctx.expiryDate) return;
    const reminderType = getReminderTypeForCategory(ctx.finalCategory);
    const existing = await Reminder.findOne({
      user: ctx.doc.user,
      document: ctx.doc._id,
      type: reminderType
    });

    if (!existing) {
      await Reminder.create({
        user: ctx.doc.user,
        document: ctx.doc._id,
        type: reminderType,
        title: `${reminderType} for ${ctx.doc.name}`,
        dueDate: ctx.expiryDate,
        status: REMINDER_STATES.PENDING
      });
    }
  }
}

const pipeline = new DocumentPipeline([
  new LoadFileBufferStep(),
  new ExtractTextStep(),
  new PiiRedactionStep(),
  new ClassifyStep(),
  new ExtractFieldsStep(),
  new SummarizeStep(),
  new SyncReminderStep()
]);

ocrQueue.registerProcessor(async (payload) => {
  const { docId, encryptedPath, tempFilePath, remoteUrl, mimeType, requestedCategory } = payload;

  const doc = await Document.findById(docId).select('+encryption.wrappedDek +encryption.iv +encryption.authTag');
  if (!doc) return;

  doc.processingStatus = 'processing';
  doc.processingStage = 'queued';
  await doc.save();

  const onStage = async (stage, state) => {
    doc.processingStage = stage;
    if (state === 'started') {
      await Document.findByIdAndUpdate(docId, { processingStage: stage });
    }
    eventBus.publish(EVENTS.DOCUMENT_STAGE, {
      userId: String(doc.user),
      docId: String(doc._id),
      stage,
      state,
      processingStatus: 'processing'
    });
  };

  try {
    await pipeline.run(
      {
        doc,
        encryptedPath,
        tempFilePath,
        remoteUrl,
        encryptionMeta: doc.encryption,
        mimeType,
        requestedCategory
      },
      onStage
    );

    doc.processingStatus = 'completed';
    doc.processingStage = 'completed';
    await doc.save();

    eventBus.publish(EVENTS.DOCUMENT_PROCESSED, {
      userId: String(doc.user),
      docId: String(doc._id),
      name: doc.name,
      category: doc.category,
      status: doc.status,
      processingStatus: 'completed'
    });
  } catch (err) {
    await Document.findByIdAndUpdate(docId, {
      processingStatus: 'failed',
      processingStage: 'failed',
      summary: 'Document intelligence failed. You can edit details manually.'
    });
    eventBus.publish(EVENTS.DOCUMENT_PROCESSED, {
      userId: String(doc.user),
      docId: String(doc._id),
      processingStatus: 'failed',
      error: err.message
    });
    throw err;
  } finally {
    // Cleanup temporary unencrypted staging file if any remains
    if (tempFilePath && fs.existsSync(tempFilePath)) {
      fs.promises.unlink(tempFilePath).catch(() => {});
    }
  }
});

module.exports = { ocrQueue, pipeline };
