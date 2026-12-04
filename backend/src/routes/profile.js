const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { toPublicUser } = require('../serializers');
const { cacheDelPrefix } = require('../services/redis');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

function computeAgeFromDob(dob) {
  if (!dob) return null;
  const match = String(dob).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const mm = Number(match[1]);
  const dd = Number(match[2]);
  const yyyy = Number(match[3]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || yyyy < 1900 || yyyy > 2100) return null;
  const birth = new Date(yyyy, mm - 1, dd);
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getFullYear() !== yyyy ||
    birth.getMonth() !== mm - 1 ||
    birth.getDate() !== dd
  ) {
    return null;
  }
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

const ALLOWED_SAFE_PREF_KEYS = new Set([
  'showDistance',
  'showOnlineStatus',
  'readReceipts',
  'allowOpenChatNotes',
  'paused',
  'filterRepeatedOpeners',
  'blindDateOptIn',
  'reduceMotion',
  'hapticsEnabled',
  'openChatWho',
  'genderPreference',
  'showMeIdentities',
  'intentPreference',
  'ageMin',
  'ageMax',
  'maxDistanceKm',
  'verifiedOnly',
  'storyExpiryHours',
  'genderIdentityLabel',
  'notificationPrefs',
]);

function sanitizeSafetyPatch(currentSettings, rawPatch) {
  if (!rawPatch || typeof rawPatch !== 'object') return {};
  const next = {};
  for (const key of ALLOWED_SAFE_PREF_KEYS) {
    if (!(key in rawPatch)) continue;
    const val = rawPatch[key];
    if (
      [
        'showDistance',
        'showOnlineStatus',
        'readReceipts',
        'allowOpenChatNotes',
        'paused',
        'filterRepeatedOpeners',
        'blindDateOptIn',
        'reduceMotion',
        'hapticsEnabled',
        'verifiedOnly',
      ].includes(key) &&
      typeof val === 'boolean'
    ) {
      next[key] = val;
    } else if (key === 'openChatWho' && ['verified', 'hangouts', 'everyone'].includes(val)) {
      next[key] = val;
    } else if (key === 'genderPreference' && typeof val === 'string' && val.length <= 40) {
      next[key] = val;
    } else if (key === 'showMeIdentities' && Array.isArray(val)) {
      next[key] = val.map((x) => String(x).slice(0, 40)).slice(0, 15);
    } else if (
      key === 'intentPreference' &&
      ['All', 'Dating', 'New friends', 'Activity buddies'].includes(val)
    ) {
      next[key] = val;
    } else if (key === 'ageMin' && typeof val === 'number') {
      next[key] = Math.max(18, Math.min(99, Math.round(val)));
    } else if (key === 'ageMax' && typeof val === 'number') {
      next[key] = Math.max(18, Math.min(99, Math.round(val)));
    } else if (key === 'maxDistanceKm' && typeof val === 'number') {
      next[key] = Math.max(1, Math.min(200, Math.round(val)));
    } else if (key === 'storyExpiryHours' && [6, 12, 24, 48].includes(val)) {
      next[key] = val;
    } else if (key === 'genderIdentityLabel' && typeof val === 'string') {
      next[key] = val.trim().slice(0, 40);
    } else if (key === 'notificationPrefs' && val && typeof val === 'object' && !Array.isArray(val)) {
      const cleanPrefs = {};
      for (const [pk, pv] of Object.entries(val)) {
        if (typeof pk === 'string' && pk.length <= 40 && typeof pv === 'boolean') {
          cleanPrefs[pk] = pv;
        }
      }
      next[key] = cleanPrefs;
    }
  }
  return { ...currentSettings, ...next };
}

