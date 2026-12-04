const crypto = require('node:crypto');
const express = require('express');
const { getStore, isUsingPostgres } = require('../db');
const { emitToUser, emitToAdmins, disconnectUserSockets, disconnectAdminSockets } = require('../realtime');
const { sendPushToUser, isFcmConfigured } = require('../services/fcm');
const {
  getRedisClient,
  isRedisEnabled,
  pingRedis,
  cacheDelPrefix,
  cacheGetJson,
  cacheSetJson,
} = require('../services/redis');
const { isS3Enabled } = require('../services/storage');
const { getMailProvider } = require('../services/mailer');
const {
  listFrameMetadata,
  decryptFrameForAdmin,
  retainFrames,
  deleteFramesForVerification,
} = require('../services/evidenceVault');
const {
  computeCaptureQualityWarnings,
  deriveVerificationStatuses,
  buildEvidenceCounts,
  computeHonestRiskClassification,
} = require('../services/verificationAudit');
const { authenticateAdmin, requireRole } = require('../middleware/adminAuth');
const {
  addUserWarning,
  appendAdminAuditLog,
  createAdminUser,
  createInAppNotification,
  getAdminById,
  getAppConfig,
  getWarningsForUser,
  hashPassword,
  listAdminAuditLogs,
  listAdminUsers,
  listAppConfigHistory,
  listCampaigns,
  listReportsWithCases,
  updateAdminUser,
  updateAppConfig,
  upsertReportCase,
} = require('../stores/adminStore');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

router.use(authenticateAdmin);

function safeUserForAdmin(u, extra = {}) {
  if (!u) return null;
  return {
    id: u.id,
    firstName: u.firstName,
    lastName: u.lastName || '',
    username: u.username,
    email: u.email || '',
    phone: u.phone || '',
    age: u.age,
    dateOfBirth: u.dateOfBirth || '',
    city: u.city,
    neighborhood: u.neighborhood || '',
    gender: u.gender,
    bio: u.bio,
    interests: u.interests || [],
    profession: u.profession || '',
    education: u.education || '',
    openTo: u.openTo || [],
    photos: u.photos || [],
    onboardingStage: u.onboardingStage,
    isVerified: Boolean(u.isVerified),
    isOnline: Boolean(u.isOnline),
    accountStatus: u.safetySettings?.accountStatus || 'active',
    subscriptionTier: u.safetySettings?.subscriptionTier || 'free',
    safetySettings: {
      showDistance: u.safetySettings?.showDistance ?? true,
      showOnlineStatus: u.safetySettings?.showOnlineStatus ?? true,
      readReceipts: u.safetySettings?.readReceipts ?? true,
      allowOpenChatNotes: u.safetySettings?.allowOpenChatNotes ?? true,
      genderPreference: u.safetySettings?.genderPreference || 'Everyone',
      paused: Boolean(u.safetySettings?.paused),
      blindDateOptIn: u.safetySettings?.blindDateOptIn !== false,
    },
    createdAt: u.createdAt,
    ...extra,
  };
}

async function listAllRawConversations(store) {
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query('SELECT * FROM conversations');
    const out = [];
    for (const r of rows) {
      const msgs = await store.getPool().query(
        'SELECT id, sender_id, text, timestamp_label, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC',
        [r.id],
      );
      out.push({
        id: r.id,
        participantIds: [r.user_a_id, r.user_b_id],
        isMutualMatch: Boolean(r.is_mutual_match),
        unreadBy: r.unread_by || {},
        freeMessagesSentBy: r.free_messages_sent_by || {},
        createdAt: Number(r.created_at),
        messages: msgs.rows.map((m) => ({
          id: m.id,
          senderId: m.sender_id,
          text: m.text,
          timestampLabel: m.timestamp_label,
          createdAt: Number(m.created_at),
        })),
      });
    }
    return out;
  }
  const db = store._load();
  return db.conversations || [];
}

async function listAllRawMatches(store) {
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query('SELECT * FROM matches ORDER BY created_at DESC');
    return rows.map((r) => ({
      id: r.id,
      userIds: [r.user_a_id, r.user_b_id],
      createdAt: Number(r.created_at),
    }));
  }
  const db = store._load();
  return db.matches || [];
}

async function listAllBlindPairs(store) {
  let entries = [];
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      "SELECT contact_key, contact, expires_at FROM otps WHERE contact_key LIKE 'blindpair:%'",
    );
    entries = rows.map((r) => ({
      key: r.contact_key,
      meta: JSON.parse(r.contact),
      expiresAt: Number(r.expires_at),
    }));
  } else {
    const db = store._load();
    entries = Object.entries(db.otps || {})
      .filter(([k]) => k.startsWith('blindpair:'))
      .map(([key, val]) => ({
        key,
        meta: JSON.parse(val.contact),
        expiresAt: Number(val.expiresAt),
      }));
  }
  const seen = new Set();
  const pairs = [];
  for (const e of entries) {
    const userId = e.key.replace('blindpair:', '');
    const partnerId = e.meta?.partnerId;
    if (!partnerId) continue;
    const pairKey = [userId, partnerId].sort().join(':');
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);
    const [uA, uB, rA, rB] = await Promise.all([
      store.getUserById(userId),
      store.getUserById(partnerId),
      store.getOtp(`blindreveal:${userId}:${partnerId}`),
      store.getOtp(`blindreveal:${partnerId}:${userId}`),
    ]);
    pairs.push({
      pairId: pairKey,
      conversationId: e.meta.conversationId,
      userA: uA ? { id: uA.id, firstName: uA.firstName } : { id: userId, firstName: userId },
      userB: uB ? { id: uB.id, firstName: uB.firstName } : { id: partnerId, firstName: partnerId },
      mutualReveal: Boolean(rA && rB),
      expiresAt: e.expiresAt,
      status: e.expiresAt > Date.now() ? 'active' : 'expired',
    });
  }
  return pairs;
}

// 0. PENDING ADMIN BADGE COUNTS (Lightweight, cached 5s)
router.get(
  '/badges',
  requireRole(['moderator', 'verification_reviewer', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const cached = await cacheGetJson('admin:badges');
    if (cached) return res.json(cached);

    const store = getStore();
    const [verifs, reports] = await Promise.all([
      store.listVerificationSessions(1000),
      listReportsWithCases(),
    ]);

    const pendingVerifications = verifs.filter((v) => v.status === 'MANUAL_REVIEW').length;
    const openReports = reports.filter((r) =>
      ['open', 'in_review', 'escalated'].includes(r.status),
    ).length;
    const flaggedItems = verifs.filter((v) => {
      const level = v.padResult?.riskLevel;
      return level === 'HIGH_RISK' || (v.riskIndicators || []).some((ri) => ri !== 'PAD_WEIGHTS_NOT_DEPLOYED_ON_DEVICE');
    }).length;

    const payload = {
      pendingVerifications,
      openReports,
      flaggedItems,
      totalPending: pendingVerifications + openReports,
    };
    await cacheSetJson('admin:badges', payload, 5);
    res.json(payload);
  }),
);

