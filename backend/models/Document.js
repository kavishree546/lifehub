const mongoose = require('mongoose');

const FieldMetaSchema = new mongoose.Schema({
  confidence: { type: Number, min: 0, max: 1, default: 0.5 },
  status: { type: String, enum: ['auto', 'needs_review', 'verified'], default: 'auto' },
  sourceSnippet: { type: String, default: '' },
  verifiedAt: { type: Date, default: null }
}, { _id: false });

const DocumentSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  name: {
    type: String,
    required: true,
    trim: true
  },
  category: {
    type: String,
    required: true,
    enum: [
      'Aadhaar',
      'PAN',
      'Passport',
      'Driving Licence',
      'Insurance Policy',
      'Loan Documents',
      'Property Documents',
      'Academic Certificates',
      'Medical Records',
      'Tax Documents'
    ]
  },
  fileUrl: {
    type: String,
    required: true
  },
  fileName: {
    type: String,
    required: true
  },
  mimeType: {
    type: String,
    default: 'application/octet-stream'
  },
  sizeBytes: {
    type: Number,
    default: 0
  },
  // Fixes Cloudinary leak on DELETE
  cloudinaryId: {
    type: String,
    default: null
  },
  // SHA-256 content-addressable hash for O(1) duplicate upload detection
  contentHash: {
    type: String,
    default: null
  },
  // AES-256-GCM Envelope Encryption metadata
  encryption: {
    isEncrypted: { type: Boolean, default: false },
    algorithm: { type: String, default: 'aes-256-gcm' },
    wrappedDek: { type: String, default: null, select: false },
    iv: { type: String, default: null, select: false },
    authTag: { type: String, default: null, select: false }
  },
  tags: {
    type: [String],
    default: []
  },
  notes: {
    type: String,
    default: ''
  },
  uploadDate: {
    type: Date,
    default: Date.now
  },
  status: {
    type: String,
    enum: ['Active', 'Expiring', 'Expired'],
    default: 'Active'
  },
  expiryDate: {
    type: Date,
    default: null
  },
  ocrText: {
    type: String,
    default: ''
  },
  extractedData: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  // Human-in-the-loop verification metadata per field key
  fieldMeta: {
    type: Map,
    of: FieldMetaSchema,
    default: () => new Map()
  },
  summary: {
    type: String,
    default: ''
  },
  processingStage: {
    type: String,
    default: 'queued'
  },
  processingStatus: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending'
  },
  jobId: {
    type: String,
    default: null
  }
}, {
  timestamps: true
});

// Compound DBMS indexes aligned to real query patterns (COLLSCAN -> IXSCAN)
DocumentSchema.index({ user: 1, uploadDate: -1 });
DocumentSchema.index({ user: 1, category: 1, status: 1 });
DocumentSchema.index({ user: 1, expiryDate: 1 });
DocumentSchema.index({ user: 1, contentHash: 1 });
// Text index for full-text search
DocumentSchema.index({ name: 'text', category: 'text', ocrText: 'text', notes: 'text', tags: 'text' });

module.exports = mongoose.model('Document', DocumentSchema);