router.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const patch = {};

    if (Array.isArray(body.photos)) {
      const cleanedPhotos = body.photos
        .filter(
          (p) =>
            typeof p === 'string' &&
            p.length <= 1024 &&
            (/^https?:\/\//i.test(p) || p.startsWith('/uploads/')),
        )
        .slice(0, 6);
      if (cleanedPhotos.length < 2 && body.onboardingStage && body.onboardingStage !== 1) {
        return res.status(400).json({ error: 'Minimum 2 uploaded photos required.' });
      }
      patch.photos = cleanedPhotos;
    }

    if (typeof body.firstName === 'string') patch.firstName = body.firstName.trim().slice(0, 40);
    if (typeof body.lastName === 'string') patch.lastName = body.lastName.trim().slice(0, 40);
    if (typeof body.username === 'string') {
      patch.username = body.username.replace(/^@/, '').trim().slice(0, 30);
    }
    if (typeof body.dateOfBirth === 'string' && body.dateOfBirth.trim()) {
      const computedAge = computeAgeFromDob(body.dateOfBirth);
      if (computedAge === null || computedAge > 110) {
        return res.status(400).json({
          error: 'Please enter a valid date of birth (MM/DD/YYYY).',
        });
      }
      if (computedAge < 18) {
        return res.status(400).json({
          error: 'You must be at least 18 years old to use Affordating.',
        });
      }
      patch.age = computedAge;
      patch.dateOfBirth = body.dateOfBirth.trim();
    }
    if (typeof body.city === 'string') patch.city = body.city.trim().slice(0, 80);
    if (typeof body.neighborhood === 'string') {
      patch.neighborhood = body.neighborhood.trim().slice(0, 80);
    }
    if (
      typeof body.latitude === 'number' &&
      typeof body.longitude === 'number' &&
      Number.isFinite(body.latitude) &&
      Number.isFinite(body.longitude) &&
      body.latitude >= -90 &&
      body.latitude <= 90 &&
      body.longitude >= -180 &&
      body.longitude <= 180
    ) {
      patch.latitude = body.latitude;
      patch.longitude = body.longitude;
    }
    if (typeof body.gender === 'string') patch.gender = body.gender.trim().slice(0, 40);
    if (body.subGender !== undefined) {
      patch.subGender = typeof body.subGender === 'string' ? body.subGender.trim().slice(0, 40) : undefined;
    }
    if (typeof body.lifestyle === 'string') patch.lifestyle = body.lifestyle.trim().slice(0, 40);
    if (typeof body.bio === 'string') patch.bio = body.bio.trim().slice(0, 500);
    if (Array.isArray(body.openTo)) patch.openTo = body.openTo.map((x) => String(x).slice(0, 40)).slice(0, 8);
    if (Array.isArray(body.interests)) patch.interests = body.interests.map((x) => String(x).slice(0, 40)).slice(0, 8);
    if (body.profession !== undefined) patch.profession = body.profession ? String(body.profession).slice(0, 60) : undefined;
    if (body.education !== undefined) patch.education = body.education ? String(body.education).slice(0, 80) : undefined;
    if (body.height !== undefined) patch.height = body.height ? String(body.height).slice(0, 30) : undefined;
    if (body.dietary !== undefined) patch.dietary = body.dietary ? String(body.dietary).slice(0, 40) : undefined;

    if (body.safetySettings && typeof body.safetySettings === 'object') {
      patch.safetySettings = sanitizeSafetyPatch(req.user.safetySettings, body.safetySettings);
    }

    // Only allow advancing through numeric onboarding steps (1 -> 2 -> 3); 'complete' requires /api/verification
    if (body.onboardingStage !== undefined && body.onboardingStage !== 'complete') {
      const stageNum = Number(body.onboardingStage);
      if ([1, 2, 3].includes(stageNum)) {
        patch.onboardingStage = stageNum;
      }
    }

    const updated = await getStore().updateUser(req.user.id, patch);
    await cacheDelPrefix('discover:');

    res.json({
      user: toPublicUser(updated, updated.id, req),
      onboardingStage: updated.onboardingStage,
    });
  }),
);

// Liveness & anti-spoofing handled exclusively by /api/verification (no LLM inference)
router.post(
  '/verify',
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.status(410).json({
      error:
        'Legacy direct verify is disabled. Complete biometric session via /api/verification/sessions.',
    });
  }),
);

router.patch(
  '/safety',
  requireAuth,
  asyncHandler(async (req, res) => {
    const nextSettings = sanitizeSafetyPatch(req.user.safetySettings, req.body || {});
    const updated = await getStore().updateUser(req.user.id, {
      safetySettings: nextSettings,
    });
    await cacheDelPrefix(`discover:${req.user.id}:`);
    res.json({ safetySettings: updated.safetySettings });
  }),
);

module.exports = router;
