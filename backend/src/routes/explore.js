const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const {
  formatTimeAgo,
  resolveMediaUrl,
  toPublicUser,
} = require('../serializers');
const { enqueuePushNotification } = require('../services/jobs');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

async function serializeHangout(store, h, meId, req) {
  const host = await store.getUserById(h.hostId);
  const joinReq = (h.joinRequests || []).find((r) => r.userId === meId);
  const myRequestStatus = joinReq ? joinReq.status : null;

  let joinRequests = [];
  if (h.hostId === meId) {
    joinRequests = await Promise.all(
      (h.joinRequests || []).map(async (r) => {
        const requester = await store.getUserById(r.userId);
        return {
          userId: r.userId,
          status: r.status,
          user: requester ? toPublicUser(requester, meId, req) : null,
        };
      }),
    );
  }

  return {
    id: h.id,
    hostId: h.hostId,
    hostName: host?.firstName || 'User',
    hostAvatarUrl: resolveMediaUrl(req, host?.photos?.[0] || ''),
    distanceKm: h.distanceKm ?? 1.2,
    dateLabel: h.dateLabel,
    timeLabel: h.timeLabel,
    location: h.location,
    category: h.category,
    title: h.title,
    description: h.description,
    coverImageUrl: h.coverImageUrl ? resolveMediaUrl(req, h.coverImageUrl) : undefined,
    interestedCount: (h.interestedUserIds || []).length,
    maxPeople: h.maxPeople,
    isInterested: (h.interestedUserIds || []).includes(meId),
    hasRequestedJoin: Boolean(joinReq),
    joinStatus: myRequestStatus,
    joinRequests,
  };
}

router.get(
  '/stories',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const active = await store.getActiveStories(cutoff);

    const stories = [];
    for (const s of active) {
      if (await store.isBlockedBetween(meId, s.userId)) continue;
      const owner = await store.getUserById(s.userId);
      if (!owner) continue;
      stories.push({
        id: s.id,
        userId: s.userId,
        userName: owner.firstName || 'User',
        avatarUrl: resolveMediaUrl(req, owner.photos?.[0] || ''),
        storyImageUrl: resolveMediaUrl(req, s.imageUrl),
        caption: s.caption || '',
        timeAgoLabel: formatTimeAgo(s.createdAt),
        viewed: (s.viewedBy || []).includes(meId),
      });
    }

    res.json({ stories });
  }),
);

router.post(
  '/stories',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { imageUrl, caption } = req.body || {};
    if (!imageUrl) {
      return res.status(400).json({ error: 'Story image URL is required.' });
    }

    const story = await getStore().createStory({
      id: `s_${crypto.randomUUID().slice(0, 8)}`,
      userId: req.user.id,
      imageUrl,
      caption: String(caption || '').trim(),
      createdAt: Date.now(),
      viewedBy: [],
    });

    res.status(201).json({
      story: {
        id: story.id,
        userId: story.userId,
        userName: req.user.firstName || 'You',
        avatarUrl: resolveMediaUrl(req, req.user.photos?.[0] || ''),
        storyImageUrl: resolveMediaUrl(req, story.imageUrl),
        caption: story.caption,
        timeAgoLabel: 'Just now',
        viewed: false,
      },
    });
  }),
);

router.post(
  '/stories/:id/view',
  requireAuth,
  asyncHandler(async (req, res) => {
    const found = await getStore().markStoryViewed(req.params.id, req.user.id);
    if (!found) {
      return res.status(404).json({ error: 'Story not found.' });
    }
    res.json({ ok: true });
  }),
);

router.get(
  '/hangouts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const category = req.query.category;
    const all = await store.getHangouts();

    const list = [];
    for (const h of all) {
      if (await store.isBlockedBetween(meId, h.hostId)) continue;
      if (category && category !== 'All plans' && h.category !== category) continue;
      list.push(await serializeHangout(store, h, meId, req));
    }

    res.json({ hangouts: list });
  }),
);

