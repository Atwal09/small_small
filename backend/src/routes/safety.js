const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { toPublicUser } = require('../serializers');
const { cacheDelPrefix } = require('../services/redis');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.get(
  '/blocked',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const blockedIds = await store.getBlockedIdsBy(req.user.id);
    const blocked = [];
    for (const id of blockedIds) {
      const target = await store.getUserById(id);
      if (target) blocked.push(toPublicUser(target, req.user.id, req));
    }
    res.json({ blocked });
  }),
);

router.post(
  '/block',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { targetUserId } = req.body || {};
    if (!targetUserId || targetUserId === req.user.id) {
      return res.status(400).json({ error: 'Invalid target user.' });
    }
    await getStore().addBlock(req.user.id, targetUserId);
    await Promise.all([
      cacheDelPrefix(`discover:${req.user.id}:`),
      cacheDelPrefix(`discover:${targetUserId}:`),
    ]);
    res.json({ ok: true });
  }),
);

router.post(
  '/unblock',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { targetUserId } = req.body || {};
    await getStore().removeBlock(req.user.id, targetUserId);
    await Promise.all([
      cacheDelPrefix(`discover:${req.user.id}:`),
      cacheDelPrefix(`discover:${targetUserId}:`),
    ]);
    res.json({ ok: true });
  }),
);

router.post(
  '/report',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { targetUserId, reason, details } = req.body || {};
    if (!targetUserId || !reason) {
      return res.status(400).json({ error: 'Target user and reason are required.' });
    }

    const store = getStore();
    await store.addReport({
      id: `rep_${crypto.randomUUID().slice(0, 8)}`,
      reporterId: req.user.id,
      targetUserId,
      reason,
      details: details || '',
      createdAt: Date.now(),
    });
    await store.addBlock(req.user.id, targetUserId);

    res.status(201).json({ ok: true });
  }),
);

module.exports = router;
