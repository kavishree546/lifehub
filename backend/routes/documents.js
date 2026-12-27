const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;
const Document = require('../models/Document');
const Reminder = require('../models/Reminder');
const ShareLink = require('../models/ShareLink');
const EmergencyAccessRequest = require('../models/EmergencyAccessRequest');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { recordAudit } = require('../services/audit');
const { ocrQueue } = require('../services/documentWorker');
const { withOptionalTransaction } = require('../config/db');
const {
  hashFileStream,
  encryptFileStream,
  createDecryptReadStream
} = require('../core/os/StreamCrypto');
const { createSignedFileUrl, verifySignedFileQuery } = require('../core/security/SignedUrl');
const { eventBus, EVENTS } = require('../core/patterns/DomainEventBus');
const { Trie } = require('../core/dsa/Trie');
const { analyzeIdentityGraph } = require('../core/dsa/IdentityGraph');
const { analyzeVaultIntervals } = require('../core/dsa/IntervalAnalyzer');

let useCloudinary = false;
if (process.env.CLOUDINARY_URL) {
  try {
    cloudinary.config();
    useCloudinary = true;
    console.log('Cloudinary storage configured.');
  } catch (err) {
    console.error('Cloudinary config failed, using encrypted local vault storage:', err.message);
  }
}

const UPLOAD_DIR = path.join(__dirname, '../uploads');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const attachSignedUrl = (doc) => {
  const plain = doc.toObject ? doc.toObject() : { ...doc };
  delete plain.encryption?.wrappedDek;
  delete plain.encryption?.iv;
  delete plain.encryption?.authTag;
  plain.signedFileUrl = createSignedFileUrl(plain._id, { scope: 'owner', ttlSeconds: 600 });
  plain.fileUrl = plain.signedFileUrl;
  return plain;
};

// GET /api/documents/autocomplete?q= — Instant Prefix Trie autocomplete!
router.get('/autocomplete', protect, async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) return res.json({ success: true, suggestions: [] });

    const docs = await Document.find({ user: req.user._id })
      .select('name category tags')
      .lean();

    const trie = Trie.fromDocuments(docs);
    const suggestions = trie.searchPrefix(query, 8);
    return res.json({ success: true, suggestions });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error computing autocomplete' });
  }
});

// GET /api/documents/identity-graph — Union-Find + Levenshtein + KYC Readiness!
router.get('/identity-graph', protect, async (req, res) => {
  try {
    const docs = await Document.find({ user: req.user._id }).lean();
    const reminders = await Reminder.find({ user: req.user._id }).lean();
    const graph = analyzeIdentityGraph(docs);
    const intervals = analyzeVaultIntervals(docs, reminders);
    return res.json({ success: true, graph, intervals });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error building identity graph' });
  }
});