// 1. DASHBOARD KPIs
router.get(
  '/dashboard',
  requireRole(['moderator', 'verification_reviewer', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const range = String(req.query.range || '7d');
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const cutoff =
      range === 'today' ? now - dayMs : range === '30d' ? now - 30 * dayMs : now - 7 * dayMs;

    const store = getStore();
    const [users, matches, convs, stories, hangouts, verifs, reports, blindPairs] =
      await Promise.all([
        store.listUsers(),
        listAllRawMatches(store),
        listAllRawConversations(store),
        store.getActiveStories(0),
        store.getHangouts(),
        store.listVerificationSessions(5000),
        listReportsWithCases(),
        listAllBlindPairs(store),
      ]);

    const verifiedCount = users.filter((u) => u.isVerified).length;
    const onlineCount = users.filter((u) => u.isOnline).length;
    const suspendedCount = users.filter(
      (u) => u.safetySettings?.accountStatus === 'suspended',
    ).length;
    const deactivatedCount = users.filter(
      (u) => u.safetySettings?.accountStatus === 'deactivated',
    ).length;

    const totalMessages = convs.reduce((acc, c) => acc + (c.messages?.length || 0), 0);
    const openChatConvs = convs.filter((c) => !c.isMutualMatch).length;
    const mutualConvs = convs.filter((c) => c.isMutualMatch).length;

    const pendingVerifs = verifs.filter((v) => v.status === 'MANUAL_REVIEW').length;
    const highRiskVerifs = verifs.filter(
      (v) =>
        v.padResult?.riskLevel === 'HIGH_RISK' ||
        (v.riskIndicators || []).some((ri) => ri !== 'PAD_WEIGHTS_NOT_DEPLOYED_ON_DEVICE'),
    ).length;
    const openReports = reports.filter((r) =>
      ['open', 'in_review', 'escalated'].includes(r.status),
    ).length;

    const activeStoriesCount = stories.filter((s) => {
      const exp = s.expiresAt || Number(s.createdAt) + 24 * 3600 * 1000;
      return now < exp;
    }).length;
    const activeHangoutsCount = hangouts.filter((h) => !h.expiresAt || now < h.expiresAt).length;

    const stageCounts = {
      stage1: users.filter((u) => Number(u.onboardingStage) === 1).length,
      stage2: users.filter((u) => Number(u.onboardingStage) === 2).length,
      stage3: users.filter((u) => Number(u.onboardingStage) === 3).length,
      complete: users.filter((u) => u.onboardingStage === 'complete').length,
    };

    const days = range === 'today' ? 1 : range === '30d' ? 30 : 7;
    const registrationSeries = [];
    for (let i = days - 1; i >= 0; i--) {
      const start = now - (i + 1) * dayMs;
      const end = now - i * dayMs;
      const label = new Date(end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const count = users.filter((u) => u.createdAt >= start && u.createdAt < end).length;
      registrationSeries.push({ label, registrations: count });
    }

    res.json({
      range,
      userMetrics: {
        totalUsers: users.length,
        onlineUsers: onlineCount,
        newToday: users.filter((u) => u.createdAt >= now - dayMs).length,
        new7d: users.filter((u) => u.createdAt >= now - 7 * dayMs).length,
        new30d: users.filter((u) => u.createdAt >= now - 30 * dayMs).length,
        newInRange: users.filter((u) => u.createdAt >= cutoff).length,
        verifiedUsers: verifiedCount,
        unverifiedUsers: users.length - verifiedCount,
        activeAccounts: users.length - suspendedCount - deactivatedCount,
        deactivatedAccounts: deactivatedCount,
        suspendedAccounts: suspendedCount,
        onboardingFunnel: stageCounts,
      },
      engagementMetrics: {
        totalMatches: matches.length,
        activeConversations: convs.length,
        openChatConversations: openChatConvs,
        mutualMatchConversations: mutualConvs,
        messagesSent: totalMessages,
        activeStories: activeStoriesCount,
        activeHangouts: activeHangoutsCount,
        activeBlindDatePairings: blindPairs.filter((p) => p.status === 'active').length,
      },
      safetyMetrics: {
        pendingManualVerifications: pendingVerifs,
        highRiskVerifications: highRiskVerifs,
        openReports,
        suspendedAccounts: suspendedCount,
      },
      registrationSeries,
    });
  }),
);

// 2. USER MANAGEMENT
router.get(
  '/users',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const {
      search = '',
      gender = '',
      verified = '',
      status = '',
      city = '',
      tier = '',
      page = '1',
      limit = '20',
    } = req.query;

    const users = await getStore().listUsers();
    const filtered = users.filter((u) => {
      if (search) {
        const hay = `${u.id} ${u.firstName} ${u.lastName || ''} ${u.username} ${u.email} ${u.phone} ${u.city}`.toLowerCase();
        if (!hay.includes(String(search).toLowerCase())) return false;
      }
      if (gender && u.gender.toLowerCase() !== String(gender).toLowerCase()) return false;
      if (verified === 'true' && !u.isVerified) return false;
      if (verified === 'false' && u.isVerified) return false;
      const acctStatus = u.safetySettings?.accountStatus || 'active';
      if (status && acctStatus !== status) return false;
      if (city && !(u.city || '').toLowerCase().includes(String(city).toLowerCase())) return false;
      const uTier = u.safetySettings?.subscriptionTier || 'free';
      if (tier && uTier !== tier) return false;
      return true;
    });

    const p = Math.max(1, Number(page) || 1);
    const l = Math.min(100, Math.max(1, Number(limit) || 20));
    const total = filtered.length;
    const sliced = filtered.slice((p - 1) * l, p * l).map((u) => safeUserForAdmin(u));

    res.json({ users: sliced, total, page: p, limit: l });
  }),
);

router.get(
  '/users/:id',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const user = await store.getUserById(req.params.id);
    if (!user) {
      const [reports, auditLogs] = await Promise.all([
        listReportsWithCases(),
        listAdminAuditLogs({ search: req.params.id, limit: 25 }),
      ]);
      return res.json({
        deleted: true,
        user: null,
        moderation: {
          warnings: [],
          reportsAgainst: reports.filter((r) => r.targetUserId === req.params.id),
          verifications: [],
          adminAuditLogs: auditLogs,
        },
      });
    }
    const [warnings, reports, verifs, auditLogs] = await Promise.all([
      getWarningsForUser(user.id),
      listReportsWithCases(),
      store.listVerificationSessions(500),
      listAdminAuditLogs({ search: user.id, limit: 25 }),
    ]);
    res.json({
      deleted: false,
      user: safeUserForAdmin(user),
      moderation: {
        warnings,
        reportsAgainst: reports.filter((r) => r.targetUserId === user.id),
        verifications: verifs.filter((v) => v.userId === user.id),
        adminAuditLogs: auditLogs,
      },
    });
  }),
);

