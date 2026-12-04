const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { serializeConversation } = require('../serializers');
const { emitToUser } = require('../realtime');
const { enqueuePushNotification } = require('../services/jobs');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();
const FREE_MESSAGES_PER_CONVERSATION_LIMIT = 7;

router.get(
  '/conversations',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const meId = req.user.id;
    const rawList = await store.getConversationsForUser(meId);

    const list = [];
    for (const c of rawList) {
      const otherId = c.participantIds.find((id) => id !== meId);
      if (!otherId || (await store.isBlockedBetween(meId, otherId))) continue;
      const serialized = await serializeConversation(store, c, meId, req);
      if (serialized) list.push(serialized);
    }

    res.json({ conversations: list });
  }),
);

router.post(
  '/conversations/open',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user.isVerified) {
      return res.status(403).json({
        error:
          'Your identity verification is pending admin approval. You can like, skip, and rewind profiles, and messaging unlocks once verified.',
        code: 'VERIFICATION_REQUIRED',
      });
    }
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
      return res.status(404).json({ error: 'User not found.' });
    }

    const isMutualMatch = await store.hasMatch(meId, targetUserId);
    let conv = await store.findConversationBetween(meId, targetUserId);

    if (!conv) {
      if (!isMutualMatch && target.safetySettings?.allowOpenChatNotes === false) {
        return res.status(403).json({
          error: `${target.firstName || 'This user'} is only accepting messages from mutual matches.`,
        });
      }
      if (!isMutualMatch && target.safetySettings?.openChatWho === 'verified' && !req.user.isVerified) {
        return res.status(403).json({
          error: `${target.firstName || 'This user'} only accepts Open Chat notes from verified profiles.`,
        });
      }
      if (!isMutualMatch && target.safetySettings?.openChatWho === 'hangouts') {
        const hangouts = await store.getHangouts();
        const sharesHangout = hangouts.some(
          (h) =>
            (h.hostId === meId ||
              (h.interestedUserIds || []).includes(meId) ||
              (h.joinRequests || []).some((r) => r.userId === meId && r.status === 'approved')) &&
            (h.hostId === targetUserId ||
              (h.interestedUserIds || []).includes(targetUserId) ||
              (h.joinRequests || []).some(
                (r) => r.userId === targetUserId && r.status === 'approved',
              )),
        );
        if (!sharesHangout) {
          return res.status(403).json({
            error: `${target.firstName || 'This user'} only accepts Open Chat notes from people in shared Hangouts.`,
          });
        }
      }

      conv = await store.createConversation({
        id: `conv_${crypto.randomUUID().slice(0, 8)}`,
        participantIds: [meId, targetUserId],
        isMutualMatch,
        initiatedByUserId: meId,
        unreadBy: { [meId]: 0, [targetUserId]: 0 },
        freeMessagesSentBy: { [meId]: 0, [targetUserId]: 0 },
        createdAt: Date.now(),
        messages: [],
      });
    } else if (isMutualMatch && !conv.isMutualMatch) {
      await store.markConversationMutualMatch(conv.id);
      conv = await store.getConversationById(conv.id);
    }

    res.json({
      conversation: await serializeConversation(store, conv, meId, req),
    });
  }),
);

router.post(
  '/conversations/:id/messages',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user.isVerified) {
      return res.status(403).json({
        error:
          'Your identity verification is pending admin approval. You can like, skip, and rewind profiles, and messaging unlocks once verified.',
        code: 'VERIFICATION_REQUIRED',
      });
    }
    const { id } = req.params;
    const text = String(req.body?.text || '').trim();
    const clientMessageId = req.body?.clientMessageId
      ? String(req.body.clientMessageId).slice(0, 64)
      : undefined;
    if (!text) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }
    if (text.length > 2000) {
      return res.status(400).json({ error: 'Message exceeds maximum length of 2000 characters.' });
    }

    const store = getStore();
    const meId = req.user.id;
    const conv = await store.getConversationById(id);
    if (!conv || !conv.participantIds.includes(meId)) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    if (clientMessageId) {
      const existing = (conv.messages || []).find(
        (m) => m.clientMessageId && m.clientMessageId === clientMessageId && m.senderId === meId,
      );
      if (existing) {
        return res.status(200).json({
          message: { ...existing, conversationId: conv.id },
          conversation: await serializeConversation(store, conv, meId, req),
        });
      }
    }

    const otherId = conv.participantIds.find((uid) => uid !== meId);
    if (!otherId || (await store.isBlockedBetween(meId, otherId))) {
      return res.status(403).json({ error: 'Cannot message this user.' });
    }

    const sentByMe = (conv.freeMessagesSentBy && conv.freeMessagesSentBy[meId]) || 0;
    if (!conv.isMutualMatch) {
      if (/https?:\/\/|www\.|data:image\/|\b[a-z0-9-]+\.(com|in|net|org|io|space|co)\b/i.test(text)) {
        return res.status(400).json({
          error: 'Links and photos are not allowed in Open Chat before matching.',
          code: 'OPEN_CHAT_LINKS_FORBIDDEN',
        });
      }
      if (sentByMe >= FREE_MESSAGES_PER_CONVERSATION_LIMIT) {
        return res.status(403).json({
          error: `You have used all ${FREE_MESSAGES_PER_CONVERSATION_LIMIT} free messages in this conversation. Match mutually or upgrade to Affordating+ to continue.`,
          code: 'FREE_MESSAGE_LIMIT_REACHED',
        });
      }
    }

    const now = Date.now();
    const timestampLabel = new Date(now).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });

    const message = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      senderId: meId,
      text,
      timestampLabel,
      createdAt: now,
      ...(clientMessageId ? { clientMessageId } : {}),
    };

    const updatedConv = await store.appendMessage(
      conv.id,
      message,
      meId,
      otherId,
      !conv.isMutualMatch,
    );

    const [senderSerialized, recipientSerialized] = await Promise.all([
      serializeConversation(store, updatedConv, meId, req),
      serializeConversation(store, updatedConv, otherId, req),
    ]);

    emitToUser(otherId, 'message:created', {
      conversation: recipientSerialized,
      message: { ...message, conversationId: conv.id },
    });

    enqueuePushNotification(otherId, {
      title: req.user.firstName || 'New message',
      body: text,
      data: { type: 'message', conversationId: conv.id },
    });

    res.status(201).json({
      message: { ...message, conversationId: conv.id },
      conversation: senderSerialized,
    });
  }),
);

router.post(
  '/conversations/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const conv = await store.getConversationById(req.params.id);
    if (!conv || !conv.participantIds.includes(req.user.id)) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    await store.markConversationRead(conv.id, req.user.id);
    res.json({ ok: true });
  }),
);

module.exports = router;
