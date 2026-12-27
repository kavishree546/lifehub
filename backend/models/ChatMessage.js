const mongoose = require('mongoose');

// Separate collection prevents MongoDB's 16MB single-document limit
const ChatMessageSchema = new mongoose.Schema({
  thread: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ChatThread',
    required: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  role: {
    type: String,
    required: true,
    enum: ['user', 'assistant']
  },
  content: {
    type: String,
    required: true
  },
  sources: [{
    id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document'
    },
    name: String,
    category: String,
    status: String,
    expiryDate: Date,
    retrievalMethod: String,
    score: Number
  }],
  redactionSummary: {
    totalRedacted: { type: Number, default: 0 },
    breakdown: { type: mongoose.Schema.Types.Mixed, default: {} }
  }
}, {
  timestamps: true
});

// Cursor-pagination index
ChatMessageSchema.index({ thread: 1, createdAt: -1 });
ChatMessageSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('ChatMessage', ChatMessageSchema);