// POST /api/documents/upload — Encrypts at rest (AES-256-GCM), hashes SHA-256 dedupe, queues OCR job
router.post('/upload', protect, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Please upload a file' });
  }

  const tempFilePath = req.file.path;

  try {
    const { name, category, notes, tags } = req.body;
    const documentName = name || req.file.originalname;
    const initialCategory = category || 'Auto-Detect';
    const parsedTags = tags ? String(tags).split(',').map((t) => t.trim()).filter(Boolean) : [];

    // 1. Content-addressable SHA-256 stream hash for O(1) duplicate detection
    const contentHash = await hashFileStream(tempFilePath);
    const duplicate = await Document.findOne({ user: req.user._id, contentHash }).select('name category uploadDate').lean();

    let storedFileName = req.file.filename;
    let encryptedPath = null;
    let cloudinaryId = null;
    let remoteUrl = null;
    let encryptionMeta = { isEncrypted: false };

    if (useCloudinary) {
      try {
        const result = await cloudinary.uploader.upload(tempFilePath, {
          folder: 'lifehub_docs',
          resource_type: 'auto',
          type: 'authenticated'
        });
        remoteUrl = result.secure_url;
        cloudinaryId = result.public_id;
        // NOTE: Do NOT unlink tempFilePath before worker reads it!
        // The worker cleans up tempFilePath inside its `finally` block.
      } catch (cloudErr) {
        console.error('Cloudinary upload failed, falling back to encrypted local storage:', cloudErr.message);
      }
    }

    if (!remoteUrl) {
      // Streaming AES-256-GCM Envelope Encryption to `.enc` vault file
      storedFileName = `${req.file.filename}.enc`;
      encryptedPath = path.join(UPLOAD_DIR, storedFileName);
      encryptionMeta = await encryptFileStream(tempFilePath, encryptedPath);
      // Remove plaintext staging file immediately after encryption succeeds
      await fs.promises.unlink(tempFilePath).catch(() => {});
    }

    const doc = await Document.create({
      user: req.user._id,
      name: documentName,
      category: initialCategory === 'Auto-Detect' ? 'Tax Documents' : initialCategory,
      fileUrl: remoteUrl || `/api/documents/pending/file`,
      fileName: storedFileName,
      mimeType: req.file.mimetype,
      sizeBytes: req.file.size,
      cloudinaryId,
      contentHash,
      encryption: encryptionMeta,
      notes: notes || '',
      tags: parsedTags,
      processingStatus: 'pending',
      processingStage: 'queued'
    });

    if (!remoteUrl) {
      doc.fileUrl = `/api/documents/${doc._id}/file`;
      await doc.save();
    }

    // Enqueue CPU-heavy OCR/AI job onto bounded-concurrency OS JobQueue
    const job = ocrQueue.enqueue({
      docId: String(doc._id),
      encryptedPath,
      tempFilePath: remoteUrl ? tempFilePath : null,
      remoteUrl,
      mimeType: req.file.mimetype,
      requestedCategory: initialCategory
    });

    doc.jobId = job.id;
    await doc.save();

    await recordAudit({
      user: req.user._id,
      action: 'UPLOAD_DOCUMENT',
      outcome: 'SUCCESS',
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      metadata: { category: doc.category, encrypted: encryptionMeta.isEncrypted, duplicateOf: duplicate?._id || null },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    eventBus.publish(EVENTS.DOCUMENT_UPLOADED, {
      userId: String(req.user._id),
      docId: String(doc._id),
      name: doc.name
    });

    return res.status(201).json({
      success: true,
      message: duplicate
        ? `Uploaded & queued. Note: identical file content already exists as "${duplicate.name}".`
        : 'Document encrypted, uploaded, and queued for AI intelligence processing.',
      duplicateWarning: duplicate ? { existingName: duplicate.name, existingId: duplicate._id } : null,
      jobId: job.id,
      document: attachSignedUrl(doc)
    });
  } catch (error) {
    console.error('Upload Route Error:', error.message);
    if (fs.existsSync(tempFilePath)) {
      fs.promises.unlink(tempFilePath).catch(() => {});
    }
    return res.status(500).json({ success: false, message: 'Server error during upload' });
  }
});