router.post(
  '/hangouts',
  requireAuth,
  asyncHandler(async (req, res) => {
    const {
      title,
      description,
      location,
      dateLabel,
      timeLabel,
      category,
      maxPeople,
      coverImageUrl,
    } = req.body || {};

    if (!title || !description || !location) {
      return res
        .status(400)
        .json({ error: 'Title, description, and location are required.' });
    }

    const store = getStore();
    const hangout = await store.createHangout({
      id: `h_${crypto.randomUUID().slice(0, 8)}`,
      hostId: req.user.id,
      distanceKm: 0.4,
      dateLabel: String(dateLabel || 'Today').trim(),
      timeLabel: String(timeLabel || '6:00 PM').trim(),
      location: String(location).trim(),
      category: category || 'Walks & Outdoors',
      title: String(title).trim(),
      description: String(description).trim(),
      coverImageUrl: coverImageUrl || undefined,
      maxPeople: Math.max(2, Math.min(20, Number(maxPeople) || 4)),
      interestedUserIds: [req.user.id],
      joinRequests: [],
      createdAt: Date.now(),
    });

    res.status(201).json({
      hangout: await serializeHangout(store, hangout, req.user.id, req),
    });
  }),
);

router.post(
  '/hangouts/:id/interest',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const h = await store.getHangoutById(req.params.id);
    if (!h || (await store.isBlockedBetween(meId, h.hostId))) {
      return res.status(404).json({ error: 'Hangout not found.' });
    }

    const nextIds = [...(h.interestedUserIds || [])];
    const idx = nextIds.indexOf(meId);
    if (idx >= 0) nextIds.splice(idx, 1);
    else nextIds.push(meId);

    const updated = await store.updateHangout(h.id, { interestedUserIds: nextIds });
    res.json({ hangout: await serializeHangout(store, updated, meId, req) });
  }),
);

router.post(
  '/hangouts/:id/join',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const h = await store.getHangoutById(req.params.id);
    if (!h || (await store.isBlockedBetween(meId, h.hostId))) {
      return res.status(404).json({ error: 'Hangout not found.' });
    }
    if (h.hostId === meId) {
      return res.status(400).json({ error: 'You are hosting this hangout.' });
    }

    const requests = [...(h.joinRequests || [])];
    const approvedCount = requests.filter((r) => r.status === 'approved').length;
    if (approvedCount + 1 >= h.maxPeople) {
      return res.status(400).json({ error: 'This hangout is currently full.' });
    }

    if (!requests.some((r) => r.userId === meId)) {
      requests.push({
        userId: meId,
        status: 'pending',
        createdAt: Date.now(),
      });
    }

    const updated = await store.updateHangout(h.id, { joinRequests: requests });
    await enqueuePushNotification(h.hostId, {
      title: 'New Hangout Request',
      body: `${req.user.firstName || 'Someone'} asked to join "${h.title}".`,
      data: { type: 'hangout_request', hangoutId: h.id },
    });
    res.json({ hangout: await serializeHangout(store, updated, meId, req) });
  }),
);

router.post(
  '/hangouts/:id/requests/:userId/decision',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id, userId } = req.params;
    const { decision } = req.body || {};
    if (decision !== 'approved' && decision !== 'declined') {
      return res.status(400).json({ error: 'Decision must be approved or declined.' });
    }

    const store = getStore();
    const h = await store.getHangoutById(id);
    if (!h || h.hostId !== req.user.id) {
      return res.status(403).json({ error: 'Only the hangout host can manage requests.' });
    }

    const requests = [...(h.joinRequests || [])];
    const targetIdx = requests.findIndex((r) => r.userId === userId);
    if (targetIdx === -1) {
      return res.status(404).json({ error: 'Join request not found.' });
    }

    requests[targetIdx] = { ...requests[targetIdx], status: decision };
    const updated = await store.updateHangout(h.id, { joinRequests: requests });
    res.json({ hangout: await serializeHangout(store, updated, req.user.id, req) });
  }),
);

module.exports = router;
