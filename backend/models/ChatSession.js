const mongoose = require('mongoose');

const ChatSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  messages: [
    {
      role: {
        type: String,
        required: true,
        enum: ['user', 'assistant']
      },
      content: {
        type: String,
        required: true
      },
      sources: [
        {
          id: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Document'
          },
          name: String,
          category: String,
          status: String,
          expiryDate: Date
        }
      ],
      timestamp: {
        type: Date,
        default: Date.now
      }
    }
  ]
}, {
  timestamps: true
});

module.exports = mongoose.model('ChatSession', ChatSessionSchema);