// GET /api/documents/:id/file — Authenticated / HMAC Signed URL streaming (replaces public /uploads!)
router.get('/:id/file', async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }

    const doc = await Document.findById(req.params.id).select('+encryption.wrappedDek +encryption.iv +encryption.authTag');
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    // Authorize via either HMAC Signed URL OR valid Bearer token
    let authorized = false;

    if (req.query.sig && req.query.expires) {
      const check = verifySignedFileQuery(doc._id, req.query);
      if (!check.valid) {
        return res.status(403).json({ success: false, message: check.reason });
      }
      if (check.scope.startsWith('share:')) {
        const shareToken = check.scope.slice(6);
        const share = await ShareLink.findOne({ token: shareToken, isActive: true });
        const allowed = share && (
          String(share.document) === String(doc._id) ||
          (share.documents || []).some((d) => String(d) === String(doc._id))
        );
        if (!allowed || new Date() > new Date(share.expiresAt)) {
          return res.status(403).json({ success: false, message: 'Share link revoked or expired.' });
        }
        authorized = true;
      } else if (check.scope.startsWith('emergency:')) {
        const reqId = check.scope.slice(10);
        const emergency = await EmergencyAccessRequest.findById(reqId);
        if (
          emergency &&
          ['APPROVED', 'UNLOCKED'].includes(emergency.status) &&
          emergency.accessExpiresAt > new Date() &&
          emergency.requestedCategories.includes(doc.category)
        ) {
          authorized = true;
        }
      } else if (check.scope === 'owner') {
        authorized = true;
      }
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      const jwt = require('jsonwebtoken');
      const config = require('../config/env');
      try {
        const decoded = jwt.verify(req.headers.authorization.split(' ')[1], config.jwtSecret);
        if (String(decoded.id) === String(doc.user)) authorized = true;
      } catch {
        return res.status(401).json({ success: false, message: 'Invalid authorization token' });
      }
    }

    if (!authorized) {
      return res.status(401).json({ success: false, message: 'Unauthorized file access' });
    }

    // ETag conditional caching (CN: 304 Not Modified!)
    if (doc.contentHash) {
      const etag = `"${doc.contentHash.slice(0, 24)}"`;
      res.setHeader('ETag', etag);
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
    }

    if (doc.cloudinaryId && doc.fileUrl.startsWith('http')) {
      return res.redirect(doc.fileUrl);
    }

    const localPath = path.join(UPLOAD_DIR, doc.fileName);
    if (!fs.existsSync(localPath)) {
      return res.status(404).json({ success: false, message: 'Encrypted file missing from vault storage' });
    }

    const safeFileName = `${String(doc.name).replace(/[^a-zA-Z0-9._-]/g, '_')}${path.extname(doc.fileName.replace(/\.enc$/, ''))}`;
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeFileName}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');

    if (doc.encryption?.isEncrypted && doc.encryption?.wrappedDek) {
      const decryptStream = createDecryptReadStream(localPath, doc.encryption);
      decryptStream.on('error', (err) => {
        console.error('Stream decrypt error:', err.message);
        if (!res.headersSent) res.status(500).end('Decryption failed');
      });
      return decryptStream.pipe(res);
    }

    // Legacy unencrypted file streaming fallback
    return fs.createReadStream(localPath).pipe(res);
  } catch (error) {
    console.error('File Stream Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error streaming file' });
  }
});

// GET /api/documents
router.get('/', protect, async (req, res) => {
  const { category, search } = req.query;
  const filter = { user: req.user._id };

  if (category) filter.category = category;
  if (search) {
    const safe = escapeRegex(String(search).trim());
    filter.$or = [
      { name: { $regex: safe, $options: 'i' } },
      { tags: { $regex: safe, $options: 'i' } },
      { notes: { $regex: safe, $options: 'i' } }
    ];
  }

  try {
    const documents = await Document.find(filter).sort({ uploadDate: -1 }).lean();
    return res.json({ success: true, documents: documents.map(attachSignedUrl) });
  } catch (error) {
    console.error('Fetch Documents Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error fetching documents' });
  }
});

// GET /api/documents/:id
router.get('/:id', protect, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }

    const doc = await Document.findOne({ _id: req.params.id, user: req.user._id });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    await recordAudit({
      user: req.user._id,
      action: 'VIEW_DOCUMENT',
      outcome: 'SUCCESS',
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      metadata: { name: doc.name },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, document: attachSignedUrl(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching document' });
  }
});

