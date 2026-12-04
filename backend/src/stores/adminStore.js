const crypto = require('node:crypto');
const { getStore, isUsingPostgres } = require('../db');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

const DEFAULT_APP_CONFIG = {
  mediapipeModelUrl:
    process.env.MEDIAPIPE_FACE_LANDMARKER_URL ||
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  padModelUrl: process.env.PAD_TFLITE_MODEL_URL || '',
  maxVerificationRetries: 5,
  verificationSessionTtlSec: 300,
  freeOpenChatLimit: 7,
  otpRateLimitPer10Min: 10,
  blindDateEnabled: true,
  storiesEnabled: true,
  hangoutsEnabled: true,
  showSeedData: true,
  discoveryDefaultMaxKm: 15,
};

function ensureJsonAdminCollections(store) {
  const db = store._load();
  db.adminUsers = db.adminUsers || [];
  db.adminRefreshTokens = db.adminRefreshTokens || [];
  db.reportCases = db.reportCases || {};
  db.userWarnings = db.userWarnings || [];
  db.savedAudiences = db.savedAudiences || [];
  db.notificationCampaigns = db.notificationCampaigns || [];
  db.inAppNotifications = db.inAppNotifications || [];
  db.appConfig = db.appConfig || { ...DEFAULT_APP_CONFIG };
  db.appConfigHistory = db.appConfigHistory || [];
  db.adminAuditLogs = db.adminAuditLogs || [];
  return db;
}

async function ensureDefaultSuperAdmin() {
  const store = getStore();
  await store.init();
  const admins = await listAdminUsers();
  if (admins.length > 0) return;

  const envEmail = (process.env.ADMIN_DEFAULT_EMAIL || '').trim().toLowerCase();
  const envPassword = process.env.ADMIN_DEFAULT_PASSWORD || '';
  if (envEmail && envPassword) {
    await createAdminUser({
      id: 'adm_super_1',
      email: envEmail,
      name: process.env.ADMIN_DEFAULT_NAME || 'Super Admin',
      role: 'super_admin',
      passwordHash: hashPassword(envPassword),
      mfaEnabled: false,
      mfaSecret: null,
      lastTotpStep: null,
      status: 'active',
      createdAt: Date.now(),
    });
    return;
  }

  if (process.env.NODE_ENV !== 'production') {
    const devPassword = crypto.randomBytes(12).toString('base64url');
    console.warn(
      `[AdminBootstrap] Seeded temporary dev super_admin "admin@affordating.local" with one-time password: ${devPassword} (set ADMIN_DEFAULT_EMAIL & ADMIN_DEFAULT_PASSWORD to override).`,
    );
    await createAdminUser({
      id: 'adm_super_1',
      email: 'admin@affordating.local',
      name: 'Super Admin',
      role: 'super_admin',
      passwordHash: hashPassword(devPassword),
      mfaEnabled: false,
      mfaSecret: null,
      lastTotpStep: null,
      status: 'active',
      createdAt: Date.now(),
    });
  }
}

async function listAdminUsers() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM admin_users ORDER BY created_at ASC',
    );
    return rows.map(mapAdminRow);
  }
  const db = ensureJsonAdminCollections(store);
  return db.adminUsers;
}

async function getAdminByEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return null;
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM admin_users WHERE LOWER(email) = $1 LIMIT 1',
      [clean],
    );
    return rows[0] ? mapAdminRow(rows[0]) : null;
  }
  const db = ensureJsonAdminCollections(store);
  return db.adminUsers.find((a) => a.email.toLowerCase() === clean) || null;
}

async function getAdminById(id) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM admin_users WHERE id = $1',
      [id],
    );
    return rows[0] ? mapAdminRow(rows[0]) : null;
  }
  const db = ensureJsonAdminCollections(store);
  return db.adminUsers.find((a) => a.id === id) || null;
}

async function createAdminUser(admin) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO admin_users (id, email, name, role, password_hash, mfa_enabled, mfa_secret, status, last_login_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        admin.id,
        admin.email,
        admin.name,
        admin.role,
        admin.passwordHash,
        Boolean(admin.mfaEnabled),
        admin.mfaSecret || null,
        admin.status || 'active',
        admin.lastLoginAt || null,
        admin.createdAt || Date.now(),
      ],
    );
    return admin;
  }
  const db = ensureJsonAdminCollections(store);
  db.adminUsers.push(admin);
  store._save();
  return admin;
}

