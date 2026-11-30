const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { toPublicUser } = require('../serializers');
const { cacheDelPrefix } = require('../services/redis');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

function computeAgeFromDob(dob) {
  if (!dob) return null;
  const parts = String(dob).split('/');
  if (parts.length !== 3) return null;
  const [mm, dd, yyyy] = parts.map(Number);
  if (!mm || !dd || !yyyy) return null;
  const birth = new Date(yyyy, mm - 1, dd);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

router.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const patch = {};

    if (Array.isArray(body.photos)) {
      if (body.photos.length < 2 && body.onboardingStage && body.onboardingStage !== 1) {
        return res.status(400).json({ error: 'Minimum 2 photos required.' });
      }
      patch.photos = body.photos.slice(0, 6);
    }

    if (typeof body.firstName === 'string') patch.firstName = body.firstName.trim();
    if (typeof body.lastName === 'string') patch.lastName = body.lastName.trim();
    if (typeof body.username === 'string') {
      patch.username = body.username.replace(/^@/, '').trim();
    }
    if (typeof body.dateOfBirth === 'string') {
      const computedAge = computeAgeFromDob(body.dateOfBirth);
      if (computedAge !== null) {
        if (computedAge < 18) {
          return res.status(400).json({
            error: 'You must be at least 18 years old to use Affordating.',
          });
        }
        patch.age = computedAge;
      }
      patch.dateOfBirth = body.dateOfBirth.trim();
    }
    if (typeof body.city === 'string') patch.city = body.city.trim();
    if (typeof body.neighborhood === 'string') {
      patch.neighborhood = body.neighborhood.trim();
    }
    if (typeof body.latitude === 'number' && typeof body.longitude === 'number') {
      patch.latitude = body.latitude;
      patch.longitude = body.longitude;
    }
    if (typeof body.gender === 'string') patch.gender = body.gender;
    if (typeof body.bio === 'string') patch.bio = body.bio.trim();
    if (Array.isArray(body.openTo)) patch.openTo = body.openTo;
    if (Array.isArray(body.interests)) patch.interests = body.interests.slice(0, 5);
    if (body.profession !== undefined) patch.profession = body.profession || undefined;
    if (body.education !== undefined) patch.education = body.education || undefined;
    if (body.height !== undefined) patch.height = body.height || undefined;
    if (body.dietary !== undefined) patch.dietary = body.dietary || undefined;
    if (body.onboardingStage !== undefined) {
      patch.onboardingStage = body.onboardingStage;
    }

    const updated = await getStore().updateUser(req.user.id, patch);
    await cacheDelPrefix('discover:');

    res.json({
      user: toPublicUser(updated, updated.id, req),
      onboardingStage: updated.onboardingStage,
    });
  }),
);

router.post(
  '/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { livenessChecks } = req.body || {};
    if (Array.isArray(livenessChecks)) {
      const required = ['center', 'blink', 'left', 'right'];
      const hasAll = required.every((step) => livenessChecks.includes(step));
      if (!hasAll) {
        return res.status(400).json({
          error: 'Please complete all face liveness steps (center, blink, left, right).',
        });
      }
    }

    const nextStage =
      req.user.onboardingStage === 3 ? 'complete' : req.user.onboardingStage;
    const updated = await getStore().updateUser(req.user.id, {
      isVerified: true,
      onboardingStage: nextStage,
    });

    res.json({
      verified: true,
      livenessSummary: {
        gender: updated.gender,
        age: updated.age,
        ageConfirmed18Plus: Number(updated.age) >= 18,
        checksPassed: Array.isArray(livenessChecks)
          ? livenessChecks
          : ['center', 'blink', 'left', 'right'],
      },
      user: toPublicUser(updated, updated.id, req),
      onboardingStage: updated.onboardingStage,
    });
  }),
);

router.patch(
  '/safety',
  requireAuth,
  asyncHandler(async (req, res) => {
    const patch = req.body || {};
    const nextSettings = {
      ...req.user.safetySettings,
      ...(typeof patch.showDistance === 'boolean'
        ? { showDistance: patch.showDistance }
        : {}),
      ...(typeof patch.showOnlineStatus === 'boolean'
        ? { showOnlineStatus: patch.showOnlineStatus }
        : {}),
      ...(typeof patch.readReceipts === 'boolean'
        ? { readReceipts: patch.readReceipts }
        : {}),
      ...(typeof patch.allowOpenChatNotes === 'boolean'
        ? { allowOpenChatNotes: patch.allowOpenChatNotes }
        : {}),
    };
    const updated = await getStore().updateUser(req.user.id, {
      safetySettings: nextSettings,
    });
    res.json({ safetySettings: updated.safetySettings });
  }),
);

module.exports = router;
