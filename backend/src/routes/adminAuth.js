const crypto = require('node:crypto');
const express = require('express');
const { checkRateLimit } = require('../services/redis');
const {
  appendAdminAuditLog,
  deleteAdminRefreshToken,
  ensureDefaultSuperAdmin,
  getAdminByEmail,
  getAdminById,
  getAdminRefreshToken,
  saveAdminRefreshToken,
  updateAdminUser,
  verifyPassword,
} = require('../stores/adminStore');
const {
  authenticateAdmin,
  generateTotpSecret,
  signAdminJwt,
  verifyTotpCode,
} = require('../middleware/adminAuth');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function readCookie(req, name) {
  const raw = req.headers?.cookie;
  if (!raw || typeof raw !== 'string') return '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function setAdminAuthCookies(res, accessToken, refreshToken) {
  const isProd = process.env.NODE_ENV === 'production';
  const common = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };
  res.cookie('aff_adm_access', accessToken, { ...common, maxAge: 15 * 60 * 1000 });
  res.cookie('aff_adm_refresh', refreshToken, { ...common, maxAge: REFRESH_TTL_MS });
}

function clearAdminAuthCookies(res) {
  const isProd = process.env.NODE_ENV === 'production';
  const common = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  };
  res.clearCookie('aff_adm_access', common);
  res.clearCookie('aff_adm_refresh', common);
}

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    await ensureDefaultSuperAdmin();
    const { email, password, mfaCode } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const [rate, acctRate] = await Promise.all([
      checkRateLimit(`admin_login:${req.ip}:${cleanEmail}`, 10, 900),
      checkRateLimit(`admin_login_acct:${cleanEmail}`, 12, 900),
    ]);
    if (!rate.allowed || !acctRate.allowed) {
      return res.status(429).json({
        error: 'Too many failed login attempts. Please wait 15 minutes.',
      });
    }

    const admin = await getAdminByEmail(cleanEmail);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      await appendAdminAuditLog({
        adminId: admin?.id || cleanEmail,
        action: 'ADMIN_LOGIN_FAILED',
        targetResource: 'admin_auth',
        reason: 'Invalid credentials',
        ipAddress: req.ip || '',
      });
      return res.status(401).json({ error: 'Invalid admin email or password.' });
    }

    if (admin.status !== 'active') {
      return res.status(403).json({ error: 'Admin account is suspended.' });
    }

    if (admin.mfaEnabled && admin.mfaSecret) {
      if (!mfaCode) {
        return res.status(401).json({
          error: 'MFA authenticator code required.',
          code: 'MFA_REQUIRED',
        });
      }
      const totp = verifyTotpCode(admin.mfaSecret, mfaCode, admin.lastTotpStep ?? null);
      if (!totp.valid) {
        return res.status(401).json({ error: 'Invalid or already-used 6-digit MFA code.' });
      }
      await updateAdminUser(admin.id, { lastTotpStep: totp.step });
    }

    const accessToken = signAdminJwt(admin);
    const refreshToken = crypto.randomBytes(32).toString('hex');
    await saveAdminRefreshToken({
      tokenHash: hashToken(refreshToken),
      adminId: admin.id,
      expiresAt: Date.now() + REFRESH_TTL_MS,
    });
    await updateAdminUser(admin.id, { lastLoginAt: Date.now() });

    await appendAdminAuditLog({
      adminId: admin.id,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetResource: 'admin_auth',
      ipAddress: req.ip || '',
    });

    setAdminAuthCookies(res, accessToken, refreshToken);
    res.json({
      accessToken,
      refreshToken,
      expiresInSec: 900,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        mfaEnabled: admin.mfaEnabled,
      },
    });
  }),
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const rate = await checkRateLimit(`admin_refresh:${req.ip}`, 30, 300);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many refresh requests.' });
    }
    const refreshToken = req.body?.refreshToken || readCookie(req, 'aff_adm_refresh');
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token required.' });
    }
    const tokenHash = hashToken(refreshToken);
    const entry = await getAdminRefreshToken(tokenHash);
    if (!entry || entry.expiresAt < Date.now()) {
      if (entry) await deleteAdminRefreshToken(tokenHash);
      return res.status(401).json({ error: 'Refresh session expired.' });
    }

    const admin = await getAdminById(entry.adminId);
    if (!admin || admin.status !== 'active') {
      await deleteAdminRefreshToken(tokenHash);
      return res.status(403).json({ error: 'Admin account disabled.' });
    }

    await deleteAdminRefreshToken(tokenHash);
    const nextRefresh = crypto.randomBytes(32).toString('hex');
    await saveAdminRefreshToken({
      tokenHash: hashToken(nextRefresh),
      adminId: admin.id,
      expiresAt: Date.now() + REFRESH_TTL_MS,
    });

    const nextAccess = signAdminJwt(admin);
    setAdminAuthCookies(res, nextAccess, nextRefresh);
    res.json({
      accessToken: nextAccess,
      refreshToken: nextRefresh,
      expiresInSec: 900,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        mfaEnabled: admin.mfaEnabled,
      },
    });
  }),
);

