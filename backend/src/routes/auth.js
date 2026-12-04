const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth, signToken } = require('../auth');
const { toPublicUser } = require('../serializers');
const { checkRateLimit, cacheDelPrefix } = require('../services/redis');
const { getMailProvider, isEmailDeliveryConfigured, sendOtpEmail } = require('../services/mailer');
const { disconnectUserSockets, emitToAdmins } = require('../realtime');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedRedirectUri(rawUri) {
  const s = String(rawUri || '').trim();
  if (!s) return false;
  if (s === 'affordating://auth-callback') {
    return true;
  }
  if (process.env.NODE_ENV !== 'production' && /^exp:\/\/(127\.0\.0\.1|localhost|10\.|192\.168\.|172\.)/.test(s)) {
    return true;
  }
  return false;
}

function computeRequiredOnboardingStage(user) {
  if (user.onboardingStage === 'complete' || user.isVerified) {
    return 'complete';
  }
  if (
    !user.firstName ||
    !user.username ||
    !user.dateOfBirth ||
    !user.gender ||
    !Array.isArray(user.photos) ||
    user.photos.length < 2
  ) {
    return 1;
  }
  if (user.onboardingStage === 2) {
    return 2;
  }
  return 3;
}

function normalizeContact(provider, contact) {
  const trimmed = String(contact || '').trim();
  return provider === 'email' ? trimmed.toLowerCase() : trimmed.replace(/[^\d+]/g, '');
}

function allowDevOtp() {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_OTP === 'true';
}

function isGoogleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function resolvePublicBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) {
    return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host');
  return `${proto}://${host}`;
}

function upgradeGooglePhoto(url) {
  if (!url || typeof url !== 'string') return '';
  return url.replace(/=s\d+-c$/, '=s400-c');
}

async function upsertGoogleUser(store, { email, firstName, lastName, photoUrl, isSignIn }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    throw new Error('Google account did not return a valid email address.');
  }

  const highResPhoto = upgradeGooglePhoto(photoUrl);
  let user = await store.findUserByContact('email', normalizedEmail);
  if (!user) {
    const newId = `u_${crypto.randomUUID().slice(0, 8)}`;
    const cleanFirst = (firstName || normalizedEmail.split('@')[0] || 'Alex').trim();
    user = await store.createUser({
      id: newId,
      phone: '',
      email: normalizedEmail,
      onboardingStage: 1,
      firstName: cleanFirst.slice(0, 24),
      lastName: lastName ? String(lastName).trim().slice(0, 24) : undefined,
      username: `${cleanFirst.toLowerCase().replace(/[^a-z0-9]/g, '') || 'user'}_${crypto.randomInt(100, 999)}`.slice(0, 20),
      age: 24,
      dateOfBirth: '',
      city: 'Chandigarh',
      gender: '',
      bio: '',
      openTo: [],
      interests: [],
      photos: highResPhoto ? [highResPhoto] : [],
      isVerified: false,
      distanceKm: 0.5,
      isOnline: true,
      safetySettings: {
        showDistance: true,
        showOnlineStatus: true,
        readReceipts: true,
        allowOpenChatNotes: true,
        storyExpiryHours: 24,
        genderPreference: 'Everyone',
        accountStatus: 'active',
      },
      createdAt: Date.now(),
    });
    await store.addLike('u_meera', user.id);
  } else {
    if (user.safetySettings?.accountStatus === 'suspended') {
      const err = new Error('This account has been suspended.');
      err.statusCode = 403;
      throw err;
    }
    const patch = {
      isOnline: true,
      ...(user.safetySettings?.accountStatus === 'deactivated'
        ? {
            safetySettings: {
              ...user.safetySettings,
              accountStatus: 'active',
            },
          }
        : {}),
    };
    if (firstName && !user.firstName) {
      patch.firstName = String(firstName).trim().slice(0, 24);
    }
    if (highResPhoto && (!Array.isArray(user.photos) || user.photos.length === 0)) {
      patch.photos = [highResPhoto];
    }
    const requiredStage =
      user.onboardingStage === 'complete' || user.isVerified
        ? 'complete'
        : computeRequiredOnboardingStage({ ...user, ...patch });
    if (user.onboardingStage !== requiredStage) {
      patch.onboardingStage = requiredStage;
    }
    user = await store.updateUser(user.id, patch);
  }
  return user;
}

router.get('/config', (_req, res) => {
  res.json({
    googleOAuthEnabled: isGoogleOAuthConfigured(),
    emailDeliveryConfigured: isEmailDeliveryConfigured(),
    emailProvider: getMailProvider(),
    allowDevOtp: allowDevOtp(),
  });
});

