const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Document = require('../models/Document');
const { protect, admin } = require('../middleware/auth');
const { ocrQueue } = require('../services/documentWorker');
const { dashboardCache } = require('../core/dsa/LRUCache');
const { sseHub } = require('../core/security/SSEHub');
const { geminiBreaker, smsBreaker } = require('../core/security/ResilientHttp');
const { eventBus } = require('../core/patterns/DomainEventBus');
const { isReplicaSet } = require('../config/db');

// Liveness probe (Kubernetes / uptime checks)
router.get('/health/live', (req, res) => {
  return res.json({ status: 'ok', uptimeSec: Math.round(process.uptime()) });
});

// Readiness probe (checks MongoDB connection state)
router.get('/health/ready', (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  return res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ready' : 'not_ready',
    mongoState: mongoose.connection.readyState,
    replicaSetTransactions: isReplicaSet()
  });
});

// Real-time Server-Sent Events (SSE) stream for live OCR pipeline progress
router.get('/events/stream', protect, (req, res) => {
  const unsubscribe = sseHub.subscribe(req.user._id, res);
  req.on('close', unsubscribe);
});

// System Observability & Core CS Metrics endpoint
router.get('/metrics', protect, (req, res) => {
  const mem = process.memoryUsage();
  return res.json({
    success: true,
    metrics: {
      uptimeSec: Math.round(process.uptime()),
      memoryMB: {
        rss: Math.round(mem.rss / 1048576),
        heapUsed: Math.round(mem.heapUsed / 1048576)
      },
      sseConnections: sseHub.getConnectionCount(),
      domainEventsEmitted: eventBus.emittedCount,
      ocrQueue: ocrQueue.getStats(),
      lruCache: dashboardCache.getStats(),
      circuitBreakers: [geminiBreaker.getStatus(), smsBreaker.getStatus()],
      mongoReplicaSet: isReplicaSet()
    }
  });
});

// DBMS Explain Plan Demo — Proves IXSCAN vs COLLSCAN for interview demonstrations!
router.get('/explain-demo', protect, admin, async (req, res) => {
  try {
    const plan = await Document.find({ user: req.user._id })
      .sort({ uploadDate: -1 })
      .limit(10)
      .explain('executionStats');

    return res.json({
      success: true,
      stats: {
        winningStage: plan.queryPlanner?.winningPlan?.stage || plan.queryPlanner?.winningPlan?.inputStage?.stage,
        indexUsed: plan.queryPlanner?.winningPlan?.inputStage?.indexName || plan.queryPlanner?.winningPlan?.indexName || 'UNKNOWN',
        totalDocsExamined: plan.executionStats?.totalDocsExamined,
        totalKeysExamined: plan.executionStats?.totalKeysExamined,
        executionTimeMillis: plan.executionStats?.executionTimeMillis
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
