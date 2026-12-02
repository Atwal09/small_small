const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { formatTimeAgo, resolveMediaUrl } = require('../serializers');
const { listInAppNotificationsForUser } = require('../stores/adminStore');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const [incomingLikes, myMatches, convs, hangouts, adminNotifs] = await Promise.all([
      store.getLikesTo(meId),
      store.getMatchesForUser(meId),
      store.getConversationsForUser(meId),
      store.getHangouts(),
      listInAppNotificationsForUser(meId).catch(() => []),
    ]);

    const items = [];
    for (const an of adminNotifs) {
      items.push({
        id: an.id,
        type: 'announcement',
        title: an.title,
        body: an.body,
        avatarUrl: an.imageUrl || '',
        timeLabel: formatTimeAgo(an.createdAt),
        createdAt: Number(an.createdAt || 0),
        route: an.deepLink || '/(tabs)/discover',
      });
    }
    const matchedIds = new Set(
      myMatches.flatMap((m) => m.userIds).filter((id) => id !== meId),
    );

    for (const l of incomingLikes) {
      if (matchedIds.has(l.fromUserId)) continue;
      if (await store.isBlockedBetween(meId, l.fromUserId)) continue;
      const sender = await store.getUserById(l.fromUserId);
      if (!sender) continue;
      items.push({
        id: `notif_like_${sender.id}`,
        type: 'like',
        title: `${sender.firstName || 'Someone'} liked your profile`,
        body: 'Tap to view in Connections and match back.',
        avatarUrl: resolveMediaUrl(req, sender.photos?.[0] || ''),
        timeLabel: formatTimeAgo(l.createdAt),
        createdAt: Number(l.createdAt || 0),
        route: '/(tabs)/connections',
      });
    }

    for (const m of myMatches) {
      const otherId = m.userIds.find((id) => id !== meId);
      if (!otherId || (await store.isBlockedBetween(meId, otherId))) continue;
      const other = await store.getUserById(otherId);
      if (!other) continue;
      items.push({
        id: `notif_match_${m.id}`,
        type: 'match',
        title: `Matched with ${other.firstName || 'someone'}`,
        body: 'You both liked each other. Say hello!',
        avatarUrl: resolveMediaUrl(req, other.photos?.[0] || ''),
        timeLabel: formatTimeAgo(m.createdAt),
        createdAt: Number(m.createdAt || 0),
        route: '/(tabs)/connections',
      });
    }

    for (const c of convs) {
      const unread = (c.unreadBy && c.unreadBy[meId]) || 0;
      if (unread <= 0) continue;
      const otherId = c.participantIds.find((id) => id !== meId);
      if (!otherId || (await store.isBlockedBetween(meId, otherId))) continue;
      const other = await store.getUserById(otherId);
      if (!other) continue;
      const lastMsg = c.messages?.[c.messages.length - 1];
      items.push({
        id: `notif_msg_${c.id}`,
        type: 'message',
        title: `${other.firstName || 'Someone'} sent ${unread > 1 ? `${unread} messages` : 'a message'}`,
        body: lastMsg?.text || 'Tap to open chat',
        avatarUrl: resolveMediaUrl(req, other.photos?.[0] || ''),
        timeLabel: lastMsg?.timestampLabel || 'Just now',
        createdAt: Number(lastMsg?.createdAt || c.createdAt || 0),
        route: `/chat/${c.id}`,
      });
    }

    for (const h of hangouts) {
      if (h.hostId === meId) {
        for (const r of h.joinRequests || []) {
          if (r.status !== 'pending') continue;
          const requester = await store.getUserById(r.userId);
          if (!requester) continue;
          items.push({
            id: `notif_hreq_${h.id}_${r.userId}`,
            type: 'hangout_request',
            title: `${requester.firstName || 'Someone'} asked to join "${h.title}"`,
            body: 'Open Explore to view their profile and approve or decline.',
            avatarUrl: resolveMediaUrl(req, requester.photos?.[0] || ''),
            timeLabel: formatTimeAgo(r.createdAt || h.createdAt),
            createdAt: Number(r.createdAt || h.createdAt || 0),
            route: '/(tabs)/explore',
          });
        }
      } else {
        const myReq = (h.joinRequests || []).find((r) => r.userId === meId);
        if (myReq && myReq.status === 'approved') {
          const host = await store.getUserById(h.hostId);
          items.push({
            id: `notif_hacc_${h.id}`,
            type: 'hangout_approved',
            title: `Approved for "${h.title}"`,
            body: `${host?.firstName || 'The host'} accepted your join request. Tap Explore to message them!`,
            avatarUrl: resolveMediaUrl(req, host?.photos?.[0] || ''),
            timeLabel: formatTimeAgo(h.createdAt),
            createdAt: Number(myReq.createdAt || h.createdAt || 0),
            route: '/(tabs)/explore',
          });
        }
      }
    }

    const lastSeenAt =
      typeof store.getUserNotificationLastSeen === 'function'
        ? await store.getUserNotificationLastSeen(meId)
        : 0;

    items.sort((a, b) => b.createdAt - a.createdAt);
    const enriched = items.map((item) => ({
      ...item,
      unread: Number(item.createdAt || 0) > lastSeenAt,
    }));
    const unreadCount = enriched.filter((i) => i.unread).length;
    res.json({ notifications: enriched, unreadCount, lastSeenAt });
  }),
);

router.post(
  '/mark-read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const ts = Date.now();
    const lastSeenAt =
      typeof store.markNotificationsSeen === 'function'
        ? await store.markNotificationsSeen(req.user.id, ts)
        : ts;
    res.json({ ok: true, unreadCount: 0, lastSeenAt });
  }),
);

router.post(
  '/register',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { token, platform = 'android' } = req.body || {};
    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Device push token is required.' });
    }
    await getStore().saveDeviceToken({
      userId: req.user.id,
      token: token.trim(),
      platform,
    });
    res.json({ ok: true });
  }),
);

router.delete(
  '/register',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { token } = req.body || {};
    if (token && typeof token === 'string') {
      const store = getStore();
      const myTokens = await store.getDeviceTokensForUser(req.user.id);
      if (myTokens.some((t) => t.token === token.trim())) {
        await store.removeDeviceToken(token.trim());
      }
    }
    res.json({ ok: true });
  }),
);

module.exports = router;