router.post(
  '/logout',
  authenticateAdmin,
  asyncHandler(async (req, res) => {
    const refreshToken = req.body?.refreshToken || readCookie(req, 'aff_adm_refresh');
    if (refreshToken) {
      await deleteAdminRefreshToken(hashToken(refreshToken));
    }
    if (req.adminActor?.id && req.adminActor.id !== 'adm_api_key') {
      const current = await getAdminById(req.adminActor.id);
      if (current) {
        await updateAdminUser(current.id, {
          tokenVersion: Number(current.tokenVersion || 0) + 1,
        });
      }
    }
    clearAdminAuthCookies(res);
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'ADMIN_LOGOUT',
      targetResource: 'admin_auth',
      ipAddress: req.ip || '',
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  authenticateAdmin,
  (req, res) => {
    res.json({ admin: req.adminActor });
  },
);

router.post(
  '/mfa/setup',
  authenticateAdmin,
  asyncHandler(async (req, res) => {
    if (req.adminActor.id === 'adm_api_key') {
      return res.status(400).json({ error: 'MFA setup requires a named admin account.' });
    }
    const admin = await getAdminById(req.adminActor.id);
    if (admin?.mfaEnabled) {
      const currentCode = req.body?.currentCode;
      const totp = verifyTotpCode(admin.mfaSecret, currentCode, admin.lastTotpStep ?? null);
      if (!totp.valid) {
        return res.status(403).json({
          error: 'Current authenticator code required to rotate existing MFA.',
        });
      }
    }
    const secret = generateTotpSecret();
    await updateAdminUser(req.adminActor.id, { mfaSecret: secret });
    const otpauthUrl = `otpauth://totp/AfforDatingAdmin:${encodeURIComponent(req.adminActor.email)}?secret=${secret}&issuer=AfforDatingAdmin`;
    res.json({ secret, otpauthUrl });
  }),
);

router.post(
  '/mfa/enable',
  authenticateAdmin,
  asyncHandler(async (req, res) => {
    if (req.adminActor.id === 'adm_api_key') {
      return res.status(400).json({ error: 'MFA enable requires a named admin account.' });
    }
    const rate = await checkRateLimit(`admin_mfa:${req.adminActor.id}`, 8, 600);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many MFA verification attempts.' });
    }
    const { code } = req.body || {};
    const admin = await getAdminById(req.adminActor.id);
    if (!admin?.mfaSecret) {
      return res.status(400).json({ error: 'Run MFA setup first.' });
    }
    const totp = verifyTotpCode(admin.mfaSecret, code, admin.lastTotpStep ?? null);
    if (!totp.valid) {
      return res.status(400).json({ error: 'Invalid 6-digit MFA code.' });
    }
    await updateAdminUser(admin.id, { mfaEnabled: true, lastTotpStep: totp.step });
    await appendAdminAuditLog({
      adminId: admin.id,
      action: 'ADMIN_MFA_ENABLED',
      targetResource: `admin:${admin.id}`,
      ipAddress: req.ip || '',
    });
    res.json({ mfaEnabled: true });
  }),
);

module.exports = router;
