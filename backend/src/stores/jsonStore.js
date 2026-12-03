const fs = require('node:fs');
const path = require('node:path');
const { createInitialSeed } = require('../seed');

const DEFAULT_DB_PATH = path.join(__dirname, '..', '..', 'data', 'db.json');

function getDbPath() {
  return process.env.DB_FILE || DEFAULT_DB_PATH;
}

function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

class JsonStore {
  constructor() {
    this.db = null;
    this.mediaMap = new Map();
  }

  _ensureCollections(db) {
    db.deviceTokens = db.deviceTokens || [];
    db.verificationSessions = db.verificationSessions || [];
    db.verificationAuditLogs = db.verificationAuditLogs || [];
    db.biometricEvidenceFrames = db.biometricEvidenceFrames || [];
    db.userNotificationState = db.userNotificationState || {};
    return db;
  }

  async ping() {
    this._load();
  }

  _load() {
    if (this.db) return this._ensureCollections(this.db);
    const dbPath = getDbPath();
    ensureDir(dbPath);
    if (fs.existsSync(dbPath)) {
      this.db = this._ensureCollections(JSON.parse(fs.readFileSync(dbPath, 'utf8')));
      return this.db;
    }
    this.db = this._ensureCollections(createInitialSeed());
    this._save();
    return this.db;
  }

  _save() {
    if (!this.db) return;
    const dbPath = getDbPath();
    ensureDir(dbPath);
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
  }

  async init() {
    this._load();
  }

  async resetForTests() {
    this.db = createInitialSeed();
    this.mediaMap.clear();
    this._save();
  }

  async close() {
    // No persistent socket to close
  }

  async saveOtp(key, entry) {
    const db = this._load();
    db.otps[key] = { ...entry, failedAttempts: entry.failedAttempts || 0 };
    this._save();
  }

  async getOtp(key) {
    const db = this._load();
    const entry = db.otps[key] || null;
    if (!entry) return null;
    if (Number(entry.expiresAt || 0) < Date.now()) {
      delete db.otps[key];
      this._save();
      return null;
    }
    return entry;
  }

  async incrementOtpFailure(key) {
    const db = this._load();
    if (!db.otps[key]) return 0;
    db.otps[key].failedAttempts = Number(db.otps[key].failedAttempts || 0) + 1;
    this._save();
    return db.otps[key].failedAttempts;
  }

  async deleteOtp(key) {
    const db = this._load();
    delete db.otps[key];
    this._save();
  }

  async getUserById(id) {
    const db = this._load();
    return db.users.find((u) => u.id === id) || null;
  }

  async findUserByContact(provider, contact) {
    const db = this._load();
    return (
      db.users.find((u) =>
        provider === 'phone' ? u.phone === contact : u.email === contact,
      ) || null
    );
  }

  async listUsers() {
    return [...this._load().users];
  }

  async createUser(user) {
    const db = this._load();
    db.users.push(user);
    this._save();
    return user;
  }

  async updateUser(id, patch) {
    const db = this._load();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    db.users[idx] = { ...db.users[idx], ...patch };
    this._save();
    return db.users[idx];
  }

  async deleteUserCascade(id) {
    const db = this._load();
    db.users = db.users.filter((u) => u.id !== id);
    db.likes = db.likes.filter((l) => l.fromUserId !== id && l.toUserId !== id);
    db.passes = db.passes.filter((p) => p.fromUserId !== id && p.toUserId !== id);
    db.matches = db.matches.filter((m) => !m.userIds.includes(id));
    db.conversations = db.conversations.filter((c) => !c.participantIds.includes(id));
    db.stories = db.stories.filter((s) => s.userId !== id);
    db.hangouts = db.hangouts.filter((h) => h.hostId !== id);
    db.blocks = db.blocks.filter((b) => b.blockerId !== id && b.blockedId !== id);
    db.reports = (db.reports || []).filter((r) => r.reporterId !== id && r.targetUserId !== id);
    db.deviceTokens = (db.deviceTokens || []).filter((t) => t.userId !== id);
    db.verificationSessions = (db.verificationSessions || []).filter((v) => v.userId !== id);
    db.verificationAuditLogs = (db.verificationAuditLogs || []).filter((l) => l.userId !== id);
    db.biometricEvidenceFrames = (db.biometricEvidenceFrames || []).filter((f) => f.userId !== id);
    db.inAppNotifications = (db.inAppNotifications || []).filter((n) => n.userId !== id);
    db.userWarnings = (db.userWarnings || []).filter((w) => w.userId !== id);
    if (db.userNotificationState) delete db.userNotificationState[id];
    for (const [k, v] of this.mediaMap.entries()) {
      if (v.userId === id) this.mediaMap.delete(k);
    }
    this._save();
  }