router.post(
  '/users/:id/action',
  requireRole(['moderator', 'support_admin', 'verification_reviewer']),
  asyncHandler(async (req, res) => {
    const { action, reason = '', notifyUser = false } = req.body || {};
    const store = getStore();
    const user = await store.getUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const role = req.adminActor.role;
    if (
      (action === 'grant_badge' || action === 'revoke_badge') &&
      role !== 'super_admin' &&
      role !== 'moderator' &&
      role !== 'verification_reviewer'
    ) {
      return res.status(403).json({
        error: 'Only verification reviewers, moderators, or super admins may grant or revoke verification badges.',
      });
    }
    if ((action === 'suspend' || action === 'unsuspend' || action === 'force_reverification') && role === 'verification_reviewer') {
      return res.status(403).json({
        error: 'Verification reviewers cannot suspend or unsuspend accounts.',
      });
    }

    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      return res.status(400).json({ error: 'Audit reason is required for all admin actions.' });
    }

    const prevStatus = user.safetySettings?.accountStatus || 'active';
    let updated = user;

    if (action === 'suspend') {
      updated = await store.updateUser(user.id, {
        isOnline: false,
        tokenVersion: Number(user.tokenVersion || 0) + 1,
        safetySettings: { ...user.safetySettings, accountStatus: 'suspended' },
      });
      disconnectUserSockets(user.id);
      if (notifyUser) {
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: user.id,
          title: 'Account Suspended',
          body: cleanReason,
          deepLink: '/settings',
          category: 'security',
          createdAt: Date.now(),
        });
      }
    } else if (action === 'unsuspend') {
      updated = await store.updateUser(user.id, {
        safetySettings: { ...user.safetySettings, accountStatus: 'active' },
      });
      if (notifyUser) {
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: user.id,
          title: 'Account Reinstated',
          body: cleanReason,
          deepLink: '/(tabs)/discover',
          category: 'security',
          createdAt: Date.now(),
        });
      }
    } else if (action === 'force_reverification') {
      updated = await store.updateUser(user.id, {
        isVerified: false,
        onboardingStage: 3,
      });
      if (notifyUser !== false) {
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: user.id,
          title: 'Re-verification Required',
          body: cleanReason,
          deepLink: '/onboarding/step3',
          category: 'security',
          createdAt: Date.now(),
        });
        emitToUser(user.id, 'verification:updated', { status: 'RETRY_REQUIRED' });
      }
    } else if (action === 'grant_badge') {
      if (Number(user.age || 0) < 18) {
        return res.status(400).json({ error: 'Cannot verify user under declared age 18.' });
      }
      updated = await store.updateUser(user.id, { isVerified: true });
      if (notifyUser) {
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: user.id,
          title: 'Identity Verified!',
          body: 'Your Affordating verification badge is now active.',
          deepLink: '/(tabs)/profile',
          category: 'security',
          createdAt: Date.now(),
        });
      }
    } else if (action === 'revoke_badge') {
      updated = await store.updateUser(user.id, { isVerified: false });
      if (notifyUser) {
        await createInAppNotification({
          id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
          userId: user.id,
          title: 'Verification Badge Updated',
          body: cleanReason,
          deepLink: '/onboarding/step3',
          category: 'security',
          createdAt: Date.now(),
        });
      }
    } else {
      return res.status(400).json({ error: 'Invalid user action.' });
    }

    await cacheDelPrefix('discover:');
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: `USER_${String(action).toUpperCase()}`,
      targetResource: `user:${user.id}`,
      previousValue: { accountStatus: prevStatus, isVerified: user.isVerified },
      newValue: {
        userId: user.id,
        userEmail: user.email || user.phone || user.username,
        actorEmail: req.adminActor.email,
        action: `USER_${String(action).toUpperCase()}`,
        comment: cleanReason,
        notifiedUser: Boolean(notifyUser),
        accountStatus: updated.safetySettings?.accountStatus,
        isVerified: updated.isVerified,
        onboardingStage: updated.onboardingStage,
      },
      reason: cleanReason,
      ipAddress: req.ip || '',
    });

    emitToAdmins('admin:users:updated', { userId: user.id, action });
    res.json({
      user: safeUserForAdmin(updated),
      actionSummary: {
        userId: user.id,
        email: user.email || user.phone || user.username,
        action,
        comment: cleanReason,
        actorEmail: req.adminActor.email,
        timestamp: Date.now(),
      },
    });
  }),
);

router.delete(
  '/users/:id',
  requireRole(['super_admin']),
  asyncHandler(async (req, res) => {
    const reason = String(req.body?.reason || req.query.reason || '').trim();
    if (!reason) return res.status(400).json({ error: 'Deletion audit reason is required.' });
    const store = getStore();
    const user = await store.getUserById(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    await store.deleteUserCascade(user.id);
    disconnectUserSockets(user.id);
    await cacheDelPrefix('discover:');
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'USER_DELETED',
      targetResource: `user:${user.id}`,
      previousValue: { email: user.email, username: user.username },
      newValue: { userId: user.id, email: user.email, action: 'USER_DELETED', comment: reason },
      reason,
      ipAddress: req.ip || '',
    });
    emitToAdmins('admin:users:updated', { userId: user.id, action: 'deleted' });
    res.json({ ok: true });
  }),
);

// 3. FACE VERIFICATION & PAD QUEUE
router.get(
  '/verifications',
  requireRole(['verification_reviewer', 'moderator', 'analyst']),
  asyncHandler(async (req, res) => {
    const statusFilter = String(req.query.status || '');
    const store = getStore();
    const [sessions, logs] = await Promise.all([
      store.listVerificationSessions(1000),
      store.listVerificationAuditLogs(),
    ]);

    const filtered = sessions.filter((s) => {
      const cls = computeHonestRiskClassification(s);
      if (!statusFilter || statusFilter === 'ALL') return true;
      if (statusFilter === 'HIGH_RISK') return cls.riskLevel === 'HIGH_RISK';
      return s.status === statusFilter;
    });

    const records = await Promise.all(
      filtered.map(async (s) => {
        const [user, framesMeta] = await Promise.all([
          store.getUserById(s.userId),
          listFrameMetadata(s.id),
        ]);
        const cls = computeHonestRiskClassification(s);
        const statuses = deriveVerificationStatuses(s, user);
        const evidenceInfo = buildEvidenceCounts(s, framesMeta);
        const qualityInfo = computeCaptureQualityWarnings({
          telemetrySummary: s.telemetrySummary || {},
          interruptionEvents: s.telemetrySummary?.interruptionEvents || [],
          suspiciousIndicators: s.suspiciousIndicators || [],
          trackingConsistency: s.telemetrySummary?.trackingConsistency ?? 1,
        });

        return {
          verificationId: s.id,
          userId: s.userId,
          userEmail: user?.email || user?.phone || '',
          userName: user?.firstName || '',
          userLabel: user ? `${user.firstName || 'User'} (${user.email || user.username})` : s.userId,
          declaredAge: user?.age ?? null,
          declaredGender: user?.gender ?? null,
          status: s.status,
          accountVerificationStatus: statuses.accountVerificationStatus,
          activeLivenessStatus: statuses.activeLivenessStatus,
          passivePadStatus: statuses.passivePadStatus,
          adminDecisionStatus: statuses.adminDecisionStatus,
          decisionSource: statuses.decisionSource,
          activeChallengeResults: s.activeChallengeResults,
          padResult: s.padResult,
          padStatus: cls.padStatus,
          riskLevel: cls.riskLevel,
          riskReasons: cls.riskReasons,
          confidenceScore: cls.padExecuted ? s.confidenceScore : null,
          activeTrackingScore: cls.activeTrackingScore,
          confidenceBreakdown: cls.confidenceBreakdown,
          riskIndicators: s.riskIndicators,
          suspiciousIndicators: s.suspiciousIndicators,
          captureQualityWarnings:
            Array.isArray(s.captureQualityWarnings) && s.captureQualityWarnings.length > 0
              ? s.captureQualityWarnings
              : qualityInfo.warnings,
          evidenceFrameCount: evidenceInfo.capturedEvidenceCount,
          capturedEvidenceCount: evidenceInfo.capturedEvidenceCount,
          retainedEvidenceCount: evidenceInfo.retainedEvidenceCount,
          deletedEvidenceCount: evidenceInfo.deletedEvidenceCount,
          evidenceLifecycleState: evidenceInfo.evidenceLifecycleState,
          failedReason: s.failedReason,
          decisionComment: s.decisionComment || null,
          decidedBy: s.decidedBy || null,
          decidedAt: s.decidedAt || null,
          retryCount: s.retryCount,
          timestamp: s.updatedAt || s.createdAt,
          manualReviewStatus: s.manualReviewStatus,
          auditTrail: logs.filter((l) => l.verificationId === s.id).slice(0, 10),
        };
      }),
    );

    res.json({ records });
  }),
);

