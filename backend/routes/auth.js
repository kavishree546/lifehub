const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const RefreshSession = require('../models/RefreshSession');
const { protect, admin } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { sendEmail } = require('../services/email');
const { verifyAuditChain } = require('../core/security/HashChain');
const { validateEmailAddress } = require('../core/security/EmailValidator');
const config = require('../config/env');

const getClientBaseUrl = (req) => {
  const configured = config.corsOrigins.find((o) => !o.includes('*'));
  if (configured) return configured.replace(/\/+$/, '');
  return req.headers.origin || 'http://localhost:5173';
};

const sendVerificationEmail = async (user, rawToken, req) => {
  const verifyUrl = `${getClientBaseUrl(req)}/verify-email?token=${rawToken}`;
  await sendEmail({
    to: user.email,
    subject: '[LifeHub AI] Verify your email to enable reminders',
    text: `Welcome to LifeHub AI!\n\nPlease confirm your email address so reminder emails reach your inbox:\n${verifyUrl}\n\nIf you did not create this account, you can ignore this email.`,
    html: `<p>Welcome to <strong>LifeHub AI</strong>!</p><p>Please verify your email address so reminder alerts can be delivered to your inbox:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`
  });
  return verifyUrl;
};

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const isStrongPassword = (password = '') =>
  typeof password === 'string' && password.length >= 8;

const generateAccessToken = (user) =>
  jwt.sign({ id: user._id, role: user.role }, config.jwtSecret, {
    expiresIn: config.accessTokenExpiry
  });

const clearRefreshTokenCookie = (res) => {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: config.isProd,
    sameSite: config.isProd ? 'none' : 'lax'
  });
};

const setRefreshTokenCookie = (res, token) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: config.isProd,
    sameSite: config.isProd ? 'none' : 'lax',
    maxAge: config.refreshTokenExpiryDays * 24 * 60 * 60 * 1000
  });
};

