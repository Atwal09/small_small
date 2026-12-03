const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { createInitialSeed } = require('../seed');

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  const useSsl =
    process.env.DATABASE_SSL === 'true' ||
    (connectionString &&
      !/localhost|127\.0\.0\.1/.test(connectionString) &&
      process.env.DATABASE_SSL !== 'false');

  const strictSsl =
    Boolean(process.env.DATABASE_CA_CERT || process.env.DATABASE_SSL_STRICT === 'true') &&
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false';

  const sslConfig = useSsl
    ? {
        rejectUnauthorized: strictSsl,
        ...(process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT } : {}),
      }
    : undefined;

  return new Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
    query_timeout: 12000,
    ...(sslConfig ? { ssl: sslConfig } : {}),
  });
}

function mapUserRow(r) {
  if (!r) return null;
  const stage =
    r.onboarding_stage === '1'
      ? 1
      : r.onboarding_stage === '2'
        ? 2
        : r.onboarding_stage === '3'
          ? 3
          : 'complete';

  return {
    id: r.id,
    phone: r.phone || '',
    email: r.email || '',
    onboardingStage: stage,
    firstName: r.first_name || '',
    lastName: r.last_name || undefined,
    username: r.username || '',
    age: Number(r.age || 24),
    dateOfBirth: r.date_of_birth || '',
    city: r.city || 'Chandigarh',
    neighborhood: r.neighborhood || undefined,
    gender: r.gender || '',
    subGender: r.sub_gender || undefined,
    bio: r.bio || '',
    openTo: Array.isArray(r.open_to) ? r.open_to : [],
    interests: Array.isArray(r.interests) ? r.interests : [],
    profession: r.profession || undefined,
    education: r.education || undefined,
    height: r.height || undefined,
    dietary: r.dietary || undefined,
    lifestyle: r.lifestyle || undefined,
    photos: Array.isArray(r.photos) ? r.photos : [],
    isVerified: Boolean(r.is_verified),
    tokenVersion: Number(r.token_version || 0),
    rewindCount: Number(r.rewind_count || 0),
    subscriptionTier: r.subscription_tier || 'free',
    latitude: Number(r.latitude ?? 30.7333),
    longitude: Number(r.longitude ?? 76.7794),
    distanceKm: Number(r.distance_km ?? 1.5),
    isOnline: Boolean(r.is_online),
    safetySettings: r.safety_settings || {
      showDistance: true,
      showOnlineStatus: true,
      readReceipts: true,
      allowOpenChatNotes: true,
    },
    createdAt: Number(r.created_at),
  };
}

function mapConversationRow(row, messageRows) {
  return {
    id: row.id,
    participantIds: [row.user_a_id, row.user_b_id],
    isMutualMatch: Boolean(row.is_mutual_match),
    initiatedByUserId: row.initiated_by_user_id,
    unreadBy: row.unread_by || {},
    freeMessagesSentBy: row.free_messages_sent_by || {},
    createdAt: Number(row.created_at),
    messages: (messageRows || []).map((m) => ({
      id: m.id,
      senderId: m.sender_id,
      text: m.text,
      timestampLabel: m.timestamp_label,
      createdAt: Number(m.created_at),
    })),
  };
}

function mapHangoutRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    hostId: r.host_id,
    distanceKm: Number(r.distance_km ?? 1.0),
    dateLabel: r.date_label,
    timeLabel: r.time_label,
    location: r.location,
    category: r.category,
    title: r.title,
    description: r.description,
    coverImageUrl: r.cover_image_url || undefined,
    maxPeople: Number(r.max_people),
    interestedUserIds: Array.isArray(r.interested_user_ids) ? r.interested_user_ids : [],
    joinRequests: Array.isArray(r.join_requests) ? r.join_requests : [],
    expiresAt: r.expires_at ? Number(r.expires_at) : null,
    archiveExpiresAt: r.archive_expires_at ? Number(r.archive_expires_at) : null,
    expiryNotified: Boolean(r.expiry_notified),
    createdAt: Number(r.created_at),
  };
}

class PgStore {
  constructor() {
    this.pool = null;
    this.initialized = false;
  }

  getPool() {
    if (!this.pool) {
      this.pool = createPool();
    }
    return this.pool;
  }

  async init() {
    if (this.initialized) return;
    if (this._initPromise) return this._initPromise;

    this._initPromise = (async () => {
      const pool = this.getPool();
      const schemaSql = fs.readFileSync(
        path.join(__dirname, '..', 'schema.sql'),
        'utf8',
      );
      await pool.query(schemaSql);
      this.initialized = true;

      const { rows } = await pool.query('SELECT COUNT(*)::int AS cnt FROM users');
      if (rows[0].cnt === 0) {
        await this._insertSeed(createInitialSeed());
      }
    })();

    try {
      await this._initPromise;
    } finally {
      this._initPromise = null;
    }
  }