async function updateAdminUser(id, patch) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const current = await getAdminById(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await store.getPool().query(
      `UPDATE admin_users SET name=$2, role=$3, password_hash=$4, mfa_enabled=$5, mfa_secret=$6, status=$7, last_login_at=$8, last_totp_step=$9, token_version=$10
       WHERE id=$1`,
      [
        id,
        next.name,
        next.role,
        next.passwordHash,
        Boolean(next.mfaEnabled),
        next.mfaSecret || null,
        next.status || 'active',
        next.lastLoginAt || null,
        next.lastTotpStep ?? null,
        Number(next.tokenVersion || 0),
      ],
    );
    return next;
  }
  const db = ensureJsonAdminCollections(store);
  const idx = db.adminUsers.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  db.adminUsers[idx] = { ...db.adminUsers[idx], ...patch };
  store._save();
  return db.adminUsers[idx];
}

async function saveAdminRefreshToken({ tokenHash, adminId, expiresAt }) {
  const store = getStore();
  await store.init();
  const createdAt = Date.now();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO admin_refresh_tokens (token_hash, admin_id, expires_at, created_at)
       VALUES ($1,$2,$3,$4) ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
      [tokenHash, adminId, expiresAt, createdAt],
    );
    return;
  }
  const db = ensureJsonAdminCollections(store);
  db.adminRefreshTokens = db.adminRefreshTokens.filter((t) => t.tokenHash !== tokenHash);
  db.adminRefreshTokens.push({ tokenHash, adminId, expiresAt, createdAt });
  store._save();
}

async function getAdminRefreshToken(tokenHash) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM admin_refresh_tokens WHERE token_hash = $1',
      [tokenHash],
    );
    if (!rows[0]) return null;
    return {
      tokenHash: rows[0].token_hash,
      adminId: rows[0].admin_id,
      expiresAt: Number(rows[0].expires_at),
      createdAt: Number(rows[0].created_at),
    };
  }
  const db = ensureJsonAdminCollections(store);
  return db.adminRefreshTokens.find((t) => t.tokenHash === tokenHash) || null;
}

async function deleteAdminRefreshToken(tokenHash) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    await store.getPool().query('DELETE FROM admin_refresh_tokens WHERE token_hash = $1', [tokenHash]);
    return;
  }
  const db = ensureJsonAdminCollections(store);
  db.adminRefreshTokens = db.adminRefreshTokens.filter((t) => t.tokenHash !== tokenHash);
  store._save();
}

async function listReportsWithCases() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      `SELECT r.*, c.status AS case_status, c.priority, c.assigned_to, c.internal_notes, c.resolution_reason, c.timeline, c.updated_at
       FROM reports r
       LEFT JOIN report_cases c ON c.report_id = r.id
       ORDER BY r.created_at DESC`,
    );
    return rows.map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      targetUserId: r.target_user_id,
      reason: r.reason,
      details: r.details || '',
      createdAt: Number(r.created_at),
      status: r.case_status || 'open',
      priority: r.priority || 'medium',
      assignedTo: r.assigned_to || null,
      internalNotes: r.internal_notes || '',
      resolutionReason: r.resolution_reason || '',
      timeline: Array.isArray(r.timeline) ? r.timeline : [],
      updatedAt: Number(r.updated_at || r.created_at),
    }));
  }
  const db = ensureJsonAdminCollections(store);
  return [...(db.reports || [])]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map((r) => {
      const c = db.reportCases[r.id] || {};
      return {
        ...r,
        status: c.status || 'open',
        priority: c.priority || 'medium',
        assignedTo: c.assignedTo || null,
        internalNotes: c.internalNotes || '',
        resolutionReason: c.resolutionReason || '',
        timeline: c.timeline || [],
        updatedAt: c.updatedAt || r.createdAt,
      };
    });
}