router.post(
  '/request-otp',
  asyncHandler(async (req, res) => {
    const { provider, contact } = req.body || {};
    if (provider !== 'phone' && provider !== 'email') {
      return res.status(400).json({ error: 'Invalid verification provider.' });
    }
    if (provider === 'phone' && process.env.NODE_ENV === 'production') {
      return res.status(501).json({
        error: 'SMS OTP is not configured yet. Please sign in with Email or Google.',
        code: 'SMS_NOT_CONFIGURED',
      });
    }
    const normalized = normalizeContact(provider, contact);
    if (!normalized) {
      return res.status(400).json({ error: 'Please enter a valid contact.' });
    }
    if (provider === 'email' && !EMAIL_REGEX.test(normalized)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const [rate, ipRate] = await Promise.all([
      checkRateLimit(`otp_rate:${provider}:${normalized}`, 10, 600),
      checkRateLimit(`otp_ip:${req.ip}`, 25, 600),
    ]);
    if (!rate.allowed || !ipRate.allowed) {
      return res
        .status(429)
        .json({ error: 'Too many OTP requests. Please wait a few minutes.' });
    }

    const code = String(crypto.randomInt(100000, 999999));
    const store = getStore();
    await store.saveOtp(`${provider}:${normalized}`, {
      code,
      provider,
      contact: normalized,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    let deliveredViaEmail = false;
    if (provider === 'email' && isEmailDeliveryConfigured()) {
      try {
        await sendOtpEmail(normalized, code);
        deliveredViaEmail = true;
      } catch (mailErr) {
        console.error('[OTP Email Error]', mailErr);
        await store.deleteOtp(`${provider}:${normalized}`).catch(() => {});
        return res.status(502).json({
          error: `Email delivery failed: ${mailErr.message || 'Check email configuration.'}`,
          code: 'EMAIL_SEND_FAILED',
        });
      }
    } else if (provider === 'email' && !allowDevOtp()) {
      await store.deleteOtp(`${provider}:${normalized}`).catch(() => {});
      return res.status(503).json({
        error: 'Email delivery is not configured on the server yet.',
        code: 'EMAIL_NOT_CONFIGURED',
      });
    }

    if (process.env.NODE_ENV !== 'production') {
      console.log(
        `[OTP] ${provider.toUpperCase()} code for ${normalized}${deliveredViaEmail ? ' (emailed)' : ' (dev log)'}: ${code}`,
      );
    }

    res.json({
      success: true,
      delivery: deliveredViaEmail ? 'email' : 'dev',
      message: deliveredViaEmail
        ? `6-digit code emailed to ${normalized}`
        : `6-digit code sent to ${normalized}`,
      ...(allowDevOtp() && !deliveredViaEmail ? { devOtp: code } : {}),
    });
  }),
);

router.post(
  '/verify-otp',
  asyncHandler(async (req, res) => {
    const { provider, contact, code } = req.body || {};
    if (provider !== 'phone' && provider !== 'email') {
      return res.status(400).json({ error: 'Invalid verification provider.' });
    }

    const normalized = normalizeContact(provider, contact);
    const cleanCode = String(code || '').trim();
    if (cleanCode.length !== 6) {
      return res
        .status(400)
        .json({ error: 'Please enter the full 6-digit verification code.' });
    }

    const verifyRate = await checkRateLimit(`otp_verify:${req.ip}:${provider}:${normalized}`, 10, 900);
    if (!verifyRate.allowed) {
      return res.status(429).json({
        error: 'Too many failed verification attempts. Please wait 15 minutes.',
      });
    }

    const store = getStore();
    const key = `${provider}:${normalized}`;
    const otpEntry = await store.getOtp(key);

    if (!otpEntry) {
      return res
        .status(400)
        .json({ error: 'Verification code expired or not requested.' });
    }
    if (otpEntry.expiresAt < Date.now()) {
      await store.deleteOtp(key);
      return res
        .status(400)
        .json({ error: 'Verification code expired. Please request a new one.' });
    }

    const bufExpected = Buffer.from(String(otpEntry.code || ''));
    const bufActual = Buffer.from(cleanCode);
    const codeMatches =
      bufExpected.length === bufActual.length && crypto.timingSafeEqual(bufExpected, bufActual);
    if (!codeMatches) {
      const failures =
        typeof store.incrementOtpFailure === 'function'
          ? await store.incrementOtpFailure(key)
          : 1;
      if (failures >= 5) {
        await store.deleteOtp(key);
        return res.status(400).json({
          error: 'Too many incorrect attempts. Code invalidated — please request a new code.',
        });
      }
      return res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
    }

    await store.deleteOtp(key);

    let user = await store.findUserByContact(provider, normalized);
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const newId = `u_${crypto.randomUUID().slice(0, 8)}`;
      user = await store.createUser({
        id: newId,
        phone: provider === 'phone' ? normalized : '',
        email: provider === 'email' ? normalized : '',
        onboardingStage: 1,
        firstName: '',
        username: `hangout_${crypto.randomInt(100, 999)}`,
        age: 24,
        dateOfBirth: '',
        city: 'Chandigarh',
        gender: '',
        bio: '',
        openTo: [],
        interests: [],
        photos: [],
        isVerified: false,
        distanceKm: 0.5,
        isOnline: true,
        safetySettings: {
          showDistance: true,
          showOnlineStatus: true,
          readReceipts: true,
          allowOpenChatNotes: true,
          storyExpiryHours: 24,
          genderPreference: 'Everyone',
          accountStatus: 'active',
        },
        createdAt: Date.now(),
      });
      await store.addLike('u_meera', user.id);
    } else {
      if (user.safetySettings?.accountStatus === 'suspended') {
        return res.status(403).json({
          error: 'This account has been suspended.',
          code: 'ACCOUNT_SUSPENDED',
        });
      }
      user = await store.updateUser(user.id, {
        isOnline: true,
        ...(user.safetySettings?.accountStatus === 'deactivated'
          ? {
              safetySettings: {
                ...user.safetySettings,
                accountStatus: 'active',
              },
            }
          : {}),
      });
    }

    const requiredStage = computeRequiredOnboardingStage(user);
    if (user.onboardingStage !== requiredStage) {
      user = await store.updateUser(user.id, { onboardingStage: requiredStage });
    }

    const token = signToken({ userId: user.id, provider, tv: Number(user.tokenVersion || 0) });
    if (isNewUser) {
      emitToAdmins('admin:users:updated', { userId: user.id, event: 'signup' });
    }
    res.json({
      session: {
        token,
        userId: user.id,
        provider,
        contactLabel: normalized,
        onboardingStage: user.onboardingStage,
      },
      user: toPublicUser(user, user.id, req),
      safetySettings: user.safetySettings,
    });
  }),
);

router.get(
  '/google/start',
  asyncHandler(async (req, res) => {
    const startRate = await checkRateLimit(`gstart:${req.ip}`, 30, 600);
    if (!startRate.allowed) {
      return res.status(429).json({ error: 'Too many sign-in attempts.' });
    }
    if (!isGoogleOAuthConfigured()) {
      return res.status(503).json({
        error: 'Google OAuth is not configured on the server yet (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).',
        code: 'GOOGLE_NOT_CONFIGURED',
      });
    }

    const requestedRedirect = String(req.query.redirectUri || 'affordating://auth-callback').trim();
    const appRedirect = isAllowedRedirectUri(requestedRedirect)
      ? requestedRedirect
      : 'affordating://auth-callback';
    const isSignIn = req.query.mode === 'signin';
    const state = crypto.randomBytes(20).toString('hex');
    const callbackUrl = `${resolvePublicBaseUrl(req)}/api/auth/google/callback`;

    const store = getStore();
    await store.saveOtp(`gstate:${state}`, {
      code: state,
      provider: 'google',
      contact: JSON.stringify({ appRedirect, isSignIn, callbackUrl }),
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
      access_type: 'online',
    });

    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    if (req.query.redirect === '1') {
      return res.redirect(authUrl);
    }
    res.json({ authUrl, callbackUrl });
  }),
);

router.get(
  '/google/callback',
  asyncHandler(async (req, res) => {
    const { code, state, error: oauthError } = req.query || {};
    const store = getStore();
    const stateEntry = state ? await store.getOtp(`gstate:${String(state)}`) : null;
    if (state) {
      await store.deleteOtp(`gstate:${String(state)}`).catch(() => {});
    }

    let appRedirect = 'affordating://auth-callback';
    let isSignIn = false;
    let callbackUrl = `${resolvePublicBaseUrl(req)}/api/auth/google/callback`;

    if (stateEntry?.contact) {
      try {
        const meta = JSON.parse(stateEntry.contact);
        if (meta.appRedirect && isAllowedRedirectUri(meta.appRedirect)) {
          appRedirect = meta.appRedirect;
        }
        isSignIn = Boolean(meta.isSignIn);
        if (meta.callbackUrl) callbackUrl = meta.callbackUrl;
      } catch {
        // Use defaults
      }
    }

    const redirectWithError = (msg) => {
      const sep = appRedirect.includes('?') ? '&' : '?';
      const deepLink = `${appRedirect}${sep}error=${encodeURIComponent(msg)}`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
      res.send(`<!doctype html><html><head><meta http-equiv="refresh" content="0;url=${escapeHtml(deepLink)}"></head><body style="font-family:sans-serif;text-align:center;padding:40px;background:#fdf9f8;color:#1c1515">
        <h2>Google Sign-In Cancelled</h2>
        <p>${escapeHtml(msg)}</p>
        <a href="${escapeHtml(deepLink)}" style="display:inline-block;margin-top:16px;padding:12px 24px;background:#a91d2e;color:#fff;border-radius:999px;text-decoration:none;font-weight:700">Return to Affordating</a>
      </body></html>`);
    };

    if (oauthError) {
      return redirectWithError(String(oauthError));
    }
    if (!stateEntry || !code) {
      return redirectWithError('Invalid or expired Google sign-in session.');
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: process.env.GOOGLE_CLIENT_ID || '',
        client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
      }).toString(),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectWithError(tokenJson.error_description || 'Could not verify Google login.');
    }

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = await userInfoRes.json();
    if (!userInfoRes.ok || !profile.email) {
      return redirectWithError('Could not load your Google account email.');
    }
    if (profile.email_verified !== true && profile.email_verified !== 'true') {
      return redirectWithError('Your Google account email must be verified.');
    }

    const exchangeCode = crypto.randomBytes(24).toString('hex');
    await store.saveOtp(`gcode:${exchangeCode}`, {
      code: exchangeCode,
      provider: 'google',
      contact: JSON.stringify({
        email: profile.email,
        firstName: profile.given_name || profile.name?.split(' ')[0] || 'Alex',
        lastName: profile.family_name || '',
        photoUrl: profile.picture || '',
        isSignIn,
      }),
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    const sep = appRedirect.includes('?') ? '&' : '?';
    const deepLink = `${appRedirect}${sep}code=${encodeURIComponent(exchangeCode)}`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.send(`<!doctype html><html><head><meta http-equiv="refresh" content="0;url=${escapeHtml(deepLink)}"></head><body style="font-family:-apple-system,sans-serif;text-align:center;padding:48px 24px;background:#fdf9f8;color:#1c1515">
      <div style="display:inline-block;background:#ff5459;color:#fff;font-weight:800;padding:8px 16px;border-radius:999px;margin-bottom:16px">Affordating</div>
      <h2 style="margin:8px 0">Signed in as ${escapeHtml(profile.email)}</h2>
      <p style="color:#6e6262">Returning you to the Affordating app...</p>
      <a href="${escapeHtml(deepLink)}" style="display:inline-block;margin-top:16px;padding:14px 28px;background:#a91d2e;color:#fff;border-radius:999px;text-decoration:none;font-weight:700">Open Affordating</a>
    </body></html>`);
  }),
);

router.post(
  '/google/exchange',
  asyncHandler(async (req, res) => {
    const exRate = await checkRateLimit(`gex:${req.ip}`, 20, 600);
    if (!exRate.allowed) {
      return res.status(429).json({ error: 'Too many Google sign-in attempts.' });
    }
    const { code } = req.body || {};
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      return res.status(400).json({ error: 'Missing Google exchange code.' });
    }

    const store = getStore();
    const entry = await store.getOtp(`gcode:${cleanCode}`);
    if (!entry || entry.expiresAt < Date.now()) {
      if (entry) await store.deleteOtp(`gcode:${cleanCode}`).catch(() => {});
      return res.status(400).json({ error: 'Google sign-in code expired. Please try again.' });
    }
    await store.deleteOtp(`gcode:${cleanCode}`);

    const profile = JSON.parse(entry.contact);
    const user = await upsertGoogleUser(store, profile);
    const token = signToken({ userId: user.id, provider: 'google', tv: Number(user.tokenVersion || 0) });
    emitToAdmins('admin:users:updated', { userId: user.id, event: 'google_signin' });

    res.json({
      session: {
        token,
        userId: user.id,
        provider: 'google',
        contactLabel: user.email,
        onboardingStage: user.onboardingStage,
      },
      user: toPublicUser(user, user.id, req),
      safetySettings: user.safetySettings,
    });
  }),
);

router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const tokRate = await checkRateLimit(`gtok:${req.ip}`, 20, 600);
    if (!tokRate.allowed) {
      return res.status(429).json({ error: 'Too many Google sign-in attempts.' });
    }
    const {
      idToken,
      accessToken,
      email = 'ananya.sharma@gmail.com',
      firstName = 'Ananya',
      isSignIn,
    } = req.body || {};

    let verifiedEmail = email;
    let verifiedFirstName = firstName;
    let verifiedLastName = '';
    let verifiedPhoto = '';

    if (idToken) {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(String(idToken))}`,
      );
      const info = await infoRes.json();
      if (!infoRes.ok || !info.email) {
        return res.status(401).json({ error: 'Invalid Google ID token.' });
      }
      if (info.email_verified !== 'true' && info.email_verified !== true) {
        return res.status(401).json({ error: 'Google account email is not verified.' });
      }
      if (process.env.GOOGLE_CLIENT_ID && info.aud !== process.env.GOOGLE_CLIENT_ID) {
        return res.status(401).json({ error: 'Google token audience mismatch.' });
      }
      verifiedEmail = info.email;
      verifiedFirstName = info.given_name || info.name?.split(' ')[0] || 'Alex';
      verifiedLastName = info.family_name || '';
      verifiedPhoto = info.picture || '';
    } else if (accessToken) {
      const [infoRes, tokRes] = await Promise.all([
        fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${String(accessToken)}` },
        }),
        fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(String(accessToken))}`,
        ),
      ]);
      const [info, tokInfo] = await Promise.all([infoRes.json(), tokRes.json()]);
      if (
        !infoRes.ok ||
        !tokRes.ok ||
        !info.email ||
        (info.email_verified !== true && info.email_verified !== 'true')
      ) {
        return res.status(401).json({ error: 'Invalid or unverified Google access token.' });
      }
      if (
        process.env.GOOGLE_CLIENT_ID &&
        tokInfo.aud !== process.env.GOOGLE_CLIENT_ID &&
        tokInfo.azp !== process.env.GOOGLE_CLIENT_ID
      ) {
        return res.status(401).json({ error: 'Google access token audience mismatch.' });
      }
      verifiedEmail = info.email;
      verifiedFirstName = info.given_name || info.name?.split(' ')[0] || 'Alex';
      verifiedLastName = info.family_name || '';
      verifiedPhoto = info.picture || '';
    } else if (!(process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_GOOGLE === 'true')) {
      return res.status(400).json({ error: 'Google authentication token is required.' });
    }

    const store = getStore();
    const user = await upsertGoogleUser(store, {
      email: verifiedEmail,
      firstName: verifiedFirstName,
      lastName: verifiedLastName,
      photoUrl: verifiedPhoto,
      isSignIn,
    });

    const token = signToken({ userId: user.id, provider: 'google', tv: Number(user.tokenVersion || 0) });
    res.json({
      session: {
        token,
        userId: user.id,
        provider: 'google',
        contactLabel: user.email,
        onboardingStage: user.onboardingStage,
      },
      user: toPublicUser(user, user.id, req),
      safetySettings: user.safetySettings,
    });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const requiredStage = computeRequiredOnboardingStage(req.user);
    const currentUser =
      req.user.onboardingStage !== requiredStage
        ? await store.updateUser(req.user.id, { onboardingStage: requiredStage })
        : req.user;
    const blockedUserIds = await store.getBlockedIdsBy(req.user.id);
    res.json({
      user: toPublicUser(currentUser, currentUser.id, req),
      onboardingStage: requiredStage,
      safetySettings: currentUser.safetySettings,
      blockedUserIds,
    });
  }),
);

router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getStore().updateUser(req.user.id, {
      isOnline: false,
      tokenVersion: Number(req.user.tokenVersion || 0) + 1,
    });
    disconnectUserSockets(req.user.id);
    res.json({ ok: true });
  }),
);

router.post(
  '/deactivate',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getStore().updateUser(req.user.id, {
      isOnline: false,
      tokenVersion: Number(req.user.tokenVersion || 0) + 1,
      safetySettings: {
        ...req.user.safetySettings,
        accountStatus: 'deactivated',
      },
    });
    await cacheDelPrefix('discover:');
    disconnectUserSockets(req.user.id);
    emitToAdmins('admin:users:updated', { userId: req.user.id, event: 'deactivated' });
    res.json({ ok: true });
  }),
);

router.delete(
  '/account',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getStore().deleteUserCascade(req.user.id);
    await cacheDelPrefix('discover:');
    disconnectUserSockets(req.user.id);
    emitToAdmins('admin:users:updated', { userId: req.user.id, event: 'deleted' });
    res.json({ ok: true });
  }),
);

module.exports = router;