  async addLike(fromUserId, toUserId) {
    const db = this._load();
    const exists = db.likes.some(
      (l) => l.fromUserId === fromUserId && l.toUserId === toUserId,
    );
    if (!exists) {
      db.likes.push({ fromUserId, toUserId, createdAt: Date.now() });
      this._save();
    }
  }

  async removeLike(fromUserId, toUserId) {
    const db = this._load();
    db.likes = db.likes.filter(
      (l) => !(l.fromUserId === fromUserId && l.toUserId === toUserId),
    );
    this._save();
  }

  async hasLike(fromUserId, toUserId) {
    const db = this._load();
    return db.likes.some(
      (l) => l.fromUserId === fromUserId && l.toUserId === toUserId,
    );
  }

  async getLikesFrom(userId) {
    const db = this._load();
    return db.likes.filter((l) => l.fromUserId === userId).map((l) => l.toUserId);
  }

  async getLikesTo(userId) {
    const db = this._load();
    return db.likes.filter((l) => l.toUserId === userId);
  }

  async addPass(fromUserId, toUserId) {
    const db = this._load();
    db.passes = db.passes.filter(
      (p) => !(p.fromUserId === fromUserId && p.toUserId === toUserId),
    );
    db.passes.push({ fromUserId, toUserId, createdAt: Date.now() });
    this._save();
  }

  async removePass(fromUserId, toUserId) {
    const db = this._load();
    db.passes = db.passes.filter(
      (p) => !(p.fromUserId === fromUserId && p.toUserId === toUserId),
    );
    this._save();
  }

  async getPassedIds(userId) {
    const db = this._load();
    return db.passes.filter((p) => p.fromUserId === userId).map((p) => p.toUserId);
  }

  async hasAnyPass(userId) {
    const db = this._load();
    return db.passes.some((p) => p.fromUserId === userId);
  }

  async popLastPass(userId) {
    const db = this._load();
    for (let i = db.passes.length - 1; i >= 0; i--) {
      if (db.passes[i].fromUserId === userId) {
        const [removed] = db.passes.splice(i, 1);
        this._save();
        return { toUserId: removed.toUserId };
      }
    }
    return null;
  }

  async getMatchesForUser(userId) {
    const db = this._load();
    return db.matches.filter((m) => m.userIds.includes(userId));
  }

  async hasMatch(userAId, userBId) {
    const db = this._load();
    return db.matches.some(
      (m) => m.userIds.includes(userAId) && m.userIds.includes(userBId),
    );
  }

  async removeMatch(userAId, userBId) {
    const db = this._load();
    db.matches = db.matches.filter(
      (m) => !(m.userIds.includes(userAId) && m.userIds.includes(userBId)),
    );
    db.likes = db.likes.filter(
      (l) =>
        !(
          (l.fromUserId === userAId && l.toUserId === userBId) ||
          (l.fromUserId === userBId && l.toUserId === userAId)
        ),
    );
    db.conversations = db.conversations.map((c) =>
      c.participantIds.includes(userAId) && c.participantIds.includes(userBId)
        ? { ...c, isMutualMatch: false }
        : c,
    );
    this._save();
  }

  async createMatch(id, userAId, userBId) {
    const db = this._load();
    if (await this.hasMatch(userAId, userBId)) return;
    db.matches.push({ id, userIds: [userAId, userBId], createdAt: Date.now() });
    this._save();
  }

  _pruneConvMessages(conv) {
    if (!conv) return null;
    const now = Date.now();
    const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
    return {
      ...conv,
      messages: (conv.messages || []).filter(
        (m) => Number(m.createdAt || 0) >= threeDaysAgo && (!m.expiresAt || m.expiresAt > now),
      ),
    };
  }

  async getConversationsForUser(userId) {
    const db = this._load();
    return db.conversations
      .filter((c) => c.participantIds.includes(userId))
      .map((c) => this._pruneConvMessages(c));
  }

  async getConversationById(id) {
    const db = this._load();
    const c = db.conversations.find((c) => c.id === id) || null;
    return this._pruneConvMessages(c);
  }

  async findConversationBetween(userAId, userBId) {
    const db = this._load();
    const c =
      db.conversations.find(
        (conv) =>
          conv.participantIds.includes(userAId) && conv.participantIds.includes(userBId),
      ) || null;
    return this._pruneConvMessages(c);
  }

