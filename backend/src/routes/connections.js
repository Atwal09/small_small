const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const {
  formatTimeAgo,
  serializeConversation,
  toPublicUser,
} = require('../serializers');
const { createOrUpgradeMatch } = require('./discover');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;

    const [myMatches, incomingLikes] = await Promise.all([
      store.getMatchesForUser(meId),
      store.getLikesTo(meId),
    ]);

    const matchedUserIds = new Set(
      myMatches.flatMap((m) => m.userIds).filter((id) => id !== meId),
    );

    const likesReceived = [];
    for (const l of incomingLikes) {
      if (matchedUserIds.has(l.fromUserId)) continue;
      if (await store.isBlockedBetween(meId, l.fromUserId)) continue;
      const sender = await store.getUserById(l.fromUserId);
      if (!sender) continue;
      likesReceived.push({
        id: `like_${sender.id}`,
        profile: toPublicUser(sender, meId, req),
        kind: 'like_received',
        createdAtLabel: formatTimeAgo(l.createdAt),
      });
    }

    const matches = [];
    for (const m of myMatches) {
      const otherId = m.userIds.find((id) => id !== meId);
      if (!otherId || (await store.isBlockedBetween(meId, otherId))) continue;
      const other = await store.getUserById(otherId);
      if (!other) continue;
      matches.push({
        id: m.id,
        profile: toPublicUser(other, meId, req),
        kind: 'match',
        createdAtLabel: `Matched ${formatTimeAgo(m.createdAt)}`,
      });
    }

    res.json({ likesReceived, matches });
  }),
);

router.post(
  '/:userId/respond',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const { accept } = req.body || {};
    const store = getStore();
    const meId = req.user.id;

    const target = await store.getUserById(userId);
    if (
      !target ||
      target.safetySettings?.accountStatus === 'suspended' ||
      target.safetySettings?.accountStatus === 'deactivated' ||
      (await store.isBlockedBetween(meId, userId))
    ) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (accept) {
      await store.addLike(meId, userId);
      const conv = await createOrUpgradeMatch(store, meId, userId, req);
      return res.json({
        matched: true,
        matchProfile: toPublicUser(target, meId, req),
        conversation: await serializeConversation(store, conv, meId, req),
      });
    }

    await store.removeLike(userId, meId);
    await store.addPass(meId, userId);
    res.json({ matched: false });
  }),
);

router.post(
  '/:userId/unmatch',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    await store.removeMatch(req.user.id, userId);
    res.json({ ok: true });
  }),
);

module.exports = router;