async function upsertReportCase(reportId, patch) {
  const store = getStore();
  await store.init();
  const now = Date.now();
  const all = await listReportsWithCases();
  const existing = all.find((r) => r.id === reportId);
  if (!existing) return null;
  const next = {
    status: patch.status || existing.status || 'open',
    priority: patch.priority || existing.priority || 'medium',
    assignedTo: patch.assignedTo !== undefined ? patch.assignedTo : existing.assignedTo,
    internalNotes: patch.internalNotes !== undefined ? patch.internalNotes : existing.internalNotes,
    resolutionReason:
      patch.resolutionReason !== undefined ? patch.resolutionReason : existing.resolutionReason,
    timeline: patch.timeline || existing.timeline || [],
    updatedAt: now,
  };
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO report_cases (report_id, status, priority, assigned_to, internal_notes, resolution_reason, timeline, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (report_id) DO UPDATE SET
         status=EXCLUDED.status, priority=EXCLUDED.priority, assigned_to=EXCLUDED.assigned_to,
         internal_notes=EXCLUDED.internal_notes, resolution_reason=EXCLUDED.resolution_reason,
         timeline=EXCLUDED.timeline, updated_at=EXCLUDED.updated_at`,
      [
        reportId,
        next.status,
        next.priority,
        next.assignedTo,
        next.internalNotes,
        next.resolutionReason,
        JSON.stringify(next.timeline),
        now,
      ],
    );
    return { ...existing, ...next };
  }
  const db = ensureJsonAdminCollections(store);
  db.reportCases[reportId] = next;
  store._save();
  return { ...existing, ...next };
}

async function addUserWarning({ userId, adminId, reason }) {
  const store = getStore();
  await store.init();
  const entry = {
    id: `warn_${crypto.randomUUID().slice(0, 8)}`,
    userId,
    adminId,
    reason,
    createdAt: Date.now(),
  };
  if (isUsingPostgres()) {
    await store.getPool().query(
      'INSERT INTO user_warnings (id, user_id, admin_id, reason, created_at) VALUES ($1,$2,$3,$4,$5)',
      [entry.id, entry.userId, entry.adminId, entry.reason, entry.createdAt],
    );
    return entry;
  }
  const db = ensureJsonAdminCollections(store);
  db.userWarnings.push(entry);
  store._save();
  return entry;
}

async function getWarningsForUser(userId) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM user_warnings WHERE user_id = $1 ORDER BY created_at DESC',
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      adminId: r.admin_id,
      reason: r.reason,
      createdAt: Number(r.created_at),
    }));
  }
  const db = ensureJsonAdminCollections(store);
  return db.userWarnings.filter((w) => w.userId === userId);
}

async function listSavedAudiences() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM saved_audiences ORDER BY updated_at DESC',
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      rules: r.rules,
      rulesSummary: r.rules_summary,
      lastEligibleCount: Number(r.last_eligible_count || 0),
      createdBy: r.created_by,
      updatedAt: Number(r.updated_at),
    }));
  }
  const db = ensureJsonAdminCollections(store);
  return [...db.savedAudiences].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function saveAudience(audience) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO saved_audiences (id, name, rules, rules_summary, last_eligible_count, created_by, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, rules=EXCLUDED.rules, rules_summary=EXCLUDED.rules_summary,
         last_eligible_count=EXCLUDED.last_eligible_count, updated_at=EXCLUDED.updated_at`,
      [
        audience.id,
        audience.name,
        JSON.stringify(audience.rules || {}),
        audience.rulesSummary || '',
        Number(audience.lastEligibleCount || 0),
        audience.createdBy,
        audience.updatedAt || Date.now(),
      ],
    );
    return audience;
  }
  const db = ensureJsonAdminCollections(store);
  db.savedAudiences = db.savedAudiences.filter((a) => a.id !== audience.id);
  db.savedAudiences.unshift(audience);
  store._save();
  return audience;
}

async function listCampaigns() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM notification_campaigns ORDER BY created_at DESC',
    );
    return rows.map(mapCampaignRow);
  }
  const db = ensureJsonAdminCollections(store);
  return [...db.notificationCampaigns].sort((a, b) => b.createdAt - a.createdAt);
}

async function getCampaignById(id) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM notification_campaigns WHERE id = $1',
      [id],
    );
    return rows[0] ? mapCampaignRow(rows[0]) : null;
  }
  const db = ensureJsonAdminCollections(store);
  return db.notificationCampaigns.find((c) => c.id === id) || null;
}

