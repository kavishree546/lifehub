const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const ShareLink = require('../models/ShareLink');
const Document = require('../models/Document');
const { protect } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { createSignedFileUrl } = require('../core/security/SignedUrl');
const { eventBus, EVENTS } = require('../core/patterns/DomainEventBus');

// POST /api/shares — Single-document share link
router.post('/', protect, async (req, res) => {
  const { documentId, expiresInMinutes, password, maxDownloads } = req.body;
  try {
    const document = await Document.findOne({ _id: documentId, user: req.user._id });
    if (!document) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    const token = uuidv4();
    const expiresAt = new Date(Date.now() + parseInt(expiresInMinutes || '60', 10) * 60 * 1000);

    const shareLink = await ShareLink.create({
      document: documentId,
      documents: [documentId],
      user: req.user._id,
      token,
      expiresAt,
      password: password || null,
      maxDownloads: maxDownloads ? parseInt(maxDownloads, 10) : null,
      isActive: true
    });

    return res.status(201).json({
      success: true,
      message: 'Secure share link generated successfully',
      share: {
        id: shareLink._id,
        token: shareLink.token,
        expiresAt: shareLink.expiresAt,
        maxDownloads: shareLink.maxDownloads,
        hasPassword: Boolean(password)
      }
    });
  } catch (error) {
    console.error('Create Share Link Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error generating share link' });
  }
});

// POST /api/shares/bundle — One-click Multi-Document Bundle (Passport Renewal Pack, Loan Pack, etc.)
router.post('/bundle', protect, async (req, res) => {
  const { bundleTitle, documentIds, expiresInMinutes, password, maxDownloads } = req.body;
  try {
    if (!Array.isArray(documentIds) || documentIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one document for the bundle' });
    }

    const docs = await Document.find({ _id: { $in: documentIds }, user: req.user._id }).select('_id name');
    if (docs.length === 0) {
      return res.status(404).json({ success: false, message: 'No matching documents found' });
    }

    const token = uuidv4();
    const expiresAt = new Date(Date.now() + parseInt(expiresInMinutes || '120', 10) * 60 * 1000);

    const shareLink = await ShareLink.create({
      document: docs[0]._id,
      documents: docs.map((d) => d._id),
      bundleTitle: bundleTitle || 'LifeHub Document Bundle',
      user: req.user._id,
      token,
      expiresAt,
      password: password || null,
      maxDownloads: maxDownloads ? parseInt(maxDownloads, 10) : null,
      isActive: true
    });

    return res.status(201).json({
      success: true,
      message: 'Document bundle share link created',
      share: {
        id: shareLink._id,
        token: shareLink.token,
        bundleTitle: shareLink.bundleTitle,
        documentCount: docs.length,
        expiresAt: shareLink.expiresAt,
        maxDownloads: shareLink.maxDownloads,
        hasPassword: Boolean(password)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error creating bundle share link' });
  }
});

// GET /api/shares
router.get('/', protect, async (req, res) => {
  try {
    const shares = await ShareLink.find({ user: req.user._id })
      .populate('document', 'name category')
      .sort({ createdAt: -1 });
    return res.json({ success: true, shares });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching share links' });
  }
});

// GET /api/shares/document/:documentId
router.get('/document/:documentId', protect, async (req, res) => {
  try {
    const shares = await ShareLink.find({
      user: req.user._id,
      $or: [{ document: req.params.documentId }, { documents: req.params.documentId }]
    }).sort({ createdAt: -1 });
    return res.json({ success: true, shares });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching shares for document' });
  }
});

// DELETE /api/shares/:id — Revokes link AND immediately blocks signed URL downloads!
router.delete('/:id', protect, async (req, res) => {
  try {
    const share = await ShareLink.findOne({ _id: req.params.id, user: req.user._id });
    if (!share) {
      return res.status(404).json({ success: false, message: 'Share link not found' });
    }
    share.isActive = false;
    await share.save();

    eventBus.publish(EVENTS.SHARE_REVOKED, { userId: String(req.user._id), shareId: String(share._id) });
    await recordAudit({
      user: req.user._id,
      action: 'SHARE_REVOKED',
      outcome: 'SUCCESS',
      resourceType: 'SHARE',
      resourceId: String(share._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, message: 'Share link revoked successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error revoking share link' });
  }
});

// POST /api/shares/verify/:token — Atomic findOneAndUpdate fixes TOCTOU race condition!
router.post('/verify/:token', async (req, res) => {
  const { password } = req.body;
  try {
    const share = await ShareLink.findOne({ token: req.params.token, isActive: true });
    if (!share) {
      return res.status(404).json({ success: false, message: 'Share link is invalid, expired, or deactivated.' });
    }

    if (new Date() > new Date(share.expiresAt)) {
      await ShareLink.updateOne({ _id: share._id }, { $set: { isActive: false } });
      return res.status(410).json({ success: false, message: 'This secure link has expired.' });
    }

    // Verify passcode BEFORE consuming a download slot
    if (share.password) {
      if (!password) {
        return res.status(401).json({ success: false, requiresPassword: true, message: 'Password required' });
      }
      const isMatch = await share.matchPassword(password);
      if (!isMatch) {
        return res.status(401).json({ success: false, requiresPassword: true, message: 'Incorrect password' });
      }
    }

    // ATOMIC conditional increment prevents concurrent requests from exceeding maxDownloads!
    const updated = await ShareLink.findOneAndUpdate(
      {
        _id: share._id,
        isActive: true,
        expiresAt: { $gt: new Date() },
        $or: [
          { maxDownloads: null },
          { $expr: { $lt: ['$downloadCount', '$maxDownloads'] } }
        ]
      },
      { $inc: { downloadCount: 1 } },
      { new: true }
    )
      .populate('document', 'name category notes expiryDate summary')
      .populate('documents', 'name category notes expiryDate summary');

    if (!updated) {
      await ShareLink.updateOne({ _id: share._id }, { $set: { isActive: false } });
      return res.status(410).json({ success: false, message: 'Download limit exceeded for this link.' });
    }

    if (updated.maxDownloads !== null && updated.downloadCount >= updated.maxDownloads) {
      await ShareLink.updateOne({ _id: updated._id }, { $set: { isActive: false } });
    }

    const scope = `share:${updated.token}`;
    const serializeDoc = (doc) => ({
      id: doc._id,
      name: doc.name,
      category: doc.category,
      // Expiring HMAC signed download URL bound to this share token!
      fileUrl: createSignedFileUrl(doc._id, { scope, ttlSeconds: 300 }),
      notes: doc.notes,
      summary: doc.summary,
      expiryDate: doc.expiryDate
    });

    const bundleDocs = (updated.documents && updated.documents.length > 0
      ? updated.documents
      : [updated.document]
    ).filter(Boolean).map(serializeDoc);

    return res.json({
      success: true,
      bundleTitle: updated.bundleTitle,
      document: bundleDocs[0],
      documents: bundleDocs
    });
  } catch (error) {
    console.error('Verify Share Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error processing shared document access' });
  }
});

module.exports = router;
