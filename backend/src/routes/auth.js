const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth, signToken } = require('../auth');
const { toPublicUser } = require('../serializers');
const { checkRateLimit } = require('../services/redis');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

function normalizeContact(provider, contact) {
  const trimmed = String(contact || '').trim();
  return provider === 'email' ? trimmed.toLowerCase() : trimmed.replace(/\s+/g, ' ');
}

function allowDevOtp() {
  return process.env.ALLOW_DEV_OTP !== 'false';
}

router.post(
  '/request-otp',
  asyncHandler(async (req, res) => {
    const { provider, contact } = req.body || {};
    if (provider !== 'phone' && provider !== 'email') {
      return res.status(400).json({ error: 'Invalid verification provider.' });
    }
    const normalized = normalizeContact(provider, contact);
    if (!normalized) {
      return res.status(400).json({ error: 'Please enter a valid contact.' });
    }
    if (provider === 'email' && !normalized.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const rate = await checkRateLimit(`otp_rate:${provider}:${normalized}`, 10, 600);
    if (!rate.allowed) {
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

    console.log(`[OTP] ${provider.toUpperCase()} code for ${normalized}: ${code}`);

    res.json({
      success: true,
      message: `6-digit code sent to ${normalized}`,
      ...(allowDevOtp() ? { devOtp: code } : {}),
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
    if (otpEntry.code !== cleanCode) {
      return res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
    }

    await store.deleteOtp(key);

    let user = await store.findUserByContact(provider, normalized);

    if (!user) {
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
        gender: 'Woman',
        bio: '',
        openTo: ['Dating', 'New friends'],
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
        },
        createdAt: Date.now(),
      });
      await store.addLike('u_meera', user.id);
    } else {
      user = await store.updateUser(user.id, { isOnline: true });
    }

    const token = signToken({ userId: user.id, provider });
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

router.post(
  '/google',
  asyncHandler(async (req, res) => {
    const {
      email = 'ananya.sharma@gmail.com',
      firstName = 'Ananya',
      isSignIn,
    } = req.body || {};
    const normalizedEmail = String(email).trim().toLowerCase();
    const store = getStore();

    let user = await store.findUserByContact('email', normalizedEmail);
    if (!user) {
      const newId = `u_${crypto.randomUUID().slice(0, 8)}`;
      user = await store.createUser({
        id: newId,
        phone: '',
        email: normalizedEmail,
        onboardingStage: isSignIn ? 'complete' : 1,
        firstName: firstName.trim() || 'Alex',
        username: `${(firstName || 'user').toLowerCase().replace(/[^a-z0-9]/g, '')}_${crypto.randomInt(100, 999)}`,
        age: 25,
        dateOfBirth: '08/14/1999',
        city: 'Chandigarh',
        gender: 'Woman',
        bio: '',
        openTo: ['Dating', 'New friends'],
        interests: [],
        photos: [
          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&q=80',
        ],
        isVerified: false,
        distanceKm: 0.5,
        isOnline: true,
        safetySettings: {
          showDistance: true,
          showOnlineStatus: true,
          readReceipts: true,
          allowOpenChatNotes: true,
        },
        createdAt: Date.now(),
      });
      await store.addLike('u_meera', user.id);
    } else {
      user = await store.updateUser(user.id, { isOnline: true });
    }

    const token = signToken({ userId: user.id, provider: 'google' });
    res.json({
      session: {
        token,
        userId: user.id,
        provider: 'google',
        contactLabel: normalizedEmail,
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
    const blockedUserIds = await getStore().getBlockedIdsBy(req.user.id);
    res.json({
      user: toPublicUser(req.user, req.user.id, req),
      onboardingStage: req.user.onboardingStage,
      safetySettings: req.user.safetySettings,
      blockedUserIds,
    });
  }),
);

router.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getStore().updateUser(req.user.id, { isOnline: false });
    res.json({ ok: true });
  }),
);

router.delete(
  '/account',
  requireAuth,
  asyncHandler(async (req, res) => {
    await getStore().deleteUserCascade(req.user.id);
    res.json({ ok: true });
  }),
);

module.exports = router;
