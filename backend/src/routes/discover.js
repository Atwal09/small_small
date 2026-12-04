const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { toPublicUser, serializeConversation } = require('../serializers');
const { emitToUser } = require('../realtime');
const { enqueuePushNotification } = require('../services/jobs');
const { cacheDelPrefix, cacheGetJson, cacheSetJson } = require('../services/redis');
const { getAppConfig } = require('../stores/adminStore');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

async function createOrUpgradeMatch(store, userAId, userBId, req) {
  const alreadyMatched = await store.hasMatch(userAId, userBId);
  if (!alreadyMatched) {
    await store.createMatch(
      `match_${crypto.randomUUID().slice(0, 8)}`,
      userAId,
      userBId,
    );
  }

  let conv = await store.findConversationBetween(userAId, userBId);
  if (!conv) {
    conv = await store.createConversation({
      id: `conv_${crypto.randomUUID().slice(0, 8)}`,
      participantIds: [userAId, userBId],
      isMutualMatch: true,
      initiatedByUserId: userAId,
      unreadBy: { [userAId]: 0, [userBId]: 0 },
      freeMessagesSentBy: { [userAId]: 0, [userBId]: 0 },
      createdAt: Date.now(),
      messages: [],
    });
  } else if (!conv.isMutualMatch) {
    await store.markConversationMutualMatch(conv.id);
    conv = await store.getConversationById(conv.id);
  }

  if (!alreadyMatched) {
    const [userA, userB] = await Promise.all([
      store.getUserById(userAId),
      store.getUserById(userBId),
    ]);
    if (userA && userB) {
      const [convB, convA] = await Promise.all([
        serializeConversation(store, conv, userBId, req),
        serializeConversation(store, conv, userAId, req),
      ]);
      emitToUser(userBId, 'match:created', {
        profile: toPublicUser(userA, userBId, req),
        conversation: convB,
      });
      emitToUser(userAId, 'match:created', {
        profile: toPublicUser(userB, userAId, req),
        conversation: convA,
      });

      enqueuePushNotification(userBId, {
        title: "It's a Match!",
        body: `You and ${userA.firstName || 'someone'} liked each other.`,
        data: { type: 'match', conversationId: conv.id },
      });
      enqueuePushNotification(userAId, {
        title: "It's a Match!",
        body: `You and ${userB.firstName || 'someone'} liked each other.`,
        data: { type: 'match', conversationId: conv.id },
      });
    }
  }

  return conv;
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const maxDistanceKm = Math.max(1, Math.min(200, Number(req.query.maxDistanceKm || 100)));
    const ageMin = Number(req.query.ageMin || 18);
    const ageMax = Number(req.query.ageMax || 99);
    const intent = String(
      req.query.intent || req.user.safetySettings?.intentPreference || 'All',
    );
    const genderPref = String(
      req.query.genderPreference || req.user.safetySettings?.genderPreference || 'Everyone',
    );
    const verifiedOnly = req.query.verifiedOnly === 'true';
    const rawIdentities = req.query.identities
      ? String(req.query.identities).split(',').map((s) => s.trim()).filter(Boolean)
      : !req.query.genderPreference && Array.isArray(req.user.safetySettings?.showMeIdentities)
        ? req.user.safetySettings.showMeIdentities
        : [];
    const appCfg = await getAppConfig();
    const showSeedData = appCfg.showSeedData !== false;
    const identityKey = rawIdentities.slice().sort().join('|');

    const freeRewindsRemaining =
      (req.user.subscriptionTier || 'free') !== 'free'
        ? 999
        : Math.max(0, 3 - Number(req.user.rewindCount || 0));

    const cacheKey = `discover:${meId}:${maxDistanceKm}:${ageMin}:${ageMax}:${intent}:${genderPref}:${verifiedOnly}:${identityKey}:${showSeedData}`;
    const cached = await cacheGetJson(cacheKey);
    const canRewind = await store.hasAnyPass(meId);
    if (cached) {
      return res.json({
        profiles: cached,
        canRewind,
        freeRewindsRemaining,
        rewindLimit: 3,
      });
    }

    const [nearbyUsers, likedArr, passedArr, myMatches] = await Promise.all([
      store.listNearbyUsers(meId, {
        maxDistanceKm,
        lat: req.user.latitude,
        lng: req.user.longitude,
      }),
      store.getLikesFrom(meId),
      store.getPassedIds(meId),
      store.getMatchesForUser(meId),
    ]);

    const likedIds = new Set(likedArr);
    const passedIds = new Set(passedArr);
    const matchedIds = new Set(
      myMatches.flatMap((m) => m.userIds).filter((id) => id !== meId),
    );
    const myInterests = new Set((req.user.interests || []).map((i) => i.toLowerCase()));
    const myIntents = new Set(req.user.openTo || []);

    const SEED_USER_IDS = new Set(['u_ananya', 'u_kabir', 'u_meera', 'u_rohan']);
    const scored = [];
    for (const u of nearbyUsers) {
      if (u.id === meId) continue;
      if (!showSeedData && SEED_USER_IDS.has(u.id)) continue;
      if (u.safetySettings?.paused) continue;
      if (u.safetySettings?.accountStatus === 'suspended' || u.safetySettings?.accountStatus === 'deactivated') {
        continue;
      }
      if (likedIds.has(u.id) || passedIds.has(u.id) || matchedIds.has(u.id)) {
        continue;
      }
      if (await store.isBlockedBetween(meId, u.id)) continue;
      if ((u.age ?? 25) < ageMin || (u.age ?? 25) > ageMax) continue;
      if (verifiedOnly && !u.isVerified) continue;
      if (intent !== 'All' && !(u.openTo || []).includes(intent)) continue;

      const gpNorm = genderPref.toLowerCase().trim();
      if (rawIdentities.length > 0 && !rawIdentities.some((x) => x.toLowerCase().trim() === 'everyone')) {
        const uG = (u.gender || '').toLowerCase().trim();
        const uSub = (u.subGender || u.safetySettings?.genderIdentityLabel || '').toLowerCase().trim();
        const matchesIdentity = rawIdentities.some((pref) => {
          const p = pref.toLowerCase().trim();
          if (p === 'women' || p === 'woman' || p === 'female') return uG === 'woman' || uG === 'female';
          if (p === 'men' || p === 'man' || p === 'male') return uG === 'man' || uG === 'male';
          if (p === 'non-binary' || p === 'nonbinary') return uG === 'non-binary' || (uG !== 'woman' && uG !== 'female' && uG !== 'man' && uG !== 'male');
          return uG === p || uSub === p;
        });
        if (!matchesIdentity) continue;
      } else if (gpNorm !== 'everyone' && gpNorm !== 'all' && gpNorm !== '') {
        const g = (u.gender || '').toLowerCase().trim();
        const sub = (u.subGender || u.safetySettings?.genderIdentityLabel || '').toLowerCase().trim();
        const isFemale = g === 'woman' || g === 'female';
        const isMale = g === 'man' || g === 'male';
        if ((gpNorm === 'women' || gpNorm === 'woman' || gpNorm === 'female') && !isFemale) continue;
        if ((gpNorm === 'men' || gpNorm === 'man' || gpNorm === 'male') && !isMale) continue;
        if ((gpNorm === 'non-binary' || gpNorm === 'nonbinary') && (isFemale || isMale)) continue;
        if (!['women', 'woman', 'female', 'men', 'man', 'male', 'non-binary', 'nonbinary'].includes(gpNorm)) {
          if (g !== gpNorm && sub !== gpNorm) continue;
        }
      }

      const pub = toPublicUser(u, meId, req);
      const sharedInterests = (u.interests || []).filter((i) =>
        myInterests.has(i.toLowerCase()),
      ).length;
      const sharedIntents = (u.openTo || []).filter((i) => myIntents.has(i)).length;
      const dist = typeof pub.distanceKm === 'number' ? pub.distanceKm : 10;
      const score =
        sharedInterests * 15 +
        sharedIntents * 10 +
        (u.isVerified ? 8 : 0) +
        (u.isOnline ? 6 : 0) +
        Math.max(0, 30 - dist);

      scored.push({ pub, score });
    }

    scored.sort((a, b) => b.score - a.score);
    const profiles = scored.map((s) => s.pub);

    await cacheSetJson(cacheKey, profiles, 15);
    res.json({
      profiles,
      canRewind,
      freeRewindsRemaining,
      rewindLimit: 3,
    });
  }),
);