router.get(
  '/verifications/:id',
  requireRole(['verification_reviewer', 'moderator', 'analyst']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record) return res.status(404).json({ error: 'Verification record not found.' });

    const [user, logs, allSessions, framesMeta] = await Promise.all([
      store.getUserById(record.userId),
      store.listVerificationAuditLogs(record.id),
      store.listVerificationSessions(1000),
      listFrameMetadata(record.id),
    ]);

    const cls = computeHonestRiskClassification(record);
    const statuses = deriveVerificationStatuses(record, user);
    const evidenceInfo = buildEvidenceCounts(record, framesMeta);
    const qualityInfo = computeCaptureQualityWarnings({
      telemetrySummary: record.telemetrySummary || {},
      interruptionEvents: record.telemetrySummary?.interruptionEvents || [],
      suspiciousIndicators: record.suspiciousIndicators || [],
      trackingConsistency: record.telemetrySummary?.trackingConsistency ?? 1,
    });
    const retryHistory = allSessions
      .filter((s) => s.userId === record.userId)
      .map((s) => ({
        verificationId: s.id,
        status: s.status,
        ...deriveVerificationStatuses(s, user),
        retryCount: s.retryCount,
        confidenceScore: computeHonestRiskClassification(s).padExecuted ? s.confidenceScore : null,
        activeTrackingScore: computeHonestRiskClassification(s).activeTrackingScore,
        riskLevel: computeHonestRiskClassification(s).riskLevel,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));

    await store.appendVerificationAuditLog({
      id: `audit_${crypto.randomUUID().slice(0, 10)}`,
      verificationId: record.id,
      userId: record.userId,
      actorId: req.adminActor.id,
      actorRole: req.adminActor.role,
      action: 'ADMIN_VERIFICATION_VIEWED',
      reason: `Viewed by ${req.adminActor.email}`,
      metadata: { actorEmail: req.adminActor.email, ip: req.ip },
      createdAt: Date.now(),
    });

    const canViewImages =
      req.adminActor.role === 'super_admin' ||
      req.adminActor.role === 'verification_reviewer' ||
      req.adminActor.role === 'moderator';

    res.json({
      record: {
        verificationId: record.id,
        userId: record.userId,
        status: record.status,
        accountVerificationStatus: statuses.accountVerificationStatus,
        activeLivenessStatus: statuses.activeLivenessStatus,
        passivePadStatus: statuses.passivePadStatus,
        adminDecisionStatus: statuses.adminDecisionStatus,
        decisionSource: statuses.decisionSource,
        manualReviewStatus: record.manualReviewStatus,
        confidenceScore: cls.padExecuted ? record.confidenceScore : null,
        activeTrackingScore: cls.activeTrackingScore,
        confidenceBreakdown: cls.confidenceBreakdown,
        failedReason: record.failedReason,
        decisionComment: record.decisionComment || null,
        decidedBy: record.decidedBy || null,
        decidedAt: record.decidedAt || null,
        retentionReason: record.retentionReason || null,
        retentionUntil: record.retentionUntil || null,
        retentionBy: record.retentionBy || null,
        retentionAt: record.retentionAt || null,
        retryCount: record.retryCount,
        expiresAt: record.expiresAt,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        activeChallengeResults: record.activeChallengeResults || [],
        challenges: record.challenges || [],
        padResult: record.padResult || null,
        riskIndicators: record.riskIndicators || [],
        suspiciousIndicators: record.suspiciousIndicators || [],
        captureQualityWarnings:
          Array.isArray(record.captureQualityWarnings) && record.captureQualityWarnings.length > 0
            ? record.captureQualityWarnings
            : qualityInfo.warnings,
        telemetrySummary: record.telemetrySummary || null,
      },
      statusBreakdown: statuses,
      evidenceCounts: {
        capturedCount: evidenceInfo.capturedEvidenceCount,
        retainedCount: evidenceInfo.retainedEvidenceCount,
        deletedCount: evidenceInfo.deletedEvidenceCount,
        lifecycleState: evidenceInfo.evidenceLifecycleState,
      },
      riskClassification: cls,
      user: user
        ? {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName || '',
            username: user.username,
            email: user.email || '',
            phone: user.phone || '',
            age: user.age,
            dateOfBirth: user.dateOfBirth || '',
            gender: user.gender,
            city: user.city,
            isVerified: Boolean(user.isVerified),
            accountStatus: user.safetySettings?.accountStatus || 'active',
            createdAt: user.createdAt,
          }
        : null,
      evidenceFrames: canViewImages
        ? evidenceInfo.evidenceFrames
        : evidenceInfo.evidenceFrames.map((f) => ({
            id: f.id,
            challengeStage: f.challengeStage,
            capturedAt: f.capturedAt,
            retained: f.retained,
            deletedAt: f.deletedAt,
            deletedReason: f.deletedReason || null,
            available: false,
          })),
      canViewImages,
      retryHistory,
      auditTrail: logs,
    });
  }),
);

router.get(
  '/verifications/:id/frames/:frameId',
  requireRole(['verification_reviewer', 'moderator']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record) return res.status(404).json({ error: 'Verification record not found.' });

    const frame = await decryptFrameForAdmin(record.id, req.params.frameId);
    if (!frame) {
      return res.status(404).json({ error: 'Evidence frame expired, deleted, or not found.' });
    }

    await store.appendVerificationAuditLog({
      id: `audit_${crypto.randomUUID().slice(0, 10)}`,
      verificationId: record.id,
      userId: record.userId,
      actorId: req.adminActor.id,
      actorRole: req.adminActor.role,
      action: 'EVIDENCE_FRAME_VIEWED',
      reason: `Viewed evidence frame ${frame.id} (${frame.challengeStage})`,
      metadata: {
        frameId: frame.id,
        challengeStage: frame.challengeStage,
        actorEmail: req.adminActor.email,
        ip: req.ip,
      },
      createdAt: Date.now(),
    });

    res.setHeader('Content-Type', frame.mimeType || 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(frame.buffer);
  }),
);

