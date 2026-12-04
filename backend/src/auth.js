const crypto = require('node:crypto');
const { getStore } = require('./db');

const FALLBACK_DEV_SECRET = 'affordating-dev-secret-change-in-production';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function getJwtSecret() {
  const configured = process.env.JWT_SECRET;
  if (
    process.env.NODE_ENV === 'production' &&
    (!configured || configured === FALLBACK_DEV_SECRET || configured.length < 24)
  ) {
    throw new Error('FATAL: JWT_SECRET must be set (>= 24 chars) in production.');
  }
  return configured || FALLBACK_DEV_SECRET;
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(str) {
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signToken(payload) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: Date.now(),
      exp: Date.now() + TOKEN_TTL_MS,
    }),
  );
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
  );
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, sig] = parts;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
  );

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifyToken(token);
    if (!payload || !payload.userId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const user = await getStore().getUserById(payload.userId);
    if (!user) {
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    if (typeof payload.tv !== 'number' || payload.tv !== Number(user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Session revoked. Please sign in again.' });
    }
    if (user.safetySettings?.accountStatus === 'suspended') {
      return res.status(403).json({
        error: 'This account has been suspended and cannot access Affordating.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    if (user.safetySettings?.accountStatus === 'deactivated') {
      return res.status(403).json({
        error: 'Your account is deactivated. Sign in again to recover it.',
        code: 'ACCOUNT_DEACTIVATED',
      });
    }

    req.user = user;
    req.authPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  signToken,
  verifyToken,
  requireAuth,
};