  async _insertSeed(seed) {
    const pool = this.getPool();
    for (const u of seed.users) {
      await this.createUser(u);
    }
    for (const l of seed.likes) {
      await pool.query(
        'INSERT INTO likes (from_user_id, to_user_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [l.fromUserId, l.toUserId, l.createdAt],
      );
    }
    for (const m of seed.matches) {
      await pool.query(
        'INSERT INTO matches (id, user_a_id, user_b_id, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [m.id, m.userIds[0], m.userIds[1], m.createdAt],
      );
    }
    for (const c of seed.conversations) {
      await pool.query(
        `INSERT INTO conversations (id, user_a_id, user_b_id, is_mutual_match, initiated_by_user_id, unread_by, free_messages_sent_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
        [
          c.id,
          c.participantIds[0],
          c.participantIds[1],
          c.isMutualMatch,
          c.initiatedByUserId,
          JSON.stringify(c.unreadBy || {}),
          JSON.stringify(c.freeMessagesSentBy || {}),
          Date.now(),
        ],
      );
      for (const msg of c.messages || []) {
        await pool.query(
          `INSERT INTO messages (id, conversation_id, sender_id, text, timestamp_label, created_at)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
          [msg.id, c.id, msg.senderId, msg.text, msg.timestampLabel, msg.createdAt],
        );
      }
    }
    for (const s of seed.stories) {
      await pool.query(
        `INSERT INTO stories (id, user_id, image_url, caption, created_at, viewed_by)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
        [s.id, s.userId, s.imageUrl, s.caption, s.createdAt, JSON.stringify(s.viewedBy || [])],
      );
    }
    for (const h of seed.hangouts) {
      await pool.query(
        `INSERT INTO hangouts (id, host_id, distance_km, date_label, time_label, location, category, title, description, cover_image_url, max_people, interested_user_ids, join_requests, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT DO NOTHING`,
        [
          h.id,
          h.hostId,
          h.distanceKm,
          h.dateLabel,
          h.timeLabel,
          h.location,
          h.category,
          h.title,
          h.description,
          h.coverImageUrl || null,
          h.maxPeople,
          JSON.stringify(h.interestedUserIds || []),
          JSON.stringify(h.joinRequests || []),
          h.createdAt,
        ],
      );
    }
  }

  async resetForTests() {
    const pool = this.getPool();
    await pool.query(
      'TRUNCATE users, otps, likes, passes, matches, conversations, messages, stories, hangouts, blocks, reports, media_uploads RESTART IDENTITY CASCADE',
    );
    await this._insertSeed(createInitialSeed());
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.initialized = false;
    }
  }

  async ping() {
    await this.init();
    await this.getPool().query('SELECT 1');
  }

  async saveOtp(key, entry) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO otps (contact_key, code, provider, contact, expires_at, failed_attempts)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (contact_key) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at, failed_attempts = 0`,
      [key, entry.code, entry.provider, entry.contact, entry.expiresAt, entry.failedAttempts || 0],
    );
  }

  async getOtp(key) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM otps WHERE contact_key = $1',
      [key],
    );
    if (!rows[0]) return null;
    if (Number(rows[0].expires_at) < Date.now()) {
      await this.deleteOtp(key);
      return null;
    }
    return {
      code: rows[0].code,
      provider: rows[0].provider,
      contact: rows[0].contact,
      expiresAt: Number(rows[0].expires_at),
      failedAttempts: Number(rows[0].failed_attempts || 0),
    };
  }

  async incrementOtpFailure(key) {
    await this.init();
    const { rows } = await this.getPool().query(
      'UPDATE otps SET failed_attempts = COALESCE(failed_attempts, 0) + 1 WHERE contact_key = $1 RETURNING failed_attempts',
      [key],
    );
    return Number(rows[0]?.failed_attempts || 0);
  }

  async deleteOtp(key) {
    await this.init();
    await this.getPool().query('DELETE FROM otps WHERE contact_key = $1', [key]);
  }

  async getUserById(id) {
    await this.init();
    const { rows } = await this.getPool().query('SELECT * FROM users WHERE id = $1', [id]);
    return mapUserRow(rows[0]);
  }

  async findUserByContact(provider, contact) {
    await this.init();
    const col = provider === 'phone' ? 'phone' : 'email';
    const { rows } = await this.getPool().query(
      `SELECT * FROM users WHERE ${col} = $1 LIMIT 1`,
      [contact],
    );
    return mapUserRow(rows[0]);
  }

  async listUsers() {
    await this.init();
    const { rows } = await this.getPool().query('SELECT * FROM users ORDER BY created_at DESC');
    return rows.map(mapUserRow);
  }

  async createUser(u) {
    await this.init();
    const lat = Number(u.latitude ?? 30.7333);
    const lng = Number(u.longitude ?? 76.7794);
    await this.getPool().query(
      `INSERT INTO users (
        id, phone, email, onboarding_stage, first_name, last_name, username, age, date_of_birth,
        city, neighborhood, latitude, longitude, location, gender, sub_gender, bio, open_to, interests, profession, education, height,
        dietary, lifestyle, photos, is_verified, distance_km, is_online, safety_settings, token_version, rewind_count, subscription_tier, created_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,ST_SetSRID(ST_MakePoint($13, $12), 4326)::geography,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32
      ) ON CONFLICT (id) DO NOTHING`,
      [
        u.id,
        u.phone || '',
        u.email || '',
        String(u.onboardingStage),
        u.firstName || '',
        u.lastName || null,
        u.username || '',
        u.age ?? 24,
        u.dateOfBirth || '',
        u.city || 'Chandigarh',
        u.neighborhood || null,
        lat,
        lng,
        u.gender ?? '',
        u.subGender || null,
        u.bio || '',
        JSON.stringify(u.openTo || []),
        JSON.stringify(u.interests || []),
        u.profession || null,
        u.education || null,
        u.height || null,
        u.dietary || null,
        u.lifestyle || null,
        JSON.stringify(u.photos || []),
        Boolean(u.isVerified),
        u.distanceKm ?? 1.5,
        Boolean(u.isOnline),
        JSON.stringify(u.safetySettings || {}),
        Number(u.tokenVersion || 0),
        Number(u.rewindCount || 0),
        u.subscriptionTier || 'free',
        u.createdAt || Date.now(),
      ],
    );
    return this.getUserById(u.id);
  }

  async updateUser(id, patch) {
    await this.init();
    const existing = await this.getUserById(id);
    if (!existing) return null;
    const merged = { ...existing, ...patch };
    const lat = Number(merged.latitude ?? 30.7333);
    const lng = Number(merged.longitude ?? 76.7794);
    await this.getPool().query(
      `UPDATE users SET
        onboarding_stage=$2, first_name=$3, last_name=$4, username=$5, age=$6, date_of_birth=$7,
        city=$8, neighborhood=$9, latitude=$10, longitude=$11,
        location=ST_SetSRID(ST_MakePoint($11, $10), 4326)::geography,
        gender=$12, sub_gender=$13, bio=$14, open_to=$15, interests=$16, profession=$17,
        education=$18, height=$19, dietary=$20, lifestyle=$21, photos=$22, is_verified=$23,
        is_online=$24, safety_settings=$25, token_version=$26, rewind_count=$27, subscription_tier=$28
       WHERE id=$1`,
      [
        id,
        String(merged.onboardingStage),
        merged.firstName || '',
        merged.lastName || null,
        merged.username || '',
        merged.age ?? 24,
        merged.dateOfBirth || '',
        merged.city || 'Chandigarh',
        merged.neighborhood || null,
        lat,
        lng,
        merged.gender ?? '',
        merged.subGender || null,
        merged.bio || '',
        JSON.stringify(merged.openTo || []),
        JSON.stringify(merged.interests || []),
        merged.profession || null,
        merged.education || null,
        merged.height || null,
        merged.dietary || null,
        merged.lifestyle || null,
        JSON.stringify(merged.photos || []),
        Boolean(merged.isVerified),
        Boolean(merged.isOnline),
        JSON.stringify(merged.safetySettings || {}),
        Number(merged.tokenVersion || 0),
        Number(merged.rewindCount || 0),
        merged.subscriptionTier || 'free',
      ],
    );
    return this.getUserById(id);
  }

  async deleteUserCascade(id) {
    await this.init();
    const pool = this.getPool();
    await pool.query('DELETE FROM biometric_evidence_frames WHERE user_id = $1', [id]);
    await pool.query('DELETE FROM verification_audit_logs WHERE user_id = $1', [id]);
    await pool.query('DELETE FROM media_uploads WHERE user_id = $1', [id]);
    await pool.query('DELETE FROM reports WHERE reporter_id = $1 OR target_user_id = $1', [id]);
    await pool.query('DELETE FROM conversations WHERE user_a_id = $1 OR user_b_id = $1', [id]);
    await pool.query('DELETE FROM matches WHERE user_a_id = $1 OR user_b_id = $1', [id]);
    await pool.query('DELETE FROM users WHERE id = $1', [id]);
  }

  async addLike(fromUserId, toUserId) {
    await this.init();
    await this.getPool().query(
      'INSERT INTO likes (from_user_id, to_user_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [fromUserId, toUserId, Date.now()],
    );
  }

  async removeLike(fromUserId, toUserId) {
    await this.init();
    await this.getPool().query(
      'DELETE FROM likes WHERE from_user_id = $1 AND to_user_id = $2',
      [fromUserId, toUserId],
    );
  }

  async hasLike(fromUserId, toUserId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT 1 FROM likes WHERE from_user_id = $1 AND to_user_id = $2 LIMIT 1',
      [fromUserId, toUserId],
    );
    return rows.length > 0;
  }

  async getLikesFrom(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT to_user_id FROM likes WHERE from_user_id = $1',
      [userId],
    );
    return rows.map((r) => r.to_user_id);
  }

  async getLikesTo(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT from_user_id, created_at FROM likes WHERE to_user_id = $1 ORDER BY created_at DESC',
      [userId],
    );
    return rows.map((r) => ({
      fromUserId: r.from_user_id,
      createdAt: Number(r.created_at),
    }));
  }

  async addPass(fromUserId, toUserId) {
    await this.init();
    await this.removePass(fromUserId, toUserId);
    await this.getPool().query(
      'INSERT INTO passes (from_user_id, to_user_id, created_at) VALUES ($1,$2,$3)',
      [fromUserId, toUserId, Date.now()],
    );
  }

  async removePass(fromUserId, toUserId) {
    await this.init();
    await this.getPool().query(
      'DELETE FROM passes WHERE from_user_id = $1 AND to_user_id = $2',
      [fromUserId, toUserId],
    );
  }

  async getPassedIds(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT to_user_id FROM passes WHERE from_user_id = $1',
      [userId],
    );
    return rows.map((r) => r.to_user_id);
  }

  async hasAnyPass(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT 1 FROM passes WHERE from_user_id = $1 LIMIT 1',
      [userId],
    );
    return rows.length > 0;
  }

  async popLastPass(userId) {
    await this.init();
    const pool = this.getPool();
    const { rows } = await pool.query(
      'SELECT id, to_user_id FROM passes WHERE from_user_id = $1 ORDER BY id DESC LIMIT 1',
      [userId],
    );
    if (!rows[0]) return null;
    await pool.query('DELETE FROM passes WHERE id = $1', [rows[0].id]);
    return { toUserId: rows[0].to_user_id };
  }

  async getMatchesForUser(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM matches WHERE user_a_id = $1 OR user_b_id = $1 ORDER BY created_at DESC',
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      userIds: [r.user_a_id, r.user_b_id],
      createdAt: Number(r.created_at),
    }));
  }

  async hasMatch(userAId, userBId) {
    await this.init();
    const { rows } = await this.getPool().query(
      `SELECT 1 FROM matches
       WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)
       LIMIT 1`,
      [userAId, userBId],
    );
    return rows.length > 0;
  }

  async createMatch(id, userAId, userBId) {
    await this.init();
    const exists = await this.hasMatch(userAId, userBId);
    if (exists) return;
    await this.getPool().query(
      'INSERT INTO matches (id, user_a_id, user_b_id, created_at) VALUES ($1,$2,$3,$4)',
      [id, userAId, userBId, Date.now()],
    );
  }

  async removeMatch(userAId, userBId) {
    await this.init();
    const pool = this.getPool();
    await pool.query(
      `DELETE FROM matches
       WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)`,
      [userAId, userBId],
    );
    await pool.query(
      `DELETE FROM likes
       WHERE (from_user_id = $1 AND to_user_id = $2) OR (from_user_id = $2 AND to_user_id = $1)`,
      [userAId, userBId],
    );
    await pool.query(
      `UPDATE conversations SET is_mutual_match = FALSE
       WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)`,
      [userAId, userBId],
    );
  }

  async _hydrateConversations(convRows) {
    if (convRows.length === 0) return [];
    const ids = convRows.map((c) => c.id);
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const { rows: msgRows } = await this.getPool().query(
      `SELECT * FROM messages
       WHERE conversation_id = ANY($1::text[])
         AND created_at >= $2
         AND (expires_at IS NULL OR expires_at > $3)
       ORDER BY created_at ASC`,
      [ids, threeDaysAgo, Date.now()],
    );
    const byConv = new Map();
    for (const m of msgRows) {
      if (!byConv.has(m.conversation_id)) byConv.set(m.conversation_id, []);
      byConv.get(m.conversation_id).push(m);
    }
    return convRows.map((c) => mapConversationRow(c, byConv.get(c.id) || []));
  }

  async getConversationsForUser(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM conversations WHERE user_a_id = $1 OR user_b_id = $1 ORDER BY created_at DESC',
      [userId],
    );
    return this._hydrateConversations(rows);
  }

  async getConversationById(id) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM conversations WHERE id = $1 LIMIT 1',
      [id],
    );
    if (!rows[0]) return null;
    const list = await this._hydrateConversations(rows);
    return list[0];
  }

  async findConversationBetween(userAId, userBId) {
    await this.init();
    const { rows } = await this.getPool().query(
      `SELECT * FROM conversations
       WHERE (user_a_id = $1 AND user_b_id = $2) OR (user_a_id = $2 AND user_b_id = $1)
       LIMIT 1`,
      [userAId, userBId],
    );
    if (!rows[0]) return null;
    const list = await this._hydrateConversations(rows);
    return list[0];
  }

  async createConversation(conv) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO conversations (id, user_a_id, user_b_id, is_mutual_match, initiated_by_user_id, unread_by, free_messages_sent_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        conv.id,
        conv.participantIds[0],
        conv.participantIds[1],
        Boolean(conv.isMutualMatch),
        conv.initiatedByUserId,
        JSON.stringify(conv.unreadBy || {}),
        JSON.stringify(conv.freeMessagesSentBy || {}),
        conv.createdAt || Date.now(),
      ],
    );
    return this.getConversationById(conv.id);
  }

  async markConversationMutualMatch(convId) {
    await this.init();
    await this.getPool().query(
      'UPDATE conversations SET is_mutual_match = TRUE WHERE id = $1',
      [convId],
    );
  }

  async appendMessage(convId, message, senderId, recipientId, incrementFreeCount) {
    await this.init();
    const pool = this.getPool();
    const conv = await this.getConversationById(convId);
    if (!conv) return null;

    const expiresAt = message.expiresAt || Number(message.createdAt || Date.now()) + 3 * 24 * 60 * 60 * 1000;
    await pool.query(
      `INSERT INTO messages (id, conversation_id, sender_id, text, timestamp_label, created_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        message.id,
        convId,
        message.senderId,
        message.text,
        message.timestampLabel,
        message.createdAt,
        expiresAt,
      ],
    );

    const nextUnread = { ...(conv.unreadBy || {}) };
    nextUnread[recipientId] = (nextUnread[recipientId] || 0) + 1;

    const nextFree = { ...(conv.freeMessagesSentBy || {}) };
    if (incrementFreeCount) {
      nextFree[senderId] = (nextFree[senderId] || 0) + 1;
    }

    await pool.query(
      'UPDATE conversations SET unread_by = $2, free_messages_sent_by = $3 WHERE id = $1',
      [convId, JSON.stringify(nextUnread), JSON.stringify(nextFree)],
    );

    return this.getConversationById(convId);
  }

  async markConversationRead(convId, userId) {
    await this.init();
    const conv = await this.getConversationById(convId);
    if (!conv) return false;
    const nextUnread = { ...(conv.unreadBy || {}), [userId]: 0 };
    await this.getPool().query(
      'UPDATE conversations SET unread_by = $2 WHERE id = $1',
      [convId, JSON.stringify(nextUnread)],
    );
    return true;
  }

  async getActiveStories(cutoffTs) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM stories WHERE created_at >= $1 ORDER BY created_at DESC',
      [cutoffTs],
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      imageUrl: r.image_url,
      caption: r.caption || '',
      createdAt: Number(r.created_at),
      expiresAt: r.expires_at ? Number(r.expires_at) : null,
      archiveExpiresAt: r.archive_expires_at ? Number(r.archive_expires_at) : null,
      expiryNotified: Boolean(r.expiry_notified),
      viewedBy: Array.isArray(r.viewed_by) ? r.viewed_by : [],
    }));
  }

  async createStory(story) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO stories (id, user_id, image_url, caption, created_at, expires_at, archive_expires_at, expiry_notified, viewed_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        story.id,
        story.userId,
        story.imageUrl,
        story.caption || '',
        story.createdAt,
        story.expiresAt || null,
        story.archiveExpiresAt || null,
        Boolean(story.expiryNotified),
        JSON.stringify(story.viewedBy || []),
      ],
    );
    return story;
  }

  async deleteStory(storyId) {
    await this.init();
    const { rowCount } = await this.getPool().query('DELETE FROM stories WHERE id = $1', [storyId]);
    return rowCount > 0;
  }

  async markStoryExpiryNotified(storyId) {
    await this.init();
    await this.getPool().query('UPDATE stories SET expiry_notified = TRUE WHERE id = $1', [storyId]);
  }

  async markStoryViewed(storyId, userId) {
    await this.init();
    const pool = this.getPool();
    const { rows } = await pool.query('SELECT viewed_by FROM stories WHERE id = $1', [
      storyId,
    ]);
    if (!rows[0]) return false;
    const viewedBy = Array.isArray(rows[0].viewed_by) ? rows[0].viewed_by : [];
    if (!viewedBy.includes(userId)) {
      viewedBy.push(userId);
      await pool.query('UPDATE stories SET viewed_by = $2 WHERE id = $1', [
        storyId,
        JSON.stringify(viewedBy),
      ]);
    }
    return true;
  }

  async getHangouts() {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM hangouts ORDER BY created_at DESC',
    );
    return rows.map(mapHangoutRow);
  }

  async getHangoutById(id) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM hangouts WHERE id = $1 LIMIT 1',
      [id],
    );
    return mapHangoutRow(rows[0]);
  }

  async createHangout(h) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO hangouts (id, host_id, distance_km, date_label, time_label, location, category, title, description, cover_image_url, max_people, interested_user_ids, join_requests, expires_at, archive_expires_at, expiry_notified, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        h.id,
        h.hostId,
        h.distanceKm ?? 0.4,
        h.dateLabel,
        h.timeLabel,
        h.location,
        h.category,
        h.title,
        h.description,
        h.coverImageUrl || null,
        h.maxPeople,
        JSON.stringify(h.interestedUserIds || []),
        JSON.stringify(h.joinRequests || []),
        h.expiresAt || null,
        h.archiveExpiresAt || null,
        Boolean(h.expiryNotified),
        h.createdAt,
      ],
    );
    return this.getHangoutById(h.id);
  }

  async deleteHangout(id) {
    await this.init();
    const { rowCount } = await this.getPool().query('DELETE FROM hangouts WHERE id = $1', [id]);
    return rowCount > 0;
  }

  async markHangoutExpiryNotified(id) {
    await this.init();
    await this.getPool().query('UPDATE hangouts SET expiry_notified = TRUE WHERE id = $1', [id]);
  }

  async updateHangout(id, patch) {
    await this.init();
    const existing = await this.getHangoutById(id);
    if (!existing) return null;
    const merged = { ...existing, ...patch };
    await this.getPool().query(
      'UPDATE hangouts SET interested_user_ids = $2, join_requests = $3 WHERE id = $1',
      [
        id,
        JSON.stringify(merged.interestedUserIds || []),
        JSON.stringify(merged.joinRequests || []),
      ],
    );
    return this.getHangoutById(id);
  }

  async getBlockedIdsBy(blockerId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT blocked_id FROM blocks WHERE blocker_id = $1',
      [blockerId],
    );
    return rows.map((r) => r.blocked_id);
  }

  async isBlockedBetween(userAId, userBId) {
    await this.init();
    const { rows } = await this.getPool().query(
      `SELECT 1 FROM blocks
       WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)
       LIMIT 1`,
      [userAId, userBId],
    );
    return rows.length > 0;
  }

  async addBlock(blockerId, blockedId) {
    await this.init();
    await this.getPool().query(
      'INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [blockerId, blockedId, Date.now()],
    );
  }

  async removeBlock(blockerId, blockedId) {
    await this.init();
    await this.getPool().query(
      'DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2',
      [blockerId, blockedId],
    );
  }

  async addReport(report) {
    await this.init();
    await this.getPool().query(
      'INSERT INTO reports (id, reporter_id, target_user_id, reason, details, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [
        report.id,
        report.reporterId,
        report.targetUserId,
        report.reason,
        report.details || '',
        report.createdAt,
      ],
    );
  }

  async saveMedia({ id, userId, mimeType, buffer }) {
    await this.init();
    await this.getPool().query(
      'INSERT INTO media_uploads (id, user_id, mime_type, data, created_at) VALUES ($1,$2,$3,$4,$5)',
      [id, userId, mimeType, buffer, Date.now()],
    );
  }

  async getMedia(id) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT id, mime_type, data FROM media_uploads WHERE id = $1 LIMIT 1',
      [id],
    );
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      mimeType: rows[0].mime_type,
      data: rows[0].data,
    };
  }

  async saveDeviceToken({ userId, token, platform = 'android' }) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO device_tokens (token, user_id, platform, updated_at)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = EXCLUDED.updated_at`,
      [token, userId, platform, Date.now()],
    );
  }

  async removeDeviceToken(token) {
    await this.init();
    await this.getPool().query('DELETE FROM device_tokens WHERE token = $1', [token]);
  }

  async getDeviceTokensForUser(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT token, user_id, platform, updated_at FROM device_tokens WHERE user_id = $1',
      [userId],
    );
    return rows.map((r) => ({
      token: r.token,
      userId: r.user_id,
      platform: r.platform,
      updatedAt: Number(r.updated_at),
    }));
  }

  async saveVerificationSession(entry) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO verification_sessions (
        id, user_id, nonce, status,
        account_verification_status, active_liveness_status, passive_pad_status, admin_decision_status, decision_source,
        challenges, active_challenge_results, pad_result,
        confidence_score, active_tracking_score, confidence_breakdown,
        risk_indicators, suspicious_indicators, capture_quality_warnings, failed_reason,
        retry_count, manual_review_status, nonce_consumed,
        evidence_frames, telemetry_summary, decision_comment, decided_by, decided_at,
        retention_reason, retention_until, retention_by, retention_at,
        expires_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34)
      ON CONFLICT (id) DO UPDATE SET
        nonce = EXCLUDED.nonce,
        status = EXCLUDED.status,
        account_verification_status = EXCLUDED.account_verification_status,
        active_liveness_status = EXCLUDED.active_liveness_status,
        passive_pad_status = EXCLUDED.passive_pad_status,
        admin_decision_status = EXCLUDED.admin_decision_status,
        decision_source = EXCLUDED.decision_source,
        challenges = EXCLUDED.challenges,
        active_challenge_results = EXCLUDED.active_challenge_results,
        pad_result = EXCLUDED.pad_result,
        confidence_score = EXCLUDED.confidence_score,
        active_tracking_score = EXCLUDED.active_tracking_score,
        confidence_breakdown = EXCLUDED.confidence_breakdown,
        risk_indicators = EXCLUDED.risk_indicators,
        suspicious_indicators = EXCLUDED.suspicious_indicators,
        capture_quality_warnings = EXCLUDED.capture_quality_warnings,
        failed_reason = EXCLUDED.failed_reason,
        retry_count = EXCLUDED.retry_count,
        manual_review_status = EXCLUDED.manual_review_status,
        nonce_consumed = EXCLUDED.nonce_consumed,
        evidence_frames = EXCLUDED.evidence_frames,
        telemetry_summary = EXCLUDED.telemetry_summary,
        decision_comment = EXCLUDED.decision_comment,
        decided_by = EXCLUDED.decided_by,
        decided_at = EXCLUDED.decided_at,
        retention_reason = EXCLUDED.retention_reason,
        retention_until = EXCLUDED.retention_until,
        retention_by = EXCLUDED.retention_by,
        retention_at = EXCLUDED.retention_at,
        expires_at = EXCLUDED.expires_at,
        updated_at = EXCLUDED.updated_at`,
      [
        entry.id,
        entry.userId,
        entry.nonce,
        entry.status,
        entry.accountVerificationStatus || null,
        entry.activeLivenessStatus || null,
        entry.passivePadStatus || null,
        entry.adminDecisionStatus || null,
        entry.decisionSource || null,
        JSON.stringify(entry.challenges || []),
        JSON.stringify(entry.activeChallengeResults || []),
        entry.padResult ? JSON.stringify(entry.padResult) : null,
        entry.confidenceScore !== null && entry.confidenceScore !== undefined
          ? Number(entry.confidenceScore)
          : null,
        entry.activeTrackingScore !== null && entry.activeTrackingScore !== undefined
          ? Number(entry.activeTrackingScore)
          : null,
        entry.confidenceBreakdown ? JSON.stringify(entry.confidenceBreakdown) : null,
        JSON.stringify(entry.riskIndicators || []),
        JSON.stringify(entry.suspiciousIndicators || []),
        JSON.stringify(entry.captureQualityWarnings || []),
        entry.failedReason || null,
        Number(entry.retryCount || 0),
        entry.manualReviewStatus || 'none',
        Boolean(entry.nonceConsumed),
        JSON.stringify(entry.evidenceFrames || []),
        entry.telemetrySummary ? JSON.stringify(entry.telemetrySummary) : null,
        entry.decisionComment || null,
        entry.decidedBy || null,
        entry.decidedAt || null,
        entry.retentionReason || null,
        entry.retentionUntil || null,
        entry.retentionBy || null,
        entry.retentionAt || null,
        entry.expiresAt,
        entry.createdAt,
        entry.updatedAt,
      ],
    );
    return entry;
  }

  async getVerificationSession(id) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM verification_sessions WHERE id = $1',
      [id],
    );
    return rows[0] ? mapVerificationRow(rows[0]) : null;
  }

  async listVerificationSessions(limit = 1000) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM verification_sessions ORDER BY updated_at DESC LIMIT $1',
      [Math.min(5000, Math.max(1, Number(limit) || 1000))],
    );
    return rows.map(mapVerificationRow);
  }

  async getUserNotificationLastSeen(userId) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT last_seen_at FROM user_notification_state WHERE user_id = $1',
      [userId],
    );
    return Number(rows[0]?.last_seen_at || 0);
  }

  async markNotificationsSeen(userId, ts = Date.now()) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO user_notification_state (user_id, last_seen_at)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET last_seen_at = GREATEST(user_notification_state.last_seen_at, EXCLUDED.last_seen_at)`,
      [userId, ts],
    );
    return ts;
  }

  async purgeExpiredContent() {
    await this.init();
    const now = Date.now();
    const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
    const pool = this.getPool();
    await pool.query(
      'DELETE FROM messages WHERE (expires_at IS NOT NULL AND expires_at <= $1) OR created_at < $2',
      [now, threeDaysAgo],
    );
    await pool.query(
      'DELETE FROM stories WHERE (archive_expires_at IS NOT NULL AND archive_expires_at <= $1) OR created_at < $2',
      [now, now - 5 * 24 * 60 * 60 * 1000],
    );
    await pool.query(
      'DELETE FROM hangouts WHERE archive_expires_at IS NOT NULL AND archive_expires_at <= $1',
      [now],
    );
  }

  async appendVerificationAuditLog(log) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO verification_audit_logs (
        id, verification_id, user_id, actor_id, actor_role, action, reason, metadata, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        log.id,
        log.verificationId,
        log.userId,
        log.actorId,
        log.actorRole,
        log.action,
        log.reason || '',
        JSON.stringify(log.metadata || {}),
        log.createdAt,
      ],
    );
    return log;
  }

  async listVerificationAuditLogs(verificationId) {
    await this.init();
    const { rows } = verificationId
      ? await this.getPool().query(
          'SELECT * FROM verification_audit_logs WHERE verification_id = $1 ORDER BY created_at DESC',
          [verificationId],
        )
      : await this.getPool().query(
          'SELECT * FROM verification_audit_logs ORDER BY created_at DESC LIMIT 300',
        );
    return rows.map((r) => ({
      id: r.id,
      verificationId: r.verification_id,
      userId: r.user_id,
      actorId: r.actor_id,
      actorRole: r.actor_role,
      action: r.action,
      reason: r.reason,
      metadata: r.metadata || {},
      createdAt: Number(r.created_at),
    }));
  }

  async listNearbyUsers(meId, { maxDistanceKm = 100, lat, lng } = {}) {
    await this.init();
    if (typeof lat === 'number' && typeof lng === 'number') {
      const { rows } = await this.getPool().query(
        `SELECT *,
          ROUND((ST_Distance(location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography) / 1000.0)::numeric, 1)::double precision AS computed_distance_km
         FROM users
         WHERE id <> $1
           AND (
             location IS NULL
             OR ST_DWithin(location, ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography, $4)
           )
         ORDER BY computed_distance_km ASC NULLS LAST`,
        [meId, lng, lat, maxDistanceKm * 1000],
      );
      return rows.map((r) => {
        const mapped = mapUserRow(r);
        if (typeof r.computed_distance_km === 'number') {
          mapped.distanceKm = r.computed_distance_km;
        }
        return mapped;
      });
    }

    const users = await this.listUsers();
    return users.filter(
      (u) => u.id !== meId && (u.distanceKm ?? 1.5) <= maxDistanceKm,
    );
  }
}