router.post(
  '/verifications/:id/decision',
  requireRole(['verification_reviewer', 'moderator']),
  asyncHandler(async (req, res) => {
    const {
      decision,
      reason = '',
      retentionAction = 'delete',
      retentionReason = '',
      retentionDays = 14,
      notifyUser = true,
    } = req.body || {};

    if (!['approve', 'reject', 'request_reverification'].includes(decision)) {
      return res.status(400).json({ error: 'Invalid verification decision.' });
    }
    const cleanComment = String(reason || '').trim();
    if (!cleanComment) {
      return res.status(400).json({ error: 'Audit reason/comment is required for all verification decisions.' });
    }

    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record) return res.status(404).json({ error: 'Verification record not found.' });
    const user = await store.getUserById(record.userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (decision === 'approve' && Number(user.age || 0) < 18) {
      return res.status(400).json({ error: 'Age eligibility (<18) cannot be overridden.' });
    }

    if (decision === 'reject' && !['delete', 'retain'].includes(retentionAction)) {
      return res.status(400).json({
        error: 'Rejection requires choosing either permanent deletion or safety-investigation retention.',
      });
    }
    if (decision === 'reject' && retentionAction === 'retain' && !String(retentionReason || '').trim()) {
      return res.status(400).json({
        error: 'Documented investigation reason is required to retain verification images.',
      });
    }

    const now = Date.now();
    const prevStatus = record.status;
    let nextStatus = record.status;
    let nextReviewStatus = record.manualReviewStatus;
    let nextUserVerified = user.isVerified;
    let nextOnboardingStage = user.onboardingStage;

    if (decision === 'approve') {
      nextStatus = 'VERIFIED';
      nextReviewStatus = 'approved';
      nextUserVerified = true;
      nextOnboardingStage = 'complete';
    } else if (decision === 'reject') {
      nextStatus = 'FAILED';
      nextReviewStatus = 'rejected';
      nextUserVerified = false;
      nextOnboardingStage = 3;
    } else {
      nextStatus = 'RETRY_REQUIRED';
      nextReviewStatus = 'reverification_requested';
      nextUserVerified = false;
      nextOnboardingStage = 3;
    }

    let evidenceLifecycle = { action: 'none' };
    let retentionUntilTs = record.retentionUntil || null;
    let cleanRetentionReason = record.retentionReason || null;

    if (decision === 'approve') {
      const purged = await deleteFramesForVerification(record.id, {
        deletedReason: 'approved_auto_purge',
      });
      evidenceLifecycle = { action: 'deleted_on_approval', deletedCount: purged.deletedCount };
      retentionUntilTs = null;
      cleanRetentionReason = null;
      await store.appendVerificationAuditLog({
        id: `audit_${crypto.randomUUID().slice(0, 10)}`,
        verificationId: record.id,
        userId: user.id,
        actorId: req.adminActor.id,
        actorRole: req.adminActor.role,
        action: 'EVIDENCE_DELETED_ON_APPROVAL',
        reason: `All temporary evidence frames (${purged.deletedCount}) purged upon approval.`,
        metadata: { actorEmail: req.adminActor.email, deletedCount: purged.deletedCount },
        createdAt: now,
      });
    } else if (decision === 'reject') {
      if (retentionAction === 'retain') {
        const clampedDays = Math.max(1, Math.min(90, Number(retentionDays) || 14));
        retentionUntilTs = now + clampedDays * 24 * 60 * 60 * 1000;
        cleanRetentionReason = String(retentionReason).trim();
        await retainFrames(record.id, {
          reason: cleanRetentionReason,
          adminId: req.adminActor.id,
          retentionUntil: retentionUntilTs,
        });
        evidenceLifecycle = {
          action: 'retained_for_investigation',
          retentionReason: cleanRetentionReason,
          retentionUntil: retentionUntilTs,
          retentionDays: clampedDays,
        };
        await store.appendVerificationAuditLog({
          id: `audit_${crypto.randomUUID().slice(0, 10)}`,
          verificationId: record.id,
          userId: user.id,
          actorId: req.adminActor.id,
          actorRole: req.adminActor.role,
          action: 'EVIDENCE_RETAINED_FOR_INVESTIGATION',
          reason: cleanRetentionReason,
          metadata: {
            actorEmail: req.adminActor.email,
            retentionDays: clampedDays,
            retentionUntil: retentionUntilTs,
          },
          createdAt: now,
        });
      } else {
        const purged = await deleteFramesForVerification(record.id, {
          deletedReason: 'rejected_permanent_delete',
        });
        retentionUntilTs = null;
        cleanRetentionReason = null;
        evidenceLifecycle = { action: 'deleted_on_rejection', deletedCount: purged.deletedCount };
        await store.appendVerificationAuditLog({
          id: `audit_${crypto.randomUUID().slice(0, 10)}`,
          verificationId: record.id,
          userId: user.id,
          actorId: req.adminActor.id,
          actorRole: req.adminActor.role,
          action: 'EVIDENCE_DELETED_ON_REJECTION',
          reason: `Evidence frames (${purged.deletedCount}) permanently deleted on rejection.`,
          metadata: { actorEmail: req.adminActor.email, deletedCount: purged.deletedCount },
          createdAt: now,
        });
      }
    }

    const latestRecord = (await store.getVerificationSession(record.id)) || record;
    const preDecisionStatuses = deriveVerificationStatuses(latestRecord, user);
    const nextAdminDecisionStatus =
      decision === 'approve'
        ? 'MANUALLY_APPROVED'
        : decision === 'reject'
          ? 'MANUALLY_REJECTED'
          : 'REVERIFICATION_REQUESTED';
    const nextAccountVerificationStatus =
      decision === 'approve'
        ? 'VERIFIED'
        : decision === 'reject'
          ? 'REJECTED'
          : 'REVERIFICATION_REQUIRED';

    const updated = await store.saveVerificationSession({
      ...latestRecord,
      status: nextStatus,
      accountVerificationStatus: nextAccountVerificationStatus,
      activeLivenessStatus: preDecisionStatuses.activeLivenessStatus,
      passivePadStatus: preDecisionStatuses.passivePadStatus, // Strictly preserved: NEVER coerced to PASSED on human approval
      adminDecisionStatus: nextAdminDecisionStatus,
      decisionSource: 'HUMAN_ADMIN',
      manualReviewStatus: nextReviewStatus,
      decisionComment: cleanComment,
      decidedBy: req.adminActor.email,
      decidedAt: now,
      retentionReason: cleanRetentionReason,
      retentionUntil: retentionUntilTs,
      retentionBy: decision === 'reject' && retentionAction === 'retain' ? req.adminActor.email : null,
      retentionAt: decision === 'reject' && retentionAction === 'retain' ? now : null,
      updatedAt: now,
    });

    await store.updateUser(user.id, {
      isVerified: nextUserVerified,
      onboardingStage: nextOnboardingStage,
    });

    const auditEntry = {
      id: `audit_${crypto.randomUUID().slice(0, 10)}`,
      verificationId: record.id,
      userId: user.id,
      actorId: req.adminActor.id,
      actorRole: req.adminActor.role,
      action: `ADMIN_${decision.toUpperCase()}`,
      reason: cleanComment,
      metadata: {
        ip: req.ip,
        userId: user.id,
        userEmail: user.email || user.phone || '',
        actorEmail: req.adminActor.email,
        decisionSource: 'HUMAN_ADMIN',
        decisionType:
          decision === 'approve'
            ? 'MANUAL_HUMAN_APPROVAL'
            : decision === 'reject'
              ? 'MANUAL_HUMAN_REJECTION'
              : 'MANUAL_HUMAN_REVERIFICATION',
        passivePadStatusAtDecision: preDecisionStatuses.passivePadStatus,
        activeLivenessStatusAtDecision: preDecisionStatuses.activeLivenessStatus,
        comment: cleanComment,
        evidenceLifecycle,
      },
      createdAt: now,
    };
    await store.appendVerificationAuditLog(auditEntry);

    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: `VERIFICATION_${decision.toUpperCase()}`,
      targetResource: `verification:${record.id}`,
      previousValue: { status: prevStatus },
      newValue: {
        userId: user.id,
        userEmail: user.email || user.phone || '',
        actorEmail: req.adminActor.email,
        action: decision,
        comment: cleanComment,
        status: nextStatus,
        evidenceLifecycle,
      },
      reason: cleanComment,
      ipAddress: req.ip || '',
    });

    // Only notify user when status actually changes AND notifyUser is enabled
    const statusChanged = prevStatus !== nextStatus;
    if (notifyUser !== false && statusChanged) {
      await createInAppNotification({
        id: `inapp_${crypto.randomUUID().slice(0, 10)}`,
        userId: user.id,
        title:
          decision === 'approve'
            ? 'Identity Verified!'
            : decision === 'reject'
              ? 'Verification Update Required'
              : 'Re-verification Requested',
        body: cleanComment,
        deepLink: decision === 'approve' ? '/(tabs)/discover' : '/onboarding/step3',
        category: 'security',
        createdAt: now,
      });

      sendPushToUser(user.id, {
        title: decision === 'approve' ? 'Identity Verified!' : 'Verification Update',
        body: cleanComment,
        data: { type: 'verification' },
      }).catch(() => {});
    }

    emitToUser(user.id, 'verification:updated', {
      verificationId: updated.id,
      status: updated.status,
      manualReviewStatus: updated.manualReviewStatus,
      isVerified: nextUserVerified,
    });
    emitToAdmins('admin:verifications:updated', { verificationId: updated.id, status: updated.status });
    emitToAdmins('admin:badges:updated', { reason: 'verification_decided' });
    await cacheDelPrefix('admin:badges');

    res.json({
      record: updated,
      user: {
        id: user.id,
        email: user.email || user.phone || '',
        firstName: user.firstName || '',
        username: user.username || '',
        isVerified: nextUserVerified,
      },
      decisionSummary: {
        userId: user.id,
        email: user.email || user.phone || '',
        action: decision,
        comment: cleanComment,
        actorId: req.adminActor.id,
        actorEmail: req.adminActor.email,
        actorRole: req.adminActor.role,
        timestamp: now,
      },
      evidenceLifecycle,
      auditEntry,
    });
  }),
);