async function saveCampaign(c) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO notification_campaigns (
        id, name, title, body, image_url, deep_link, channel, audience_id, rules, status,
        scheduled_for, eligible_count, delivered_count, failed_count, opened_count, clicked_count,
        created_by, created_at, sent_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      ON CONFLICT (id) DO UPDATE SET
        status=EXCLUDED.status, scheduled_for=EXCLUDED.scheduled_for, eligible_count=EXCLUDED.eligible_count,
        delivered_count=EXCLUDED.delivered_count, failed_count=EXCLUDED.failed_count,
        opened_count=EXCLUDED.opened_count, clicked_count=EXCLUDED.clicked_count, sent_at=EXCLUDED.sent_at`,
      [
        c.id,
        c.name,
        c.title,
        c.body,
        c.imageUrl || null,
        c.deepLink || null,
        c.channel || 'both',
        c.audienceId || null,
        JSON.stringify(c.rules || {}),
        c.status || 'draft',
        c.scheduledFor || null,
        Number(c.eligibleCount || 0),
        Number(c.deliveredCount || 0),
        Number(c.failedCount || 0),
        Number(c.openedCount || 0),
        Number(c.clickedCount || 0),
        c.createdBy,
        c.createdAt || Date.now(),
        c.sentAt || null,
      ],
    );
    return c;
  }
  const db = ensureJsonAdminCollections(store);
  db.notificationCampaigns = db.notificationCampaigns.filter((x) => x.id !== c.id);
  db.notificationCampaigns.unshift(c);
  store._save();
  return c;
}

async function createInAppNotification(n) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO in_app_notifications (id, user_id, campaign_id, title, body, image_url, deep_link, category, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        n.id,
        n.userId,
        n.campaignId || null,
        n.title,
        n.body,
        n.imageUrl || null,
        n.deepLink || null,
        n.category || 'announcement',
        n.createdAt || Date.now(),
      ],
    );
    return n;
  }
  const db = ensureJsonAdminCollections(store);
  db.inAppNotifications.unshift(n);
  if (db.inAppNotifications.length > 2000) db.inAppNotifications.length = 2000;
  store._save();
  return n;
}

async function listInAppNotificationsForUser(userId) {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM in_app_notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40',
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      campaignId: r.campaign_id,
      title: r.title,
      body: r.body,
      imageUrl: r.image_url,
      deepLink: r.deep_link,
      category: r.category,
      createdAt: Number(r.created_at),
    }));
  }
  const db = ensureJsonAdminCollections(store);
  return db.inAppNotifications.filter((n) => n.userId === userId).slice(0, 40);
}

async function getAppConfig() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query('SELECT * FROM app_config');
    const out = { ...DEFAULT_APP_CONFIG };
    for (const r of rows) {
      out[r.config_key] = r.config_value;
    }
    return out;
  }
  const db = ensureJsonAdminCollections(store);
  return { ...DEFAULT_APP_CONFIG, ...(db.appConfig || {}) };
}

const ALLOWED_CONFIG_KEYS = new Set(Object.keys(DEFAULT_APP_CONFIG));

function sanitizeConfigPatch(rawPatch) {
  const clean = {};
  for (const [k, v] of Object.entries(rawPatch || {})) {
    if (!ALLOWED_CONFIG_KEYS.has(k)) continue;
    if (k === 'mediapipeModelUrl' || k === 'padModelUrl') {
      const s = String(v || '').trim();
      if (s === '' || /^https:\/\/[^\s]+$/i.test(s)) {
        clean[k] = s;
      }
    } else if (
      k === 'blindDateEnabled' ||
      k === 'storiesEnabled' ||
      k === 'hangoutsEnabled' ||
      k === 'showSeedData'
    ) {
      clean[k] = Boolean(v);
    } else {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 1 && num <= 3600) {
        clean[k] = Math.round(num);
      }
    }
  }
  return clean;
}

async function updateAppConfig(rawPatch, adminId, reason = '') {
  const patch = sanitizeConfigPatch(rawPatch);
  const store = getStore();
  await store.init();
  const prev = await getAppConfig();
  const now = Date.now();
  const next = { ...prev, ...patch };
  if (isUsingPostgres()) {
    for (const [k, v] of Object.entries(patch)) {
      await store.getPool().query(
        `INSERT INTO app_config (config_key, config_value, updated_by, updated_at)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (config_key) DO UPDATE SET config_value=EXCLUDED.config_value, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at`,
        [k, JSON.stringify(v), adminId, now],
      );
      await store.getPool().query(
        `INSERT INTO app_config_history (id, config_key, previous_value, new_value, reason, updated_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          `cfgh_${crypto.randomUUID().slice(0, 8)}`,
          k,
          JSON.stringify(prev[k] ?? null),
          JSON.stringify(v),
          reason,
          adminId,
          now,
        ],
      );
    }
    return next;
  }
  const db = ensureJsonAdminCollections(store);
  db.appConfig = next;
  for (const [k, v] of Object.entries(patch)) {
    db.appConfigHistory.unshift({
      id: `cfgh_${crypto.randomUUID().slice(0, 8)}`,
      configKey: k,
      previousValue: prev[k] ?? null,
      newValue: v,
      reason,
      updatedBy: adminId,
      createdAt: now,
    });
  }
  store._save();
  return next;
}

