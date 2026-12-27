const express = require('express');
const router = express.Router();
const ChatThread = require('../models/ChatThread');
const ChatMessage = require('../models/ChatMessage');
const { runChatPipeline } = require('../services/chat');
const { protect } = require('../middleware/auth');

const getOrCreateThread = async (userId) => {
  let thread = await ChatThread.findOne({ user: userId });
  if (!thread) {
    thread = await ChatThread.create({ user: userId });
  }
  return thread;
};

// GET /api/chat/session — Normalized collection with cursor-based pagination!
router.get('/session', protect, async (req, res) => {
  try {
    const thread = await getOrCreateThread(req.user._id);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '30', 10)));
    const filter = { thread: thread._id };

    if (req.query.before) {
      filter.createdAt = { $lt: new Date(req.query.before) };
    }

    const docs = await ChatMessage.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const messages = docs.reverse();
    const nextCursor = docs.length === limit ? docs[0].createdAt : null;

    return res.json({ success: true, messages, nextCursor, messageCount: thread.messageCount });
  } catch (error) {
    console.error('Fetch Chat Session Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error fetching chat session' });
  }
});

// DELETE /api/chat/session
router.delete('/session', protect, async (req, res) => {
  try {
    const thread = await getOrCreateThread(req.user._id);
    await ChatMessage.deleteMany({ thread: thread._id });
    thread.messageCount = 0;
    await thread.save();
    return res.json({ success: true, message: 'Chat history cleared' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error clearing chat session' });
  }
});

// POST /api/chat — Privacy-First Hybrid RAG + Normalized persistence
router.post('/', protect, async (req, res) => {
  const { message } = req.body;
  try {
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Please provide a message' });
    }

    const cleanMessage = String(message).trim().slice(0, 2000);
    const thread = await getOrCreateThread(req.user._id);

    const recentMsgs = await ChatMessage.find({ thread: thread._id })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean();

    const history = recentMsgs.reverse().map((m) => ({
      role: m.role,
      content: m.content
    }));

    const result = await runChatPipeline(req.user._id, cleanMessage, history);

    await ChatMessage.insertMany([
      {
        thread: thread._id,
        user: req.user._id,
        role: 'user',
        content: cleanMessage
      },
      {
        thread: thread._id,
        user: req.user._id,
        role: 'assistant',
        content: result.reply,
        sources: result.sources,
        redactionSummary: result.redactionSummary
      }
    ]);

    thread.lastMessageAt = new Date();
    thread.messageCount += 2;
    await thread.save();

    return res.json({
      success: true,
      reply: result.reply,
      sources: result.sources,
      redactionSummary: result.redactionSummary
    });
  } catch (error) {
    console.error('Chat Route Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error during conversational chat' });
  }
});

module.exports = router;
