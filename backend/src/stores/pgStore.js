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

  return new Pool({
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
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
    gender: r.gender || 'Woman',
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

  async saveOtp(key, entry) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO otps (contact_key, code, provider, contact, expires_at)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (contact_key) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at`,
      [key, entry.code, entry.provider, entry.contact, entry.expiresAt],
    );
  }

  async getOtp(key) {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM otps WHERE contact_key = $1',
      [key],
    );
    if (!rows[0]) return null;
    return {
      code: rows[0].code,
      provider: rows[0].provider,
      contact: rows[0].contact,
      expiresAt: Number(rows[0].expires_at),
    };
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
        city, neighborhood, latitude, longitude, location, gender, bio, open_to, interests, profession, education, height,
        dietary, lifestyle, photos, is_verified, distance_km, is_online, safety_settings, created_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,ST_SetSRID(ST_MakePoint($13, $12), 4326)::geography,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28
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
        u.gender || 'Woman',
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
        gender=$12, bio=$13, open_to=$14, interests=$15, profession=$16,
        education=$17, height=$18, dietary=$19, lifestyle=$20, photos=$21, is_verified=$22,
        is_online=$23, safety_settings=$24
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
        merged.gender || 'Woman',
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
      ],
    );
    return this.getUserById(id);
  }

  async deleteUserCascade(id) {
    await this.init();
    const pool = this.getPool();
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
    const { rows: msgRows } = await this.getPool().query(
      'SELECT * FROM messages WHERE conversation_id = ANY($1::text[]) ORDER BY created_at ASC',
      [ids],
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

    await pool.query(
      `INSERT INTO messages (id, conversation_id, sender_id, text, timestamp_label, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        message.id,
        convId,
        message.senderId,
        message.text,
        message.timestampLabel,
        message.createdAt,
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
      viewedBy: Array.isArray(r.viewed_by) ? r.viewed_by : [],
    }));
  }

  async createStory(story) {
    await this.init();
    await this.getPool().query(
      `INSERT INTO stories (id, user_id, image_url, caption, created_at, viewed_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        story.id,
        story.userId,
        story.imageUrl,
        story.caption || '',
        story.createdAt,
        JSON.stringify(story.viewedBy || []),
      ],
    );
    return story;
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
      `INSERT INTO hangouts (id, host_id, distance_km, date_label, time_label, location, category, title, description, cover_image_url, max_people, interested_user_ids, join_requests, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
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
        h.createdAt,
      ],
    );
    return this.getHangoutById(h.id);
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
        id, user_id, nonce, status, challenges, active_challenge_results, pad_result,
        confidence_score, risk_indicators, suspicious_indicators, failed_reason,
        retry_count, manual_review_status, nonce_consumed, expires_at, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      ON CONFLICT (id) DO UPDATE SET
        nonce = EXCLUDED.nonce,
        status = EXCLUDED.status,
        challenges = EXCLUDED.challenges,
        active_challenge_results = EXCLUDED.active_challenge_results,
        pad_result = EXCLUDED.pad_result,
        confidence_score = EXCLUDED.confidence_score,
        risk_indicators = EXCLUDED.risk_indicators,
        suspicious_indicators = EXCLUDED.suspicious_indicators,
        failed_reason = EXCLUDED.failed_reason,
        retry_count = EXCLUDED.retry_count,
        manual_review_status = EXCLUDED.manual_review_status,
        nonce_consumed = EXCLUDED.nonce_consumed,
        expires_at = EXCLUDED.expires_at,
        updated_at = EXCLUDED.updated_at`,
      [
        entry.id,
        entry.userId,
        entry.nonce,
        entry.status,
        JSON.stringify(entry.challenges || []),
        JSON.stringify(entry.activeChallengeResults || []),
        entry.padResult ? JSON.stringify(entry.padResult) : null,
        Number(entry.confidenceScore || 0),
        JSON.stringify(entry.riskIndicators || []),
        JSON.stringify(entry.suspiciousIndicators || []),
        entry.failedReason || null,
        Number(entry.retryCount || 0),
        entry.manualReviewStatus || 'none',
        Boolean(entry.nonceConsumed),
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

  async listVerificationSessions() {
    await this.init();
    const { rows } = await this.getPool().query(
      'SELECT * FROM verification_sessions ORDER BY updated_at DESC LIMIT 200',
    );
    return rows.map(mapVerificationRow);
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
    challenges: Array.isArray(r.challenges) ? r.challenges : [],
    activeChallengeResults: Array.isArray(r.active_challenge_results)
      ? r.active_challenge_results
      : [],
    padResult: r.pad_result || null,
    confidenceScore: Number(r.confidence_score || 0),
    riskIndicators: Array.isArray(r.risk_indicators) ? r.risk_indicators : [],
    suspiciousIndicators: Array.isArray(r.suspicious_indicators)
      ? r.suspicious_indicators
      : [],
    failedReason: r.failed_reason || null,
    retryCount: Number(r.retry_count || 0),
    manualReviewStatus: r.manual_review_status || 'none',
    nonceConsumed: Boolean(r.nonce_consumed),
    expiresAt: Number(r.expires_at),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

module.exports = { PgStore };

