function formatTimeAgo(ts) {
  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

function resolveMediaUrl(req, url) {
  if (!url) return url;
  if (url.startsWith('/uploads/')) {
    const publicBase = process.env.PUBLIC_BASE_URL?.replace(/\/+$/, '');
    if (publicBase) {
      return `${publicBase}${url}`;
    }
    if (req) {
      return `${req.protocol}://${req.get('host')}${url}`;
    }
  }
  return url;
}

function toPublicUser(user, viewerId, req) {
  const isSelf = user.id === viewerId;
  const settings = user.safetySettings || {};
  const photos = (user.photos || []).map((p) => resolveMediaUrl(req, p));

  return {
    id: user.id,
    firstName: user.firstName || '',
    lastName: user.lastName || undefined,
    username: user.username || '',
    age: user.age || 25,
    dateOfBirth: isSelf ? user.dateOfBirth || '' : '',
    city: user.city || 'Chandigarh',
    neighborhood: user.neighborhood || undefined,
    gender: user.gender || '',
    subGender: user.subGender || undefined,
    bio: user.bio || '',
    openTo: user.openTo || [],
    interests: user.interests || [],
    profession: user.profession || undefined,
    education: user.education || undefined,
    height: user.height || undefined,
    dietary: user.dietary || undefined,
    lifestyle: user.lifestyle || undefined,
    photos,
    isVerified: Boolean(user.isVerified),
    ...(isSelf
      ? {
          onboardingStage: user.onboardingStage,
          reverificationRequested: Boolean(!user.isVerified && user.onboardingStage === 3),
          rewindCount: Number(user.rewindCount || 0),
          freeRewindsRemaining:
            (user.subscriptionTier || 'free') !== 'free'
              ? 999
              : Math.max(0, 3 - Number(user.rewindCount || 0)),
          subscriptionTier: user.subscriptionTier || 'free',
        }
      : {}),
    distanceKm:
      isSelf || settings.showDistance !== false ? user.distanceKm ?? 1.5 : undefined,
    isOnline:
      isSelf || settings.showOnlineStatus !== false ? Boolean(user.isOnline) : false,
  };
}

async function serializeConversation(store, conv, viewerId, req) {
  const otherId = conv.participantIds.find((id) => id !== viewerId);
  const otherUser = otherId ? await store.getUserById(otherId) : null;
  if (!otherUser) return null;

  const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const messages = (conv.messages || [])
    .filter((m) => Number(m.createdAt || 0) >= threeDaysAgo && (!m.expiresAt || m.expiresAt > Date.now()))
    .map((m) => ({
      id: m.id,
      conversationId: conv.id,
      senderId: m.senderId,
      text: m.text,
      timestampLabel: m.timestampLabel,
      createdAt: m.createdAt,
      expiresAt: m.expiresAt || Number(m.createdAt || Date.now()) + 3 * 24 * 60 * 60 * 1000,
    }));

  const last = messages[messages.length - 1];
  const isRequest = !conv.isMutualMatch && conv.initiatedByUserId !== viewerId;

  let participant = toPublicUser(otherUser, viewerId, req);
  try {
    const blindEntry = await store.getOtp(`blindpair:${viewerId}`);
    if (blindEntry?.contact) {
      const meta = JSON.parse(blindEntry.contact);
      if (meta.conversationId === conv.id && !meta.revealed && !conv.isMutualMatch) {
        participant = {
          ...participant,
          id: 'blind_match',
          firstName: 'Mystery Match',
          lastName: undefined,
          username: 'blind_date',
          photos: [],
          neighborhood: undefined,
        };
      }
    }
  } catch {
    // Ignore malformed blindpair state
  }

  return {
    id: conv.id,
    participant,
    isMutualMatch: Boolean(conv.isMutualMatch),
    isRequest,
    lastMessage:
      last?.text ||
      (conv.isMutualMatch ? 'You matched! Say hello.' : 'Open Chat started'),
    lastMessageTimeLabel: last ? formatTimeAgo(last.createdAt) : 'Now',
    unreadCount: (conv.unreadBy && conv.unreadBy[viewerId]) || 0,
    freeMessagesSentByMe:
      (conv.freeMessagesSentBy && conv.freeMessagesSentBy[viewerId]) || 0,
    messages,
  };
}

module.exports = {
  formatTimeAgo,
  resolveMediaUrl,
  toPublicUser,
  serializeConversation,
};