  async createConversation(conv) {
    const db = this._load();
    db.conversations.unshift(conv);
    this._save();
    return conv;
  }

  async markConversationMutualMatch(convId) {
    const db = this._load();
    const conv = db.conversations.find((c) => c.id === convId);
    if (conv) {
      conv.isMutualMatch = true;
      this._save();
    }
  }

  async appendMessage(convId, message, senderId, recipientId, incrementFreeCount) {
    const db = this._load();
    const conv = db.conversations.find((c) => c.id === convId);
    if (!conv) return null;
    const msgWithExpiry = {
      ...message,
      expiresAt: message.expiresAt || Number(message.createdAt || Date.now()) + 3 * 24 * 60 * 60 * 1000,
    };
    conv.messages.push(msgWithExpiry);
    if (incrementFreeCount) {
      conv.freeMessagesSentBy = conv.freeMessagesSentBy || {};
      conv.freeMessagesSentBy[senderId] = (conv.freeMessagesSentBy[senderId] || 0) + 1;
    }
    conv.unreadBy = conv.unreadBy || {};
    conv.unreadBy[recipientId] = (conv.unreadBy[recipientId] || 0) + 1;
    this._save();
    return this._pruneConvMessages(conv);
  }

  async markConversationRead(convId, userId) {
    const db = this._load();
    const conv = db.conversations.find((c) => c.id === convId);
    if (!conv) return false;
    conv.unreadBy = conv.unreadBy || {};
    conv.unreadBy[userId] = 0;
    this._save();
    return true;
  }

  async getActiveStories(cutoffTs) {
    const db = this._load();
    return db.stories.filter((s) => s.createdAt >= cutoffTs);
  }

  async createStory(story) {
    const db = this._load();
    db.stories.unshift(story);
    this._save();
    return story;
  }

  async markStoryViewed(storyId, userId) {
    const db = this._load();
    const story = db.stories.find((s) => s.id === storyId);
    if (!story) return false;
    story.viewedBy = story.viewedBy || [];
    if (!story.viewedBy.includes(userId)) {
      story.viewedBy.push(userId);
      this._save();
    }
    return true;
  }

  async deleteStory(storyId) {
    const db = this._load();
    const before = db.stories.length;
    db.stories = db.stories.filter((s) => s.id !== storyId);
    if (db.stories.length !== before) {
      this._save();
      return true;
    }
    return false;
  }

  async markStoryExpiryNotified(storyId) {
    const db = this._load();
    const s = db.stories.find((item) => item.id === storyId);
    if (s) {
      s.expiryNotified = true;
      this._save();
    }
  }

  async getHangouts() {
    return [...this._load().hangouts];
  }

  async getHangoutById(id) {
    return this._load().hangouts.find((h) => h.id === id) || null;
  }

  async createHangout(hangout) {
    const db = this._load();
    db.hangouts.unshift(hangout);
    this._save();
    return hangout;
  }

  async deleteHangout(id) {
    const db = this._load();
    const before = db.hangouts.length;
    db.hangouts = db.hangouts.filter((h) => h.id !== id);
    if (db.hangouts.length !== before) {
      this._save();
      return true;
    }
    return false;
  }

  async markHangoutExpiryNotified(id) {
    const db = this._load();
    const h = db.hangouts.find((item) => item.id === id);
    if (h) {
      h.expiryNotified = true;
      this._save();
    }
  }

  async updateHangout(id, patch) {
    const db = this._load();
    const idx = db.hangouts.findIndex((h) => h.id === id);
    if (idx === -1) return null;
    db.hangouts[idx] = { ...db.hangouts[idx], ...patch };
    this._save();
    return db.hangouts[idx];
  }

  async getBlockedIdsBy(blockerId) {
    const db = this._load();
    return db.blocks
      .filter((b) => b.blockerId === blockerId)
      .map((b) => b.blockedId);
  }

  async isBlockedBetween(userAId, userBId) {
    const db = this._load();
    return db.blocks.some(
      (b) =>
        (b.blockerId === userAId && b.blockedId === userBId) ||
        (b.blockerId === userBId && b.blockedId === userAId),
    );
  }

  async addBlock(blockerId, blockedId) {
    const db = this._load();
    const exists = db.blocks.some(
      (b) => b.blockerId === blockerId && b.blockedId === blockedId,
    );
    if (!exists) {
      db.blocks.push({ blockerId, blockedId, createdAt: Date.now() });
      this._save();
    }
  }

