const { getStore } = require('../db');
const { getWarningsForUser, listReportsWithCases } = require('../stores/adminStore');

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function evaluateCondition(cond, ctx) {
  const { user, matches, likesReceived, convs, hangouts, stories, verifs, tokens, warnings } = ctx;
  const { field, value } = cond || {};
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;

  switch (field) {
    // Membership
    case 'tier':
      return (user.safetySettings?.subscriptionTier || 'free') === value;
    case 'seven_message_limit_reached':
      return convs.some(
        (c) => !c.isMutualMatch && ((c.freeMessagesSentBy && c.freeMessagesSentBy[user.id]) || 0) >= 7,
      );

    // Onboarding & Verification
    case 'onboarding_incomplete':
      return user.onboardingStage !== 'complete';
    case 'onboarding_stage':
      return String(user.onboardingStage) === String(value);
    case 'is_verified':
      return Boolean(user.isVerified) === Boolean(value);
    case 'verification_status':
      return verifs.some((v) => v.status === value);
    case 'incomplete_profile':
      return !user.bio || (user.interests || []).length === 0 || (user.photos || []).length < 3;

    // Engagement
    case 'is_online':
      return Boolean(user.isOnline) === Boolean(value);
    case 'active_within_24h':
      return user.isOnline || now - Number(user.createdAt || 0) < dayMs;
    case 'inactive_days_gte':
      return !user.isOnline && now - Number(user.createdAt || 0) >= Number(value || 7) * dayMs;
    case 'unread_likes':
      return likesReceived.length > 0;
    case 'unread_messages':
      return convs.some((c) => ((c.unreadBy && c.unreadBy[user.id]) || 0) > 0);
    case 'matched_never_messaged':
      return matches.length > 0 && convs.every((c) => (c.messages || []).length === 0);

    // Location
    case 'city':
      return (user.city || '').toLowerCase() === String(value || '').toLowerCase();
    case 'neighborhood':
      return (user.neighborhood || '').toLowerCase().includes(String(value || '').toLowerCase());
    case 'geo_radius': {
      const { lat, lng, radiusKm = 15 } = value || {};
      if (typeof lat !== 'number' || typeof lng !== 'number') return false;
      if (typeof user.latitude !== 'number' || typeof user.longitude !== 'number') return false;
      return haversineKm(lat, lng, user.latitude, user.longitude) <= Number(radiusKm);
    }

    // Demographics & Intent
    case 'gender':
      return (user.gender || '').toLowerCase() === String(value || '').toLowerCase();
    case 'age_min':
      return Number(user.age || 0) >= Number(value || 18);
    case 'age_max':
      return Number(user.age || 0) <= Number(value || 99);
    case 'open_to':
      return (user.openTo || []).includes(value);
    case 'interest':
      return (user.interests || []).some(
        (i) => i.toLowerCase() === String(value || '').toLowerCase(),
      );

    // Feature Usage
    case 'hangout_host':
      return hangouts.some((h) => h.hostId === user.id);
    case 'hangout_attendee':
      return hangouts.some((h) =>
        (h.joinRequests || []).some((r) => r.userId === user.id && r.status === 'approved'),
      );
    case 'never_tried_hangouts':
      return !hangouts.some(
        (h) =>
          h.hostId === user.id ||
          (h.interestedUserIds || []).includes(user.id) ||
          (h.joinRequests || []).some((r) => r.userId === user.id),
      );
    case 'never_used_stories':
      return !stories.some((s) => s.userId === user.id);
    case 'blind_date_opted_in':
      return user.safetySettings?.blindDateOptIn !== false;

    // Account & Trust
    case 'account_status':
      return (user.safetySettings?.accountStatus || 'active') === value;
    case 'has_warnings':
      return warnings.length > 0;
    case 'has_push_token':
      return tokens.length > 0;
    case 'platform':
      return tokens.some((t) => t.platform === value);

    default:
      return true;
  }
}

function evaluateRuleNode(node, ctx) {
  if (!node || typeof node !== 'object') return true;
  if (node.field) return evaluateCondition(node, ctx);
  const op = String(node.operator || 'AND').toUpperCase();
  const children = Array.isArray(node.children) ? node.children : [];
  if (children.length === 0) return true;
  if (op === 'OR') return children.some((c) => evaluateRuleNode(c, ctx));
  if (op === 'NOT') return !children.some((c) => evaluateRuleNode(c, ctx));
  return children.every((c) => evaluateRuleNode(c, ctx));
}

async function evaluateAudience(rules, options = {}) {
  const { respectNotificationPrefs = true, promotional = true } = options;
  const store = getStore();
  const [users, stories, hangouts, verifs, reports] = await Promise.all([
    store.listUsers(),
    store.getActiveStories(0),
    store.getHangouts(),
    store.listVerificationSessions(),
    listReportsWithCases(),
  ]);

  const eligible = [];
  const excludedBreakdown = {
    suspended: 0,
    optedOut: 0,
    notMatched: 0,
  };

  for (const u of users) {
    const status = u.safetySettings?.accountStatus || 'active';
    if (status === 'suspended') {
      excludedBreakdown.suspended += 1;
      continue;
    }
    if (
      promotional &&
      respectNotificationPrefs &&
      u.safetySettings?.notificationPrefs?.productUpdates === false
    ) {
      excludedBreakdown.optedOut += 1;
      continue;
    }

    const [matches, likesReceived, convs, tokens, warnings] = await Promise.all([
      store.getMatchesForUser(u.id),
      store.getLikesTo(u.id),
      store.getConversationsForUser(u.id),
      store.getDeviceTokensForUser(u.id),
      getWarningsForUser(u.id),
    ]);

    const userVerifs = verifs.filter((v) => v.userId === u.id);
    const userReports = reports.filter((r) => r.targetUserId === u.id);

    const matched = evaluateRuleNode(rules, {
      user: u,
      matches,
      likesReceived,
      convs,
      hangouts,
      stories,
      verifs: userVerifs,
      tokens,
      warnings,
      reports: userReports,
    });

    if (matched) {
      eligible.push(u);
    } else {
      excludedBreakdown.notMatched += 1;
    }
  }

  return {
    totalUsers: users.length,
    eligibleUsers: eligible,
    eligibleCount: eligible.length,
    excludedCount: users.length - eligible.length,
    excludedBreakdown,
    sampleRecipients: eligible.slice(0, 8).map((u) => ({
      id: u.id,
      firstName: u.firstName,
      city: u.city,
      isVerified: u.isVerified,
    })),
  };
}

module.exports = {
  evaluateAudience,
};
