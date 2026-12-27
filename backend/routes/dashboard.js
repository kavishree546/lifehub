const express = require('express');
const router = express.Router();
const Document = require('../models/Document');
const Reminder = require('../models/Reminder');
const HealthScoreService = require('../services/healthScore');
const InsightsService = require('../services/insights');
const AlertsService = require('../services/alerts');
const { protect } = require('../middleware/auth');
const { dashboardCache } = require('../core/dsa/LRUCache');
const { ACTIVE_STATES } = require('../core/patterns/ReminderStateMachine');
const { analyzeVaultIntervals } = require('../core/dsa/IntervalAnalyzer');
const { createSignedFileUrl } = require('../core/security/SignedUrl');

// GET /api/dashboard — Cached via O(1) LRU Cache (auto-invalidated by DomainEventBus!)
router.get('/', protect, async (req, res) => {
  try {
    const userId = String(req.user._id);
    const cacheKey = `dashboard:${userId}`;

    const cached = dashboardCache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT-LRU');
      return res.json({ success: true, data: cached });
    }

    const [documents, pendingReminders, recentUploads, upcomingDeadlines] = await Promise.all([
      Document.find({ user: req.user._id }).lean(),
      Reminder.find({
        user: req.user._id,
        status: { $in: [...ACTIVE_STATES, 'Pending', 'Sent'] }
      }).lean(),
      Document.find({ user: req.user._id })
        .sort({ uploadDate: -1 })
        .limit(3)
        .select('name category uploadDate processingStatus processingStage status')
        .lean(),
      Reminder.find({
        user: req.user._id,
        status: { $in: [...ACTIVE_STATES, 'Pending', 'Sent'] }
      })
        .sort({ dueDate: 1 })
        .limit(5)
        .populate('document', 'name')
        .lean()
    ]);

    const healthScore = HealthScoreService.calculate(req.user, documents);
    const insights = InsightsService.generate(documents);
    const alerts = AlertsService.generate(documents, pendingReminders);
    const intervals = analyzeVaultIntervals(documents, pendingReminders);

    const payload = {
      healthScore,
      insights,
      alerts,
      intervals,
      summary: {
        documentsUploaded: documents.length,
        documentsExpiringSoon: documents.filter((d) => d.status === 'Expiring').length,
        upcomingPayments: pendingReminders.filter((rem) =>
          ['EMI Due Date', 'Insurance Renewal', 'Credit Card Due Date', 'Subscription Renewal'].includes(rem.type)
        ).length,
        activeReminders: pendingReminders.length
      },
      recentUploads: recentUploads.map((doc) => ({
        ...doc,
        fileUrl: createSignedFileUrl(doc._id, { scope: 'owner', ttlSeconds: 600 })
      })),
      upcomingDeadlines
    };

    dashboardCache.set(cacheKey, payload, 45 * 1000);
    res.setHeader('X-Cache', 'MISS');
    return res.json({ success: true, data: payload });
  } catch (error) {
    console.error('Fetch Dashboard Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error aggregating dashboard data' });
  }
});

module.exports = router;