// 4. REPORTS & MODERATION
router.get(
  '/reports',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const statusFilter = String(req.query.status || '');
    const store = getStore();
    const reports = await listReportsWithCases();
    const filtered = reports.filter((r) => (!statusFilter ? true : r.status === statusFilter));

    const enriched = await Promise.all(
      filtered.map(async (r) => {
        const [reporter, target, warnings] = await Promise.all([
          store.getUserById(r.reporterId),
          store.getUserById(r.targetUserId),
          getWarningsForUser(r.targetUserId),
        ]);
        const totalReportsAgainst = reports.filter(
          (x) => x.targetUserId === r.targetUserId,
        ).length;
        return {
          ...r,
          reporterName: reporter?.firstName || r.reporterId,
          targetName: target?.firstName || r.targetUserId,
          targetStatus: target?.safetySettings?.accountStatus || 'active',
          repeatOffenderStats: {
            totalReportsReceived: totalReportsAgainst,
            warningsCount: warnings.length,
          },
        };
      }),
    );

    res.json({ reports: enriched });
  }),
);

router.post(
  '/reports/:id/action',
  requireRole(['moderator', 'support_admin']),
  asyncHandler(async (req, res) => {
    const { action, internalNotes, priority, reason = '' } = req.body || {};
    const store = getStore();
    const reports = await listReportsWithCases();
    const targetReport = reports.find((r) => r.id === req.params.id);
    if (!targetReport) return res.status(404).json({ error: 'Report not found.' });

    const nextTimeline = [
      ...(targetReport.timeline || []),
      {
        actorId: req.adminActor.id,
        action: action || 'note_updated',
        reason,
        at: Date.now(),
      },
    ];

    let nextStatus = targetReport.status;
    if (action === 'dismiss') nextStatus = 'dismissed';
    else if (action === 'resolve') nextStatus = 'resolved';
    else if (action === 'escalate') nextStatus = 'escalated';
    else if (action === 'warn' || action === 'suspend') {
      nextStatus = 'resolved';
      if (action === 'warn') {
        await addUserWarning({
          userId: targetReport.targetUserId,
          adminId: req.adminActor.id,
          reason: reason || targetReport.reason,
        });
      } else {
        const target = await store.getUserById(targetReport.targetUserId);
        if (target) {
          await store.updateUser(target.id, {
            isOnline: false,
            tokenVersion: Number(target.tokenVersion || 0) + 1,
            safetySettings: { ...target.safetySettings, accountStatus: 'suspended' },
          });
          disconnectUserSockets(target.id);
          await cacheDelPrefix('discover:');
        }
      }
    }

    const updated = await upsertReportCase(targetReport.id, {
      status: nextStatus,
      priority: priority || targetReport.priority,
      assignedTo: req.adminActor.id,
      internalNotes: internalNotes !== undefined ? internalNotes : targetReport.internalNotes,
      resolutionReason: reason || targetReport.resolutionReason,
      timeline: nextTimeline,
    });

    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: `REPORT_${String(action || 'UPDATE').toUpperCase()}`,
      targetResource: `report:${targetReport.id}`,
      newValue: { status: nextStatus, targetUserId: targetReport.targetUserId },
      reason,
      ipAddress: req.ip || '',
    });

    res.json({ report: updated });
  }),
);

// 5. STORIES & HANGOUTS MODERATION
router.get(
  '/stories',
  requireRole(['moderator', 'analyst']),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const stories = await store.getActiveStories(0);
    const out = await Promise.all(
      stories.map(async (s) => {
        const owner = await store.getUserById(s.userId);
        const expiryHours = Number(owner?.safetySettings?.storyExpiryHours || 24);
        const expired = Date.now() - Number(s.createdAt) > expiryHours * 3600 * 1000;
        return {
          ...s,
          userName: owner?.firstName || s.userId,
          expiresInHours: expiryHours,
          expired,
        };
      }),
    );
    res.json({ stories: out });
  }),
);

router.delete(
  '/stories/:id',
  requireRole(['moderator']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    if (isUsingPostgres()) {
      await store.getPool().query('DELETE FROM stories WHERE id = $1', [req.params.id]);
    } else {
      const db = store._load();
      db.stories = (db.stories || []).filter((s) => s.id !== req.params.id);
      store._save();
    }
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'STORY_REMOVED',
      targetResource: `story:${req.params.id}`,
      reason: String(req.body?.reason || 'Moderation removal'),
      ipAddress: req.ip || '',
    });
    res.json({ ok: true });
  }),
);

router.get(
  '/hangouts',
  requireRole(['moderator', 'analyst']),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const hangouts = await store.getHangouts();
    const out = await Promise.all(
      hangouts.map(async (h) => {
        const host = await store.getUserById(h.hostId);
        return { ...h, hostName: host?.firstName || h.hostId };
      }),
    );
    res.json({ hangouts: out });
  }),
);

router.delete(
  '/hangouts/:id',
  requireRole(['moderator']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    if (isUsingPostgres()) {
      await store.getPool().query('DELETE FROM hangouts WHERE id = $1', [req.params.id]);
    } else {
      const db = store._load();
      db.hangouts = (db.hangouts || []).filter((h) => h.id !== req.params.id);
      store._save();
    }
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'HANGOUT_CANCELLED',
      targetResource: `hangout:${req.params.id}`,
      reason: String(req.body?.reason || 'Moderation removal'),
      ipAddress: req.ip || '',
    });
    res.json({ ok: true });
  }),
);

// 6. BLIND DATE MONITORING
router.get(
  '/blind-dates',
  requireRole(['moderator', 'analyst']),
  asyncHandler(async (_req, res) => {
    const pairs = await listAllBlindPairs(getStore());
    res.json({ pairs });
  }),
);

router.post(
  '/blind-dates/:pairId/terminate',
  requireRole(['moderator']),
  asyncHandler(async (req, res) => {
    const [uA, uB] = String(req.params.pairId).split(':');
    const store = getStore();
    await Promise.all([
      store.deleteOtp(`blindpair:${uA}`),
      store.deleteOtp(`blindpair:${uB}`),
      store.deleteOtp(`blindreveal:${uA}:${uB}`),
      store.deleteOtp(`blindreveal:${uB}:${uA}`),
    ]);
    emitToUser(uA, 'blind_date:terminated', { reason: req.body?.reason || 'Session ended' });
    emitToUser(uB, 'blind_date:terminated', { reason: req.body?.reason || 'Session ended' });
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'BLIND_DATE_TERMINATED',
      targetResource: `blindpair:${req.params.pairId}`,
      reason: String(req.body?.reason || 'Safety termination'),
      ipAddress: req.ip || '',
    });
    res.json({ ok: true });
  }),
);