router.post(
  '/like',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { targetUserId } = req.body || {};
    const store = getStore();
    const meId = req.user.id;

    const target = targetUserId ? await store.getUserById(targetUserId) : null;
    if (
      !target ||
      target.id === meId ||
      target.safetySettings?.accountStatus === 'suspended' ||
      target.safetySettings?.accountStatus === 'deactivated' ||
      (await store.isBlockedBetween(meId, targetUserId))
    ) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    await store.addLike(meId, targetUserId);
    await store.removePass(meId, targetUserId);
    await cacheDelPrefix(`discover:${meId}:`);

    const theyLikedMe = await store.hasLike(targetUserId, meId);
    if (theyLikedMe) {
      const conv = await createOrUpgradeMatch(store, meId, targetUserId, req);
      return res.json({
        matched: true,
        matchProfile: toPublicUser(target, meId, req),
        conversation: await serializeConversation(store, conv, meId, req),
      });
    }

    emitToUser(targetUserId, 'like:received', {
      fromUser: toPublicUser(req.user, targetUserId, req),
    });

    enqueuePushNotification(targetUserId, {
      title: 'Someone liked you!',
      body: `${req.user.firstName || 'Someone nearby'} liked your profile on Affordating.`,
      data: { type: 'like', fromUserId: meId },
    });

    res.json({ matched: false });
  }),
);

router.post(
  '/pass',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { targetUserId } = req.body || {};
    if (!targetUserId) {
      return res.status(400).json({ error: 'targetUserId is required.' });
    }
    await getStore().addPass(req.user.id, targetUserId);
    await cacheDelPrefix(`discover:${req.user.id}:`);
    res.json({ ok: true });
  }),
);

router.post(
  '/rewind',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const isPaid = (req.user.subscriptionTier || 'free') !== 'free';
    const currentUsed = Number(req.user.rewindCount || 0);

    if (!isPaid && currentUsed >= 3) {
      return res.status(403).json({
        error: 'You have used all 3 free rewinds. Upgrade to Affordating+ for unlimited rewinds.',
        code: 'FREE_REWIND_LIMIT_REACHED',
        freeRewindsRemaining: 0,
        rewindLimit: 3,
      });
    }

    const popped = await store.popLastPass(meId);
    if (!popped) {
      return res.status(400).json({ error: 'No recent skipped profile to rewind.' });
    }

    const nextUsed = currentUsed + 1;
    await store.updateUser(meId, { rewindCount: nextUsed });
    await cacheDelPrefix(`discover:${meId}:`);

    const [user, canRewind] = await Promise.all([
      store.getUserById(popped.toUserId),
      store.hasAnyPass(meId),
    ]);

    res.json({
      ok: true,
      restoredProfile: user ? toPublicUser(user, meId, req) : null,
      canRewind,
      freeRewindsRemaining: isPaid ? 999 : Math.max(0, 3 - nextUsed),
      rewindLimit: 3,
    });
  }),
);

module.exports = router;
module.exports.createOrUpgradeMatch = createOrUpgradeMatch;