  async removeBlock(blockerId, blockedId) {
    const db = this._load();
    db.blocks = db.blocks.filter(
      (b) => !(b.blockerId === blockerId && b.blockedId === blockedId),
    );
    this._save();
  }

  async addReport(report) {
    const db = this._load();
    db.reports.push(report);
    this._save();
  }

  async saveMedia({ id, userId, mimeType, buffer }) {
    this.mediaMap.set(id, { id, userId, mimeType, data: buffer });
  }

  async getMedia(id) {
    return this.mediaMap.get(id) || null;
  }

  async getUserNotificationLastSeen(userId) {
    const db = this._load();
    return Number((db.userNotificationState && db.userNotificationState[userId]) || 0);
  }

  async markNotificationsSeen(userId, ts = Date.now()) {
    const db = this._load();
    db.userNotificationState = db.userNotificationState || {};
    db.userNotificationState[userId] = Math.max(
      Number(db.userNotificationState[userId] || 0),
      ts,
    );
    this._save();
    return db.userNotificationState[userId];
  }

  async purgeExpiredContent() {
    const db = this._load();
    const now = Date.now();
    const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
    let changed = false;
    for (const conv of db.conversations || []) {
      const before = conv.messages.length;
      conv.messages = conv.messages.filter(
        (m) => Number(m.createdAt || 0) >= threeDaysAgo && (!m.expiresAt || m.expiresAt > now),
      );
      if (conv.messages.length !== before) changed = true;
    }
    const beforeStories = (db.stories || []).length;
    db.stories = (db.stories || []).filter(
      (s) => (!s.archiveExpiresAt || s.archiveExpiresAt > now) && Number(s.createdAt || 0) >= now - 5 * 24 * 60 * 60 * 1000,
    );
    if (db.stories.length !== beforeStories) changed = true;

    const beforeHangouts = (db.hangouts || []).length;
    db.hangouts = (db.hangouts || []).filter(
      (h) => !h.archiveExpiresAt || h.archiveExpiresAt > now,
    );
    if (db.hangouts.length !== beforeHangouts) changed = true;

    if (changed) this._save();
  }

  async saveDeviceToken({ userId, token, platform = 'android' }) {
    const db = this._load();
    db.deviceTokens = (db.deviceTokens || []).filter((t) => t.token !== token);
    db.deviceTokens.push({ userId, token, platform, updatedAt: Date.now() });
    this._save();
  }

  async removeDeviceToken(token) {
    const db = this._load();
    db.deviceTokens = (db.deviceTokens || []).filter((t) => t.token !== token);
    this._save();
  }

  async getDeviceTokensForUser(userId) {
    const db = this._load();
    return (db.deviceTokens || []).filter((t) => t.userId === userId);
  }

  async saveVerificationSession(entry) {
    const db = this._load();
    db.verificationSessions = (db.verificationSessions || []).filter(
      (s) => s.id !== entry.id,
    );
    db.verificationSessions.unshift(entry);
    this._save();
    return entry;
  }

  async getVerificationSession(id) {
    const db = this._load();
    return (db.verificationSessions || []).find((s) => s.id === id) || null;
  }

  async listVerificationSessions() {
    const db = this._load();
    return [...(db.verificationSessions || [])].sort(
      (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt),
    );
  }

  async appendVerificationAuditLog(log) {
    const db = this._load();
    db.verificationAuditLogs = db.verificationAuditLogs || [];
    db.verificationAuditLogs.unshift(log);
    this._save();
    return log;
  }

  async listVerificationAuditLogs(verificationId) {
    const db = this._load();
    const logs = db.verificationAuditLogs || [];
    return verificationId
      ? logs.filter((l) => l.verificationId === verificationId)
      : logs;
  }

  async listNearbyUsers(meId, { maxDistanceKm = 100, lat, lng } = {}) {
    const users = await this.listUsers();
    return users
      .filter((u) => u.id !== meId)
      .map((u) => {
        if (
          typeof lat === 'number' &&
          typeof lng === 'number' &&
          typeof u.latitude === 'number' &&
          typeof u.longitude === 'number'
        ) {
          const dist = haversineKm(lat, lng, u.latitude, u.longitude);
          return { ...u, distanceKm: Math.round(dist * 10) / 10 };
        }
        return u;
      })
      .filter((u) => (u.distanceKm ?? 1.5) <= maxDistanceKm);
  }
}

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

module.exports = { JsonStore };