const issueRefreshSession = async (user, req, familyId = uuidv4()) => {
  const jti = uuidv4();
  const refreshToken = jwt.sign(
    { id: user._id, jti, fam: familyId },
    config.jwtRefreshSecret,
    { expiresIn: `${config.refreshTokenExpiryDays}d` }
  );

  const expiresAt = new Date(Date.now() + config.refreshTokenExpiryDays * 24 * 60 * 60 * 1000);
  await RefreshSession.create({
    user: user._id,
    familyId,
    jti,
    tokenHash: hashToken(refreshToken),
    userAgent: req.headers['user-agent'] || '',
    ipAddress: req.ip || '',
    expiresAt
  });

  return { refreshToken, jti, familyId };
};

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const emailCheck = await validateEmailAddress(normalizedEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({
        success: false,
        message: emailCheck.reason,
        suggestedEmail: emailCheck.suggestedEmail || null
      });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
    }

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(400).json({ success: false, message: 'User already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const user = await User.create({
      email: normalizedEmail,
      password: hashedPassword,
      verificationToken: hashToken(rawVerificationToken)
    });

    await sendVerificationEmail(user, rawVerificationToken, req).catch((err) => {
      console.error('Verification email send failed:', err.message);
    });

    await recordAudit({
      user: user._id,
      action: 'USER_REGISTERED',
      outcome: 'SUCCESS',
      resourceType: 'USER',
      resourceId: String(user._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    const accessToken = generateAccessToken(user);
    const { refreshToken } = await issueRefreshSession(user, req);
    setRefreshTokenCookie(res, refreshToken);

    return res.status(201).json({
      success: true,
      accessToken,
      user: user.toSafeJSON()
    });
  } catch (error) {
    console.error('Registration Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error during registration' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Please provide email and password' });
    }
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        outcome: 'FAILED',
        resourceType: 'AUTH',
        metadata: { reason: 'USER_NOT_FOUND', email: normalizedEmail },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      await recordAudit({
        user: user._id,
        action: 'LOGIN_FAILED',
        outcome: 'FAILED',
        resourceType: 'AUTH',
        resourceId: String(user._id),
        metadata: { reason: 'WRONG_PASSWORD' },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    await recordAudit({
      user: user._id,
      action: 'LOGIN_SUCCESS',
      outcome: 'SUCCESS',
      resourceType: 'AUTH',
      resourceId: String(user._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    const accessToken = generateAccessToken(user);
    const { refreshToken } = await issueRefreshSession(user, req);
    setRefreshTokenCookie(res, refreshToken);

    return res.json({
      success: true,
      accessToken,
      user: user.toSafeJSON()
    });
  } catch (error) {
    console.error('Login Error:', error.message);
    return res.status(500).json({ success: false, message: 'Server error during login' });
  }
});

// POST /api/auth/refresh — Strict rotation + token family replay detection!
router.post('/refresh', async (req, res) => {
  const token = req.cookies.refreshToken;
  if (!token) {
    return res.status(401).json({ success: false, message: 'No refresh token cookie found' });
  }

  try {
    const decoded = jwt.verify(token, config.jwtRefreshSecret);
    const tokenHash = hashToken(token);
    const stored = await RefreshSession.findOne({ tokenHash });

    if (!stored) {
      // Unknown token: reject
      clearRefreshTokenCookie(res);
      return res.status(401).json({ success: false, message: 'Invalid refresh session' });
    }

    // REPLAY DETECTION: if this already-revoked token is presented again,
    // compromise is likely -> revoke the ENTIRE token family immediately!
    if (stored.revokedAt) {
      await RefreshSession.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      await recordAudit({
        user: stored.user,
        action: 'REFRESH_REPLAY_DETECTED',
        outcome: 'WARNING',
        resourceType: 'AUTH',
        metadata: { familyId: stored.familyId },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
      clearRefreshTokenCookie(res);
      return res.status(401).json({ success: false, message: 'Session revoked due to suspicious token reuse.' });
    }

    if (stored.expiresAt < new Date()) {
      res.clearCookie('refreshToken');
      return res.status(401).json({ success: false, message: 'Refresh token expired' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      res.clearCookie('refreshToken');
      return res.status(401).json({ success: false, message: 'User not found' });
    }

    // Rotate: issue new token in same family & mark previous as revoked
    const { refreshToken: newRefreshToken, jti: newJti } = await issueRefreshSession(user, req, stored.familyId);
    stored.revokedAt = new Date();
    stored.replacedByJti = newJti;
    await stored.save();

    const newAccessToken = generateAccessToken(user);
    setRefreshTokenCookie(res, newRefreshToken);

    return res.json({ success: true, accessToken: newAccessToken });
  } catch (error) {
    res.clearCookie('refreshToken');
    return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
  }
});

// POST /api/auth/logout — Actually revokes the refresh session server-side!
router.post('/logout', async (req, res) => {
  const token = req.cookies.refreshToken;
  if (token) {
    try {
      const stored = await RefreshSession.findOne({ tokenHash: hashToken(token) });
      if (stored) {
        await RefreshSession.updateMany(
          { familyId: stored.familyId, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );
        await recordAudit({
          user: stored.user,
          action: 'LOGOUT',
          outcome: 'SUCCESS',
          resourceType: 'AUTH',
          ipAddress: req.ip,
          userAgent: req.headers['user-agent']
        });
      }
    } catch {
      // ignore invalid cookie on logout
    }
  }

  clearRefreshTokenCookie(res);
  return res.json({ success: true, message: 'Logged out successfully' });
});

// GET /api/auth/verify-email
router.get('/verify-email', async (req, res) => {
  const { token } = req.query;
  try {
    if (!token) {
      return res.status(400).json({ success: false, message: 'Token missing' });
    }

    const user = await User.findOne({ verificationToken: hashToken(token) }).select('+verificationToken');
    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired verification token' });
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    await user.save();

    await recordAudit({
      user: user._id,
      action: 'EMAIL_VERIFIED',
      outcome: 'SUCCESS',
      resourceType: 'USER',
      resourceId: String(user._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, message: 'Email verified successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error verifying email' });
  }
});

// POST /api/auth/resend-verification — Resend verification email to logged-in unverified user
router.post('/resend-verification', protect, async (req, res) => {
  try {
    if (req.user.isVerified) {
      return res.json({ success: true, message: 'Your email is already verified.' });
    }

    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    req.user.verificationToken = hashToken(rawVerificationToken);
    await req.user.save();

    await sendVerificationEmail(req.user, rawVerificationToken, req);
    return res.json({
      success: true,
      message: `Verification email sent to ${req.user.email}. Check your inbox (or backend/sent_emails.log in dev).`
    });
  } catch (error) {
    console.error('Resend Verification Error:', error.message);
    return res.status(500).json({ success: false, message: 'Could not resend verification email' });
  }
});

// POST /api/auth/forgot-password — Always returns generic 200 (prevents email enumeration!)
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  try {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (user) {
      const rawResetToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = hashToken(rawResetToken);
      user.resetPasswordExpires = new Date(Date.now() + 3600000);
      await user.save();

      const resetUrl = `${getClientBaseUrl(req)}/reset-password?token=${rawResetToken}`;
      await sendEmail({
        to: user.email,
        subject: '[LifeHub AI] Password Reset Request',
        text: `Reset your LifeHub AI password using this link (valid for 1 hour):\n${resetUrl}`,
        html: `<p>Reset your <strong>LifeHub AI</strong> password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`
      }).catch((err) => {
        console.error('Password reset email send failed:', err.message);
      });

      await recordAudit({
        user: user._id,
        action: 'FORGOT_PASSWORD_REQUEST',
        outcome: 'SUCCESS',
        resourceType: 'AUTH',
        resourceId: String(user._id),
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
    }

    return res.json({
      success: true,
      message: 'If an account exists for that email, a password reset link has been generated.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error requesting password reset' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body;
  try {
    if (!token || !password) {
      return res.status(400).json({ success: false, message: 'Please provide token and password' });
    }
    if (!isStrongPassword(password)) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
    }

    const user = await User.findOne({
      resetPasswordToken: hashToken(token),
      resetPasswordExpires: { $gt: new Date() }
    }).select('+resetPasswordToken +resetPasswordExpires');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(password, salt);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    // Revoke all active refresh sessions after password reset
    await RefreshSession.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

    await recordAudit({
      user: user._id,
      action: 'PASSWORD_RESET_SUCCESS',
      outcome: 'SUCCESS',
      resourceType: 'AUTH',
      resourceId: String(user._id),
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });

    return res.json({ success: true, message: 'Password reset successfully' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error resetting password' });
  }
});

// GET /api/auth/me
router.get('/me', protect, async (req, res) => {
  return res.json({ success: true, user: req.user.toSafeJSON() });
});

// PUT /api/auth/me — Safe projection (never leaks verification/reset tokens!)
router.put('/me', protect, async (req, res) => {
  const { phone, reminderSettings } = req.body;
  try {
    if (phone !== undefined) req.user.phone = String(phone).trim();
    if (reminderSettings) {
      const current = req.user.reminderSettings?.toObject?.() || req.user.reminderSettings || {};
      req.user.reminderSettings = {
        ...current,
        ...reminderSettings,
        channels: { ...(current.channels || {}), ...(reminderSettings.channels || {}) }
      };
    }
    await req.user.save();
    return res.json({ success: true, user: req.user.toSafeJSON() });
  } catch (error) {
    return res.status(400).json({ success: false, message: error.message });
  }
});

// GET /api/auth/audit-logs (Admin only)
router.get('/audit-logs', protect, admin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '100', 10)));
    const logs = await AuditLog.find()
      .populate('user', 'email')
      .sort({ sequence: -1, timestamp: -1 })
      .limit(limit);
    return res.json({ success: true, logs });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error fetching audit logs' });
  }
});

// GET /api/auth/audit-logs/verify (Admin only — SHA-256 hash chain integrity check!)
router.get('/audit-logs/verify', protect, admin, async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ sequence: 1, timestamp: 1 }).lean();
    const report = verifyAuditChain(logs);
    return res.json({ success: true, report });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error verifying audit log chain' });
  }
});

module.exports = router;