async function listAppConfigHistory() {
  const store = getStore();
  await store.init();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM app_config_history ORDER BY created_at DESC LIMIT 100',
    );
    return rows.map((r) => ({
      id: r.id,
      configKey: r.config_key,
      previousValue: r.previous_value,
      newValue: r.new_value,
      reason: r.reason,
      updatedBy: r.updated_by,
      createdAt: Number(r.created_at),
    }));
  }
  const db = ensureJsonAdminCollections(store);
  return db.appConfigHistory.slice(0, 100);
}

async function appendAdminAuditLog({
  adminId,
  action,
  targetResource,
  previousValue = null,
  newValue = null,
  reason = '',
  ipAddress = '',
}) {
  const store = getStore();
  await store.init();
  const entry = {
    id: `aud_${crypto.randomUUID().slice(0, 10)}`,
    adminId,
    action,
    targetResource,
    previousValue,
    newValue,
    reason,
    ipAddress,
    createdAt: Date.now(),
  };
  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO admin_audit_logs (id, admin_id, action, target_resource, previous_value, new_value, reason, ip_address, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        entry.id,
        entry.adminId,
        entry.action,
        entry.targetResource,
        JSON.stringify(entry.previousValue),
        JSON.stringify(entry.newValue),
        entry.reason,
        entry.ipAddress,
        entry.createdAt,
      ],
    );
    return entry;
  }
  const db = ensureJsonAdminCollections(store);
  db.adminAuditLogs.unshift(entry);
  store._save();
  return entry;
}

async function listAdminAuditLogs({ adminId, action, search, limit = 150 } = {}) {
  const store = getStore();
  await store.init();
  let list = [];
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      'SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 500',
    );
    list = rows.map((r) => ({
      id: r.id,
      adminId: r.admin_id,
      action: r.action,
      targetResource: r.target_resource,
      previousValue: r.previous_value,
      newValue: r.new_value,
      reason: r.reason,
      ipAddress: r.ip_address,
      createdAt: Number(r.created_at),
    }));
  } else {
    const db = ensureJsonAdminCollections(store);
    list = db.adminAuditLogs;
  }
  return list
    .filter((l) => (!adminId ? true : l.adminId === adminId))
    .filter((l) => (!action ? true : l.action.toLowerCase().includes(action.toLowerCase())))
    .filter((l) =>
      !search
        ? true
        : `${l.adminId} ${l.action} ${l.targetResource} ${l.reason}`
            .toLowerCase()
            .includes(search.toLowerCase()),
    )
    .slice(0, limit);
}

function mapAdminRow(r) {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    passwordHash: r.password_hash,
    mfaEnabled: Boolean(r.mfa_enabled),
    mfaSecret: r.mfa_secret || null,
    lastTotpStep: r.last_totp_step !== null && r.last_totp_step !== undefined ? Number(r.last_totp_step) : null,
    tokenVersion: Number(r.token_version || 0),
    status: r.status || 'active',
    lastLoginAt: r.last_login_at ? Number(r.last_login_at) : null,
    createdAt: Number(r.created_at),
  };
}

function mapCampaignRow(r) {
  return {
    id: r.id,
    name: r.name,
    title: r.title,
    body: r.body,
    imageUrl: r.image_url || undefined,
    deepLink: r.deep_link || undefined,
    channel: r.channel,
    audienceId: r.audience_id || undefined,
    rules: r.rules || {},
    status: r.status,
    scheduledFor: r.scheduled_for ? Number(r.scheduled_for) : null,
    eligibleCount: Number(r.eligible_count || 0),
    deliveredCount: Number(r.delivered_count || 0),
    failedCount: Number(r.failed_count || 0),
    openedCount: Number(r.opened_count || 0),
    clickedCount: Number(r.clicked_count || 0),
    createdBy: r.created_by,
    createdAt: Number(r.created_at),
    sentAt: r.sent_at ? Number(r.sent_at) : null,
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  ensureDefaultSuperAdmin,
  listAdminUsers,
  getAdminByEmail,
  getAdminById,
  createAdminUser,
  updateAdminUser,
  saveAdminRefreshToken,
  getAdminRefreshToken,
  deleteAdminRefreshToken,
  listReportsWithCases,
  upsertReportCase,
  addUserWarning,
  getWarningsForUser,
  listSavedAudiences,
  saveAudience,
  listCampaigns,
  getCampaignById,
  saveCampaign,
  createInAppNotification,
  listInAppNotificationsForUser,
  getAppConfig,
  updateAppConfig,
  listAppConfigHistory,
  appendAdminAuditLog,
  listAdminAuditLogs,
};