// 7. MATCHES & MESSAGES (Privacy-Scoped)
router.get(
  '/matches',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const matches = await listAllRawMatches(store);
    const search = String(req.query.search || '').toLowerCase();
    const enriched = await Promise.all(
      matches.map(async (m) => {
        const [a, b] = await Promise.all([
          store.getUserById(m.userIds[0]),
          store.getUserById(m.userIds[1]),
        ]);
        return {
          id: m.id,
          userA: { id: m.userIds[0], name: a?.firstName || m.userIds[0] },
          userB: { id: m.userIds[1], name: b?.firstName || m.userIds[1] },
          createdAt: m.createdAt,
          status: 'active',
        };
      }),
    );
    res.json({
      matches: search
        ? enriched.filter((x) =>
            `${x.id} ${x.userA.id} ${x.userA.name} ${x.userB.id} ${x.userB.name}`
              .toLowerCase()
              .includes(search),
          )
        : enriched,
    });
  }),
);

router.get(
  '/messages',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [convs, reports] = await Promise.all([
      listAllRawConversations(store),
      listReportsWithCases(),
    ]);
    const reportedTargetIds = new Set(reports.map((r) => r.targetUserId));
    let totalMessages = 0;
    let limitReachedCount = 0;

    const summaryList = convs.map((c) => {
      totalMessages += (c.messages || []).length;
      const sentEntries = Object.values(c.freeMessagesSentBy || {});
      const maxFreeUsed = sentEntries.length ? Math.max(...sentEntries.map(Number)) : 0;
      if (!c.isMutualMatch && maxFreeUsed >= 7) limitReachedCount += 1;
      const isReported = c.participantIds.some((pid) => reportedTargetIds.has(pid));
      return {
        id: c.id,
        participantIds: c.participantIds,
        isMutualMatch: c.isMutualMatch,
        messageCount: (c.messages || []).length,
        maxFreeMessagesUsed: maxFreeUsed,
        isReported,
        createdAt: c.createdAt,
      };
    });

    res.json({
      stats: {
        totalMessages,
        activeConversations: convs.length,
        openChatConversations: convs.filter((c) => !c.isMutualMatch).length,
        mutualMatchConversations: convs.filter((c) => c.isMutualMatch).length,
        sevenMessageLimitReached: limitReachedCount,
        reportedConversations: summaryList.filter((c) => c.isReported).length,
      },
      conversations: summaryList,
    });
  }),
);

router.get(
  '/messages/reported/:convId',
  requireRole(['moderator']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const [conv, reports] = await Promise.all([
      store.getConversationById(req.params.convId),
      listReportsWithCases(),
    ]);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    const hasReport = reports.some(
      (r) =>
        conv.participantIds.includes(r.targetUserId) &&
        conv.participantIds.includes(r.reporterId),
    );
    if (!hasReport) {
      return res.status(403).json({
        error: 'Privacy policy: only conversations directly reported between participants may be inspected.',
      });
    }
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'REPORTED_CONVERSATION_INSPECTED',
      targetResource: `conversation:${conv.id}`,
      ipAddress: req.ip || '',
    });
    res.json({ conversation: conv });
  }),
);

// 8. ANALYTICS, HEALTH, CONFIG, ROLES, AUDIT LOGS, GLOBAL SEARCH
router.get(
  '/analytics',
  requireRole(['moderator', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const [users, matches, convs, verifs, campaigns, reports] = await Promise.all([
      store.listUsers(),
      listAllRawMatches(store),
      listAllRawConversations(store),
      store.listVerificationSessions(5000),
      listCampaigns(),
      listReportsWithCases(),
    ]);
    const verifiedVerifs = verifs.filter((v) => v.status === 'VERIFIED').length;
    const decidedVerifs = verifs.filter((v) =>
      ['VERIFIED', 'FAILED', 'MANUAL_REVIEW', 'RETRY_REQUIRED'].includes(v.status),
    ).length;

    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;
    const dailySeries = [];
    for (let i = 13; i >= 0; i--) {
      const start = now - (i + 1) * dayMs;
      const end = now - i * dayMs;
      const label = new Date(end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailySeries.push({
        label,
        users: users.filter((u) => u.createdAt >= start && u.createdAt < end).length,
        matches: matches.filter((m) => m.createdAt >= start && m.createdAt < end).length,
        verifications: verifs.filter((v) => v.createdAt >= start && v.createdAt < end).length,
      });
    }

    res.json({
      totals: {
        users: users.length,
        verifiedUsers: users.filter((u) => u.isVerified).length,
        matches: matches.length,
        conversations: convs.length,
        messages: convs.reduce((s, c) => s + (c.messages?.length || 0), 0),
        campaignsSent: campaigns.filter((c) => c.status === 'sent' && Number(c.deliveredCount || 0) > 0).length,
        reportsOpen: reports.filter((r) => ['open', 'in_review', 'escalated'].includes(r.status)).length,
        verificationsTotal: verifs.length,
      },
      verificationPassRate:
        decidedVerifs > 0 ? Math.round((verifiedVerifs / decidedVerifs) * 1000) / 10 : 0,
      dailySeries,
    });
  }),
);

router.get(
  '/health',
  requireRole(['moderator', 'verification_reviewer', 'support_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const store = getStore();
    const checks = [];

    const t0 = Date.now();
    let dbOk = true;
    let dbMsg = 'OK';
    try {
      await Promise.race([
        typeof store.ping === 'function' ? store.ping() : store.init(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('DB ping timeout')), 2500)),
      ]);
    } catch (err) {
      dbOk = false;
      dbMsg = err.message || 'DB error';
    }
    checks.push({
      service: isUsingPostgres() ? 'PostgreSQL + PostGIS' : 'Local JSON Store',
      status: dbOk ? 'operational' : 'degraded',
      detail: dbMsg,
      responseTimeMs: Date.now() - t0,
      lastCheck: Date.now(),
    });

    let redisLatency = 0;
    let redisStatus = isRedisEnabled() ? 'degraded' : 'in_memory_fallback';
    let redisDetail = isRedisEnabled() ? 'Reconnecting' : 'In-memory fallback active';
    if (isRedisEnabled()) {
      try {
        redisLatency = await pingRedis(1500);
        redisStatus = 'operational';
        redisDetail = 'PONG';
      } catch (err) {
        redisLatency = 0;
        redisStatus = 'degraded';
        redisDetail = err.message || 'Redis unreachable';
      }
    }

    checks.push(
      { service: 'Redis + BullMQ', status: redisStatus, detail: redisDetail, responseTimeMs: redisLatency, lastCheck: Date.now() },
      { service: 'Socket.IO Realtime', status: 'operational', detail: 'Active WebSocket hub', responseTimeMs: 1, lastCheck: Date.now() },
      { service: 'FCM / Expo Push', status: isFcmConfigured() ? 'operational' : 'expo_fallback', detail: isFcmConfigured() ? 'Firebase Admin initialized' : 'Expo Push / In-app active', responseTimeMs: 1, lastCheck: Date.now() },
      { service: 'S3 / Media Storage', status: isS3Enabled() ? 'operational' : 'db_fallback', detail: isS3Enabled() ? 'S3 bucket configured' : 'PostgreSQL/JSON media store', responseTimeMs: 1, lastCheck: Date.now() },
      { service: `Email (${getMailProvider()})`, status: 'operational', detail: getMailProvider() === 'none' ? 'Dev OTP mode' : 'Provider configured', responseTimeMs: 1, lastCheck: Date.now() },
      {
        service: 'Google OAuth',
        status: process.env.GOOGLE_CLIENT_ID ? 'operational' : 'not_configured',
        detail: process.env.GOOGLE_CLIENT_ID ? 'OAuth client configured' : 'Missing GOOGLE_CLIENT_ID',
        responseTimeMs: 1,
        lastCheck: Date.now(),
      },
      { service: 'Backend API', status: 'operational', detail: `Uptime ${Math.round(process.uptime())}s`, responseTimeMs: 1, lastCheck: Date.now() },
    );

    res.json({ checks });
  }),
);