// PUT /api/documents/:id/verify-field — Human-in-the-Loop verification of extracted parameter!
router.put('/:id/verify-field', protect, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }
    const { fieldKey, value } = req.body;
    if (!fieldKey) {
      return res.status(400).json({ success: false, message: 'fieldKey is required' });
    }

    const doc = await Document.findOne({ _id: req.params.id, user: req.user._id });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    const extracted = { ...(doc.extractedData || {}) };
    extracted[fieldKey] = value;
    doc.extractedData = extracted;
    doc.markModified('extractedData');

    if (!doc.fieldMeta) doc.fieldMeta = new Map();
    doc.fieldMeta.set(fieldKey, {
      confidence: 1,
      status: 'verified',
      sourceSnippet: String(value ?? ''),
      verifiedAt: new Date()
    });
    await doc.save();

    eventBus.publish(EVENTS.DOCUMENT_UPDATED, { userId: String(req.user._id), docId: String(doc._id) });

    await recordAudit({
      user: req.user._id,
      action: 'VERIFY_DOCUMENT_FIELD',
      outcome: 'SUCCESS',
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      metadata: { fieldKey },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, document: attachSignedUrl(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error verifying field' });
  }
});

// PUT /api/documents/:id
router.put('/:id', protect, async (req, res) => {
  const { name, notes, tags, expiryDate, category } = req.body;
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }

    const doc = await Document.findOne({ _id: req.params.id, user: req.user._id });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    if (name) doc.name = name;
    if (notes !== undefined) doc.notes = notes;
    if (category) doc.category = category;
    if (tags !== undefined) {
      doc.tags = Array.isArray(tags) ? tags : String(tags).split(',').map((t) => t.trim()).filter(Boolean);
    }
    if (expiryDate !== undefined) {
      doc.expiryDate = expiryDate ? new Date(expiryDate) : null;
      if (doc.expiryDate) {
        const now = new Date();
        const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        doc.status = doc.expiryDate < now ? 'Expired' : doc.expiryDate <= thirtyDays ? 'Expiring' : 'Active';
      } else {
        doc.status = 'Active';
      }
    }

    await doc.save();
    eventBus.publish(EVENTS.DOCUMENT_UPDATED, { userId: String(req.user._id), docId: String(doc._id) });

    await recordAudit({
      user: req.user._id,
      action: 'UPDATE_DOCUMENT',
      outcome: 'SUCCESS',
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      metadata: { name: doc.name },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, message: 'Document updated successfully', document: attachSignedUrl(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error updating document' });
  }
});

// DELETE /api/documents/:id — Transactional cascade delete (Document + Reminders + ShareLinks + Audit)
router.delete('/:id', protect, async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid document ID' });
    }

    const doc = await Document.findOne({ _id: req.params.id, user: req.user._id });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    const { fileName, cloudinaryId, name, category } = doc;

    await withOptionalTransaction(async (session) => {
      const opts = session ? { session } : {};
      await Reminder.deleteMany({ document: doc._id, user: req.user._id }, opts);
      await ShareLink.deleteMany({ document: doc._id, user: req.user._id }, opts);
      await Document.deleteOne({ _id: doc._id, user: req.user._id }, opts);
      await recordAudit({
        user: req.user._id,
        action: 'DELETE_DOCUMENT',
        outcome: 'SUCCESS',
        resourceType: 'DOCUMENT',
        resourceId: String(doc._id),
        metadata: { name, category },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
        session
      });
    });

    // Clean up binary storage after DB commit
    if (cloudinaryId) {
      await cloudinary.uploader.destroy(cloudinaryId).catch((err) => {
        console.error('Failed to destroy Cloudinary asset:', err.message);
      });
    } else if (fileName) {
      const localPath = path.join(UPLOAD_DIR, fileName);
      if (fs.existsSync(localPath)) {
        await fs.promises.unlink(localPath).catch(() => {});
      }
    }

    eventBus.publish(EVENTS.DOCUMENT_DELETED, { userId: String(req.user._id), docId: String(req.params.id) });

    return res.json({ success: true, message: 'Document and linked records deleted successfully' });
  } catch (error) {
    console.error('Delete Document Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error deleting document' });
  }
});

module.exports = router;
