const crypto = require('node:crypto');
const { getAdminById } = require('../stores/adminStore');

const ADMIN_JWT_TTL_MS = 15 * 60 * 1000;

function getAdminSecret() {
  const configured = process.env.ADMIN_JWT_SECRET;
  if (configured && configured.length >= 24) {
    return configured;
  }
  const baseJwt = process.env.JWT_SECRET;
  if (
    baseJwt &&
    baseJwt !== 'affordating-dev-secret-change-in-production' &&
    baseJwt.length >= 24
  ) {
    return crypto
      .createHmac('sha256', baseJwt)
      .update('affordating:admin-jwt:v1')
      .digest('hex');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: ADMIN_JWT_SECRET or JWT_SECRET (>= 24 chars) must be set in production.');
  }
  return 'affordating-dev-secret:admin';
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str) {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64').toString('utf8');
}

function signAdminJwt(admin) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      adminId: admin.id,
      role: admin.role,
      email: admin.email,
      tv: Number(admin.tokenVersion || 0),
      exp: Date.now() + ADMIN_JWT_TTL_MS,
    }),
  );
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getAdminSecret()).update(`${header}.${payload}`).digest(),
  );
  return `${header}.${payload}.${sig}`;
}

function verifyAdminJwt(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const expected = base64UrlEncode(
      crypto.createHmac('sha256', getAdminSecret()).update(`${header}.${payload}`).digest(),
    );
    const bufA = Buffer.from(sig);
    const bufB = Buffer.from(expected);
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload));
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function base32ToBuffer(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(base32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotpSecret() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let secret = '';
  const bytes = crypto.randomBytes(20);
  for (const b of bytes) {
    secret += alphabet[b % 32];
  }
  return secret;
}

function verifyTotpCode(secret, code, lastUsedStep = null) {
  const clean = String(code || '').trim();
  if (!/^\d{6}$/.test(clean)) return { valid: false, step: null };
  const key = base32ToBuffer(secret);
  const counter = Math.floor(Date.now() / 30000);
  for (let offset = -1; offset <= 1; offset++) {
    const step = counter + offset;
    if (lastUsedStep !== null && step <= Number(lastUsedStep)) {
      continue;
    }
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(step));
    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const pos = hmac[hmac.length - 1] & 0xf;
    const num =
      ((hmac[pos] & 0x7f) << 24) |
      ((hmac[pos + 1] & 0xff) << 16) |
      ((hmac[pos + 2] & 0xff) << 8) |
      (hmac[pos + 3] & 0xff);
    const otp = String(num % 1000000).padStart(6, '0');
    if (safeCompare(otp, clean)) return { valid: true, step };
  }
  return { valid: false, step: null };
}

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readCookie(req, name) {
  const raw = req.headers?.cookie;
  if (!raw || typeof raw !== 'string') return '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

async function authenticateAdmin(req, res, next) {
  const adminKey = req.get('x-admin-key') || '';
  const configuredKey = process.env.ADMIN_API_KEY || '';
  if (
    process.env.ALLOW_STATIC_ADMIN_KEY === 'true' &&
    configuredKey &&
    safeCompare(adminKey, configuredKey)
  ) {
    req.adminActor = {
      id: 'adm_api_key',
      name: 'API Key Super Admin',
      email: 'api-key@affordating.app',
      role: 'super_admin',
    };
    return next();
  }

  const header = req.headers.authorization || '';
  const rawToken = header.startsWith('Bearer ')
    ? header.slice(7).trim()
    : readCookie(req, 'aff_adm_access');
  if (!rawToken) {
    return res.status(401).json({ error: 'Admin authentication required.' });
  }
  const decoded = verifyAdminJwt(rawToken);
  if (!decoded?.adminId) {
    return res.status(401).json({ error: 'Admin session expired or invalid.' });
  }

  const admin = await getAdminById(decoded.adminId);
  if (!admin || admin.status !== 'active') {
    return res.status(403).json({ error: 'Admin account is disabled.' });
  }
  if (Number(decoded.tv || 0) !== Number(admin.tokenVersion || 0)) {
    return res.status(401).json({ error: 'Admin session revoked. Please sign in again.' });
  }

  req.adminActor = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    mfaEnabled: admin.mfaEnabled,
  };
  return next();
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    const role = req.adminActor?.role;
    if (!role) {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    if (role === 'super_admin' || allowedRoles.includes(role)) {
      return next();
    }
    return res.status(403).json({
      error: `Role "${role}" is not authorized for this operation.`,
    });
  };
}

module.exports = {
  signAdminJwt,
  verifyAdminJwt,
  generateTotpSecret,
  verifyTotpCode,
  authenticateAdmin,
  requireRole,
};