router.get(
  '/config',
  requireRole(['super_admin', 'analyst']),
  asyncHandler(async (_req, res) => {
    const [config, history] = await Promise.all([getAppConfig(), listAppConfigHistory()]);
    res.json({ config, history });
  }),
);

router.patch(
  '/config',
  requireRole(['super_admin']),
  asyncHandler(async (req, res) => {
    const { patch = {}, reason = '' } = req.body || {};
    const config = await updateAppConfig(patch, req.adminActor.id, reason);
    await cacheDelPrefix('discover:');
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'APP_CONFIG_UPDATED',
      targetResource: 'app_config',
      newValue: patch,
      reason,
      ipAddress: req.ip || '',
    });
    res.json({ config });
  }),
);

router.delete(
  '/seed-data',
  requireRole(['super_admin']),
  asyncHandler(async (req, res) => {
    const store = getStore();
    const seedIds = ['u_ananya', 'u_kabir', 'u_meera', 'u_rohan'];
    let deletedCount = 0;
    for (const id of seedIds) {
      const u = await store.getUserById(id);
      if (u) {
        await store.deleteUserCascade(id);
        deletedCount++;
      }
    }
    const config = await updateAppConfig(
      { showSeedData: false },
      req.adminActor.id,
      'Seed data permanently removed from admin panel',
    );
    await cacheDelPrefix('discover:');
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'SEED_DATA_REMOVED',
      targetResource: 'seed_data',
      newValue: { deletedUsers: deletedCount },
      reason: 'Seed data removed in real time by super admin',
      ipAddress: req.ip || '',
    });
    res.json({ ok: true, deletedCount, config });
  }),
);

router.get(
  '/roles',
  requireRole(['super_admin']),
  asyncHandler(async (_req, res) => {
    const admins = await listAdminUsers();
    res.json({
      admins: admins.map((a) => ({
        id: a.id,
        email: a.email,
        name: a.name,
        role: a.role,
        mfaEnabled: a.mfaEnabled,
        status: a.status,
        lastLoginAt: a.lastLoginAt,
        createdAt: a.createdAt,
      })),
    });
  }),
);

const VALID_ADMIN_ROLES = new Set([
  'super_admin',
  'moderator',
  'verification_reviewer',
  'support_admin',
  'analyst',
]);

router.post(
  '/roles',
  requireRole(['super_admin']),
  asyncHandler(async (req, res) => {
    const { email, name, role, password } = req.body || {};
    if (!email || !name || !role || !password) {
      return res.status(400).json({ error: 'Email, name, role, and password are required.' });
    }
    if (!VALID_ADMIN_ROLES.has(role)) {
      return res.status(400).json({ error: 'Invalid admin role.' });
    }
    if (String(password).length < 10) {
      return res.status(400).json({ error: 'Admin password must be at least 10 characters.' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existingList = await listAdminUsers();
    if (existingList.some((a) => a.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'An admin account with this email already exists.' });
    }
    const admin = await createAdminUser({
      id: `adm_${crypto.randomUUID().slice(0, 8)}`,
      email: cleanEmail,
      name: String(name).trim(),
      role,
      passwordHash: hashPassword(password),
      mfaEnabled: false,
      status: 'active',
      createdAt: Date.now(),
    });
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'ADMIN_USER_CREATED',
      targetResource: `admin:${admin.id}`,
      newValue: { email: admin.email, role: admin.role },
      ipAddress: req.ip || '',
    });
    res.status(201).json({
      admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role, status: admin.status },
    });
  }),
);

router.patch(
  '/roles/:id',
  requireRole(['super_admin']),
  asyncHandler(async (req, res) => {
    const { role, status } = req.body || {};
    if (role !== undefined && !VALID_ADMIN_ROLES.has(role)) {
      return res.status(400).json({ error: 'Invalid admin role.' });
    }
    if (status !== undefined && !['active', 'suspended'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status value.' });
    }
    const existing = await getAdminById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Admin not found.' });

    const allAdmins = await listAdminUsers();
    const activeSuperAdmins = allAdmins.filter((a) => a.role === 'super_admin' && a.status === 'active');
    if (
      existing.role === 'super_admin' &&
      existing.status === 'active' &&
      activeSuperAdmins.length <= 1 &&
      ((role && role !== 'super_admin') || status === 'suspended')
    ) {
      return res.status(400).json({ error: 'Cannot demote or suspend the last active super_admin.' });
    }

    const updated = await updateAdminUser(existing.id, {
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      tokenVersion: Number(existing.tokenVersion || 0) + 1,
    });
    disconnectAdminSockets(existing.id);
    await appendAdminAuditLog({
      adminId: req.adminActor.id,
      action: 'ADMIN_ROLE_UPDATED',
      targetResource: `admin:${existing.id}`,
      previousValue: { role: existing.role, status: existing.status },
      newValue: { role: updated.role, status: updated.status },
      ipAddress: req.ip || '',
    });
    res.json({ admin: { id: updated.id, email: updated.email, name: updated.name, role: updated.role, status: updated.status } });
  }),
);

router.get(
  '/audit-logs',
  requireRole(['super_admin', 'moderator', 'analyst']),
  asyncHandler(async (req, res) => {
    const logs = await listAdminAuditLogs({
      adminId: req.query.adminId ? String(req.query.adminId) : undefined,
      action: req.query.action ? String(req.query.action) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
    });
    res.json({ logs });
  }),
);

router.get(
  '/search',
  requireRole(['moderator', 'verification_reviewer', 'support_admin', 'analyst']),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) return res.json({ users: [], verifications: [], reports: [], hangouts: [] });
    const role = req.adminActor.role;
    const canSeeUsers = role !== 'verification_reviewer';
    const store = getStore();
    const [users, verifs, reports, hangouts] = await Promise.all([
      canSeeUsers ? store.listUsers() : Promise.resolve([]),
      store.listVerificationSessions(500),
      canSeeUsers ? listReportsWithCases() : Promise.resolve([]),
      canSeeUsers ? store.getHangouts() : Promise.resolve([]),
    ]);
    res.json({
      users: canSeeUsers
        ? users
            .filter((u) => `${u.id} ${u.firstName} ${u.username} ${u.email}`.toLowerCase().includes(q))
            .slice(0, 5)
            .map((u) => safeUserForAdmin(u))
        : [],
      verifications: verifs.filter((v) => `${v.id} ${v.userId}`.toLowerCase().includes(q)).slice(0, 5),
      reports: canSeeUsers
        ? reports.filter((r) => `${r.id} ${r.reason} ${r.targetUserId}`.toLowerCase().includes(q)).slice(0, 5)
        : [],
      hangouts: canSeeUsers
        ? hangouts.filter((h) => `${h.id} ${h.title} ${h.location}`.toLowerCase().includes(q)).slice(0, 5)
        : [],
    });
  }),
);

module.exports = router;