function mapVerificationRow(r) {
  return {
    id: r.id,
    userId: r.user_id,
    nonce: r.nonce,
    status: r.status,
    accountVerificationStatus: r.account_verification_status || null,
    activeLivenessStatus: r.active_liveness_status || null,
    passivePadStatus: r.passive_pad_status || null,
    adminDecisionStatus: r.admin_decision_status || null,
    decisionSource: r.decision_source || null,
    challenges: Array.isArray(r.challenges) ? r.challenges : [],
    activeChallengeResults: Array.isArray(r.active_challenge_results)
      ? r.active_challenge_results
      : [],
    padResult: r.pad_result || null,
    confidenceScore:
      r.confidence_score !== null && r.confidence_score !== undefined
        ? Number(r.confidence_score)
        : null,
    activeTrackingScore:
      r.active_tracking_score !== null && r.active_tracking_score !== undefined
        ? Number(r.active_tracking_score)
        : null,
    confidenceBreakdown: r.confidence_breakdown || null,
    riskIndicators: Array.isArray(r.risk_indicators) ? r.risk_indicators : [],
    suspiciousIndicators: Array.isArray(r.suspicious_indicators)
      ? r.suspicious_indicators
      : [],
    captureQualityWarnings: Array.isArray(r.capture_quality_warnings)
      ? r.capture_quality_warnings
      : [],
    failedReason: r.failed_reason || null,
    retryCount: Number(r.retry_count || 0),
    manualReviewStatus: r.manual_review_status || 'none',
    nonceConsumed: Boolean(r.nonce_consumed),
    evidenceFrames: Array.isArray(r.evidence_frames) ? r.evidence_frames : [],
    telemetrySummary: r.telemetry_summary || null,
    decisionComment: r.decision_comment || null,
    decidedBy: r.decided_by || null,
    decidedAt: r.decided_at ? Number(r.decided_at) : null,
    retentionReason: r.retention_reason || null,
    retentionUntil: r.retention_until ? Number(r.retention_until) : null,
    retentionBy: r.retention_by || null,
    retentionAt: r.retention_at ? Number(r.retention_at) : null,
    expiresAt: Number(r.expires_at),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

module.exports = { PgStore };

