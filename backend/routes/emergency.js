const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const User = require('../models/User');
const Document = require('../models/Document');
const EmergencyAccessRequest = require('../models/EmergencyAccessRequest');
const { protect } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { sendEmail } = require('../services/email');
const { createSignedFileUrl } = require('../core/security/SignedUrl');
const { eventBus, EVENTS } = require('../core/patterns/DomainEventBus');

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

/**
 * GET /api/emergency/status — Owner views current switch settings & requests
 */
router.get('/status', protect, async (req, res) => {
  try {
    const requests = await EmergencyAccessRequest.find({ owner: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .select('-accessTokenHash')
      .lean();

    return res.json({
      success: true,
      settings: req.user.emergencySettings || {},
      requests
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching emergency status' });
  }
});

/**
 * PUT /api/emergency/config — Owner configures Dead-Man's Switch nominee & cooldown
 */
router.put('/config', protect, async (req, res) => {
  try {
    const { enabled, nomineeName, nomineeEmail, cooldownHours, allowedCategories } = req.body;
    const hours = Math.min(720, Math.max(1, parseInt(cooldownHours || '72', 10)));

    req.user.emergencySettings = {
      enabled: Boolean(enabled),
      nomineeName: String(nomineeName || '').trim(),
      nomineeEmail: String(nomineeEmail || '').trim().toLowerCase(),
      cooldownHours: hours,
      allowedCategories: Array.isArray(allowedCategories) && allowedCategories.length > 0
        ? allowedCategories
        : ['Insurance Policy', 'Loan Documents', 'Medical Records', 'Property Documents']
    };
    await req.user.save();

    await recordAudit({
      user: req.user._id,
      action: 'EMERGENCY_CONFIG_UPDATED',
      outcome: 'SUCCESS',
      resourceType: 'EMERGENCY',
      metadata: { enabled: req.user.emergencySettings.enabled, cooldownHours: hours },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, settings: req.user.emergencySettings });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/emergency/request — Nominee initiates an emergency access request (public)
 * Generic response prevents leaking whether an email has an enabled account.
 */
router.post('/request', async (req, res) => {
  try {
    const ownerEmail = String(req.body.ownerEmail || '').trim().toLowerCase();
    const nomineeEmail = String(req.body.nomineeEmail || '').trim().toLowerCase();
    const reason = String(req.body.reason || 'Emergency family access').trim().slice(0, 300);

    if (!ownerEmail || !nomineeEmail) {
      return res.status(400).json({ success: false, message: 'Provide both owner email and nominee email' });
    }

    const owner = await User.findOne({ email: ownerEmail });
    if (
      owner &&
      owner.emergencySettings?.enabled &&
      owner.emergencySettings.nomineeEmail === nomineeEmail
    ) {
      const cooldownHours = owner.emergencySettings.cooldownHours || 72;
      const unlockAt = new Date(Date.now() + cooldownHours * 60 * 60 * 1000);

      const created = await EmergencyAccessRequest.create({
        owner: owner._id,
        nomineeEmail,
        reason,
        requestedCategories: owner.emergencySettings.allowedCategories || [],
        status: 'PENDING_COOLDOWN',
        unlockAt
      });

      await sendEmail({
        to: owner.email,
        subject: '[LifeHub AI URGENT] Emergency Access Request Initiated',
        text: `${nomineeEmail} requested emergency access to your vault.\nReason: ${reason}\n\nIf you are safe, open /emergency to CANCEL before ${unlockAt.toISOString()}.`,
        html: `<p><strong>${nomineeEmail}</strong> requested emergency access.</p><p>Reason: ${reason}</p><p>Cancel in LifeHub AI before <strong>${unlockAt.toISOString()}</strong> if this was not expected.</p>`
      }).catch(() => {});

      eventBus.publish(EVENTS.EMERGENCY_REQUESTED, { userId: String(owner._id), requestId: String(created._id) });
      await recordAudit({
        user: owner._id,
        action: 'EMERGENCY_ACCESS_REQUESTED',
        outcome: 'WARNING',
        resourceType: 'EMERGENCY',
        resourceId: String(created._id),
        metadata: { nomineeEmail, unlockAt },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
    }

    return res.json({
      success: true,
      message: 'If the email matches an enabled emergency nominee, the cooldown workflow has started.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error initiating emergency request' });
  }
});

/**
 * POST /api/emergency/:id/cancel — Owner cancels (checks in alive/safe!)
 */
router.post('/:id/cancel', protect, async (req, res) => {
  try {
    const reqDoc = await EmergencyAccessRequest.findOne({ _id: req.params.id, owner: req.user._id });
    if (!reqDoc) return res.status(404).json({ success: false, message: 'Request not found' });

    reqDoc.status = 'CANCELLED_BY_OWNER';
    reqDoc.resolvedAt = new Date();
    reqDoc.accessTokenHash = null;
    await reqDoc.save();

    await recordAudit({
      user: req.user._id,
      action: 'EMERGENCY_ACCESS_CANCELLED',
      outcome: 'SUCCESS',
      resourceType: 'EMERGENCY',
      resourceId: String(reqDoc._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, request: reqDoc });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error cancelling request' });
  }
});

/**
 * POST /api/emergency/:id/approve — Owner approves immediately & generates one-time token
 */
router.post('/:id/approve', protect, async (req, res) => {
  try {
    const reqDoc = await EmergencyAccessRequest.findOne({ _id: req.params.id, owner: req.user._id });
    if (!reqDoc) return res.status(404).json({ success: false, message: 'Request not found' });

    const rawToken = crypto.randomBytes(32).toString('hex');
    reqDoc.status = 'APPROVED';
    reqDoc.resolvedAt = new Date();
    reqDoc.accessTokenHash = hashToken(rawToken);
    reqDoc.accessExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await reqDoc.save();

    await recordAudit({
      user: req.user._id,
      action: 'EMERGENCY_ACCESS_APPROVED',
      outcome: 'WARNING',
      resourceType: 'EMERGENCY',
      resourceId: String(reqDoc._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({
      success: true,
      request: reqDoc,
      unlockToken: rawToken,
      expiresAt: reqDoc.accessExpiresAt
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error approving request' });
  }
});

/**
 * GET /api/emergency/unlock/:token — Nominee views ONLY allowed categories (read-only)
 */
router.get('/unlock/:token', async (req, res) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const reqDoc = await EmergencyAccessRequest.findOne({
      accessTokenHash: tokenHash,
      status: { $in: ['APPROVED', 'UNLOCKED'] },
      accessExpiresAt: { $gt: new Date() }
    });

    if (!reqDoc) {
      return res.status(403).json({ success: false, message: 'Invalid or expired emergency access token' });
    }

    const docs = await Document.find({
      user: reqDoc.owner,
      category: { $in: reqDoc.requestedCategories }
    })
      .select('name category status expiryDate summary notes')
      .lean();

    const scope = `emergency:${reqDoc._id}`;
    return res.json({
      success: true,
      expiresAt: reqDoc.accessExpiresAt,
      categories: reqDoc.requestedCategories,
      documents: docs.map((d) => ({
        id: d._id,
        name: d.name,
        category: d.category,
        status: d.status,
        expiryDate: d.expiryDate,
        summary: d.summary,
        fileUrl: createSignedFileUrl(d._id, { scope, ttlSeconds: 600 })
      }))
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error unlocking emergency records' });
  }
});

module.exports = router;
