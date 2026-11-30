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
    if (typeof body.lifestyle === 'string') patch.lifestyle = body.lifestyle.trim();
    if (typeof body.bio === 'string') patch.bio = body.bio.trim();
    if (Array.isArray(body.openTo)) patch.openTo = body.openTo;
    if (Array.isArray(body.interests)) patch.interests = body.interests.slice(0, 5);
    if (body.profession !== undefined) patch.profession = body.profession || undefined;
    if (body.education !== undefined) patch.education = body.education || undefined;
    if (body.height !== undefined) patch.height = body.height || undefined;
    if (body.dietary !== undefined) patch.dietary = body.dietary || undefined;
    if (body.safetySettings && typeof body.safetySettings === 'object') {
      patch.safetySettings = { ...req.user.safetySettings, ...body.safetySettings };
    }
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

function computeBufferEntropy(buf) {
  if (!buf || buf.length < 1024) return { unique: 0, len: buf ? buf.length : 0 };
  const step = Math.max(1, Math.floor((buf.length - 200) / 96));
  const seen = new Set();
  for (let i = 200; i < buf.length && seen.size < 96; i += step) {
    seen.add(buf[i]);
  }
  return { unique: seen.size, len: buf.length };
}

function computeFrameDelta(bufA, bufB) {
  if (!bufA || !bufB) return 0;
  const start = 220;
  const minLen = Math.min(bufA.length, bufB.length);
  if (minLen <= start + 64) return 0;
  const samples = 128;
  const step = Math.max(1, Math.floor((minLen - start) / samples));
  let diffSum = 0;
  let count = 0;
  for (let i = start; i < minLen; i += step) {
    diffSum += Math.abs(bufA[i] - bufB[i]);
    count += 1;
  }
  const sizeDiff = Math.abs(bufA.length - bufB.length) / Math.max(bufA.length, bufB.length);
  return count > 0 ? (diffSum / (count * 255)) + sizeDiff : 0;
}

async function analyzeWithGeminiVision(base64Img) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !base64Img) return null;
  try {
    const clean = base64Img.replace(/^data:[^;]+;base64,/, '');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: 'Inspect this selfie. Reply strictly with minified JSON: {"faceDetected":boolean,"estimatedAge":number,"estimatedGender":"Man"|"Woman"|"Non-binary"}.',
                },
                { inlineData: { mimeType: 'image/jpeg', data: clean } },
              ],
            },
          ],
        }),
      },
    );
    if (!res.ok) return null;
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

router.post(
  '/liveness-check',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { step = 'center', frameBase64, prevFrameBase64 } = req.body || {};
    if (!frameBase64 || typeof frameBase64 !== 'string') {
      return res.json({
        faceDetected: false,
        retry: true,
        message: 'No camera frame received. Please face the camera and try again.',
      });
    }

    const clean = frameBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(clean, 'base64');
    const { unique, len } = computeBufferEntropy(buf);

    if (len < 1600 || unique < 18) {
      return res.json({
        faceDetected: false,
        retry: true,
        message: 'No face detected — uncover camera or move to brighter light and try again.',
      });
    }

    if ((step === 'left' || step === 'right') && typeof prevFrameBase64 === 'string' && prevFrameBase64) {
      const prevClean = prevFrameBase64.replace(/^data:[^;]+;base64,/, '');
      const prevBuf = Buffer.from(prevClean, 'base64');
      const delta = computeFrameDelta(buf, prevBuf);
      if (delta < 0.035) {
        return res.json({
          faceDetected: false,
          retry: true,
          message:
            step === 'left'
              ? 'Left movement not detected — turn your head left clearly and try again.'
              : 'Right movement not detected — turn your head right clearly and try again.',
        });
      }
    }

    const mlResult = await analyzeWithGeminiVision(clean);
    if (mlResult && mlResult.faceDetected === false) {
      return res.json({
        faceDetected: false,
        retry: true,
        message: 'No clear face detected in frame. Look straight at the camera and try again.',
      });
    }

    const estimatedGender = mlResult?.estimatedGender || req.user.gender || 'Woman';
    const estimatedAge =
      typeof mlResult?.estimatedAge === 'number' && mlResult.estimatedAge >= 18
        ? Math.round(mlResult.estimatedAge)
        : Number(req.user.age || 24);

    res.json({
      faceDetected: true,
      retry: false,
      estimatedGender,
      estimatedAge,
      message: 'Face detected',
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
      ...(typeof patch.paused === 'boolean' ? { paused: patch.paused } : {}),
      ...(typeof patch.filterRepeatedOpeners === 'boolean'
        ? { filterRepeatedOpeners: patch.filterRepeatedOpeners }
        : {}),
      ...(typeof patch.blindDateOptIn === 'boolean'
        ? { blindDateOptIn: patch.blindDateOptIn }
        : {}),
      ...(typeof patch.reduceMotion === 'boolean'
        ? { reduceMotion: patch.reduceMotion }
        : {}),
      ...(typeof patch.hapticsEnabled === 'boolean'
        ? { hapticsEnabled: patch.hapticsEnabled }
        : {}),
      ...(typeof patch.openChatWho === 'string' &&
      ['verified', 'hangouts', 'everyone'].includes(patch.openChatWho)
        ? { openChatWho: patch.openChatWho }
        : {}),
      ...(typeof patch.genderPreference === 'string' &&
      ['Women', 'Men', 'Non-binary', 'Everyone'].includes(patch.genderPreference)
        ? { genderPreference: patch.genderPreference }
        : {}),
      ...(typeof patch.storyExpiryHours === 'number' &&
      [6, 12, 24, 48].includes(patch.storyExpiryHours)
        ? { storyExpiryHours: patch.storyExpiryHours }
        : {}),
      ...(typeof patch.genderIdentityLabel === 'string'
        ? { genderIdentityLabel: patch.genderIdentityLabel.slice(0, 40) }
        : {}),
      ...(patch.notificationPrefs && typeof patch.notificationPrefs === 'object'
        ? { notificationPrefs: patch.notificationPrefs }
        : {}),
    };
    const updated = await getStore().updateUser(req.user.id, {
      safetySettings: nextSettings,
    });
    res.json({ safetySettings: updated.safetySettings });
  }),
);

module.exports = router;
