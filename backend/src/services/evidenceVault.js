const crypto = require('node:crypto');
const { getStore, isUsingPostgres } = require('../db');

const MAX_FRAME_BYTES = 1.5 * 1024 * 1024; // 1.5 MB max per verification snapshot
const DEFAULT_TEMP_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days temporary review window

function deriveEvidenceKey() {
  const raw =
    process.env.BIOMETRIC_EVIDENCE_KEY ||
    process.env.ADMIN_JWT_SECRET ||
    process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!raw || raw.length < 16)) {
    throw new Error('FATAL: BIOMETRIC_EVIDENCE_KEY must be set in production.');
  }
  const secret = raw || 'affordating-dev-evidence-key';
  return crypto.createHash('sha256').update(`affordating:bio:v1:${secret}`).digest();
}

function detectImageMagicMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function encryptEvidenceBuffer(plainBuffer) {
  const key = deriveEvidenceKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encryptedData = Buffer.concat([cipher.update(plainBuffer), cipher.final()]);
  const tag = cipher.getAuthTag();
  const sha256 = crypto.createHash('sha256').update(plainBuffer).digest('hex');
  return {
    cipherIv: iv.toString('hex'),
    cipherTag: tag.toString('hex'),
    encryptedData,
    sha256,
  };
}

function decryptEvidenceBuffer({ cipherIv, cipherTag, encryptedData }) {
  const key = deriveEvidenceKey();
  const iv = Buffer.from(cipherIv, 'hex');
  const tag = Buffer.from(cipherTag, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encryptedData), decipher.final()]);
}

function ensureJsonVault(store) {
  const db = store._load();
  db.biometricEvidenceFrames = db.biometricEvidenceFrames || [];
  return db;
}

async function storeEncryptedFrame({
  verificationId,
  userId,
  challengeStage,
  capturedAt,
  base64,
  qualityScore = 0,
  ttlMs = DEFAULT_TEMP_TTL_MS,
}) {
  const cleanB64 = String(base64 || '').replace(/^data:image\/[a-z+]+;base64,/i, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length < 32 || buffer.length > MAX_FRAME_BYTES) {
    throw new Error('Verification evidence frame size must be between 32 bytes and 1.5 MB.');
  }
  const detectedMime = detectImageMagicMime(buffer);
  if (!detectedMime) {
    throw new Error('Verification frame must be a valid JPEG, PNG, or WebP image.');
  }

  const { cipherIv, cipherTag, encryptedData, sha256 } = encryptEvidenceBuffer(buffer);
  const id = `evf_${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();
  const capTs = Number(capturedAt) || now;
  const expiresAt = now + ttlMs;

  const store = getStore();
  await store.init();

  if (isUsingPostgres()) {
    await store.getPool().query(
      `INSERT INTO biometric_evidence_frames (
        id, verification_id, user_id, challenge_stage, captured_at, mime_type,
        cipher_iv, cipher_tag, encrypted_data, sha256, quality_score,
        retained, expires_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,FALSE,$12)`,
      [
        id,
        verificationId,
        userId,
        String(challengeStage || 'UNKNOWN').slice(0, 64),
        capTs,
        detectedMime,
        cipherIv,
        cipherTag,
        encryptedData,
        sha256,
        Number(qualityScore || 0),
        expiresAt,
      ],
    );
  } else {
    const db = ensureJsonVault(store);
    db.biometricEvidenceFrames.push({
      id,
      verificationId,
      userId,
      challengeStage: String(challengeStage || 'UNKNOWN').slice(0, 64),
      capturedAt: capTs,
      mimeType: detectedMime,
      cipherIv,
      cipherTag,
      encryptedDataBase64: encryptedData.toString('base64'),
      sha256,
      qualityScore: Number(qualityScore || 0),
      retained: false,
      retentionReason: null,
      retentionBy: null,
      retainedAt: null,
      expiresAt,
      deletedAt: null,
    });
    store._save();
  }

  return {
    id,
    verificationId,
    challengeStage: String(challengeStage || 'UNKNOWN').slice(0, 64),
    capturedAt: capTs,
    mimeType: detectedMime,
    sha256,
    qualityScore: Number(qualityScore || 0),
    retained: false,
    expiresAt,
    deletedAt: null,
  };
}

async function listFrameMetadata(verificationId) {
  const store = getStore();
  await store.init();
  const now = Date.now();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      `SELECT id, verification_id, challenge_stage, captured_at, mime_type, sha256,
              quality_score, retained, retention_reason, retention_by, retained_at, expires_at, deleted_at
       FROM biometric_evidence_frames
       WHERE verification_id = $1
       ORDER BY captured_at ASC`,
      [verificationId],
    );
    return rows.map((r) => ({
      id: r.id,
      verificationId: r.verification_id,
      challengeStage: r.challenge_stage,
      capturedAt: Number(r.captured_at),
      mimeType: r.mime_type,
      sha256: r.sha256,
      qualityScore: Number(r.quality_score || 0),
      retained: Boolean(r.retained),
      retentionReason: r.retention_reason || null,
      retentionBy: r.retention_by || null,
      retainedAt: r.retained_at ? Number(r.retained_at) : null,
      expiresAt: Number(r.expires_at),
      deletedAt: r.deleted_at ? Number(r.deleted_at) : null,
      expired: Number(r.expires_at) <= now,
    }));
  }
  const db = ensureJsonVault(store);
  return db.biometricEvidenceFrames
    .filter((f) => f.verificationId === verificationId)
    .sort((a, b) => a.capturedAt - b.capturedAt)
    .map((f) => ({
      id: f.id,
      verificationId: f.verificationId,
      challengeStage: f.challengeStage,
      capturedAt: f.capturedAt,
      mimeType: f.mimeType,
      sha256: f.sha256,
      qualityScore: f.qualityScore,
      retained: Boolean(f.retained),
      retentionReason: f.retentionReason || null,
      retentionBy: f.retentionBy || null,
      retainedAt: f.retainedAt || null,
      expiresAt: f.expiresAt,
      deletedAt: f.deletedAt || null,
      expired: f.expiresAt <= now,
    }));
}

async function decryptFrameForAdmin(verificationId, frameId) {
  const store = getStore();
  await store.init();
  const now = Date.now();
  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      `SELECT * FROM biometric_evidence_frames
       WHERE id = $1 AND verification_id = $2 AND deleted_at IS NULL LIMIT 1`,
      [frameId, verificationId],
    );
    const r = rows[0];
    if (!r || Number(r.expires_at) <= now) return null;
    const buffer = decryptEvidenceBuffer({
      cipherIv: r.cipher_iv,
      cipherTag: r.cipher_tag,
      encryptedData: r.encrypted_data,
    });
    return {
      id: r.id,
      mimeType: r.mime_type,
      challengeStage: r.challenge_stage,
      capturedAt: Number(r.captured_at),
      buffer,
    };
  }
  const db = ensureJsonVault(store);
  const f = db.biometricEvidenceFrames.find(
    (item) => item.id === frameId && item.verificationId === verificationId && !item.deletedAt,
  );
  if (!f || f.expiresAt <= now) return null;
  const buffer = decryptEvidenceBuffer({
    cipherIv: f.cipherIv,
    cipherTag: f.cipherTag,
    encryptedData: Buffer.from(f.encryptedDataBase64, 'base64'),
  });
  return {
    id: f.id,
    mimeType: f.mimeType,
    challengeStage: f.challengeStage,
    capturedAt: f.capturedAt,
    buffer,
  };
}

async function retainFrames(verificationId, { reason, adminId, retentionUntil }) {
  const store = getStore();
  await store.init();
  const now = Date.now();
  if (isUsingPostgres()) {
    await store.getPool().query(
      `UPDATE biometric_evidence_frames
       SET retained = TRUE, retention_reason = $2, retention_by = $3, retained_at = $4, expires_at = $5
       WHERE verification_id = $1 AND deleted_at IS NULL`,
      [verificationId, reason, adminId, now, retentionUntil],
    );
  } else {
    const db = ensureJsonVault(store);
    for (const f of db.biometricEvidenceFrames) {
      if (f.verificationId === verificationId && !f.deletedAt) {
        f.retained = true;
        f.retentionReason = reason;
        f.retentionBy = adminId;
        f.retainedAt = now;
        f.expiresAt = retentionUntil;
      }
    }
    store._save();
  }
  return now;
}

async function deleteFramesForVerification(verificationId, { deletedReason = 'approved_purge' } = {}) {
  const store = getStore();
  await store.init();
  const now = Date.now();
  let deletedCount = 0;

  if (isUsingPostgres()) {
    const { rowCount } = await store.getPool().query(
      `DELETE FROM biometric_evidence_frames WHERE verification_id = $1`,
      [verificationId],
    );
    deletedCount = rowCount || 0;
    const session = await store.getVerificationSession(verificationId);
    if (session && Array.isArray(session.evidenceFrames)) {
      const scrubbed = session.evidenceFrames.map((f) => ({
        ...f,
        retained: false,
        deletedAt: f.deletedAt || now,
        deletedReason,
      }));
      await store.saveVerificationSession({
        ...session,
        evidenceFrames: scrubbed,
        retentionReason: null,
        retentionUntil: null,
        updatedAt: now,
      });
    }
  } else {
    const db = ensureJsonVault(store);
    const before = db.biometricEvidenceFrames.length;
    db.biometricEvidenceFrames = db.biometricEvidenceFrames.filter(
      (f) => f.verificationId !== verificationId,
    );
    deletedCount = before - db.biometricEvidenceFrames.length;
    const session = await store.getVerificationSession(verificationId);
    if (session && Array.isArray(session.evidenceFrames)) {
      const scrubbed = session.evidenceFrames.map((f) => ({
        ...f,
        retained: false,
        deletedAt: f.deletedAt || now,
        deletedReason,
      }));
      await store.saveVerificationSession({
        ...session,
        evidenceFrames: scrubbed,
        retentionReason: null,
        retentionUntil: null,
        updatedAt: now,
      });
    }
    store._save();
  }
  return { deletedCount, deletedAt: now };
}

async function purgeExpiredEvidenceFrames() {
  const store = getStore();
  await store.init();
  const now = Date.now();
  const affectedVerificationIds = new Set();

  if (isUsingPostgres()) {
    const { rows } = await store.getPool().query(
      `SELECT DISTINCT verification_id, user_id, retained, retention_reason
       FROM biometric_evidence_frames
       WHERE expires_at <= $1`,
      [now],
    );
    if (rows.length === 0) return [];
    await store.getPool().query(
      `DELETE FROM biometric_evidence_frames WHERE expires_at <= $1`,
      [now],
    );
    for (const r of rows) {
      affectedVerificationIds.add(r.verification_id);
      const session = await store.getVerificationSession(r.verification_id);
      if (session && Array.isArray(session.evidenceFrames)) {
        await store.saveVerificationSession({
          ...session,
          evidenceFrames: session.evidenceFrames.map((f) => ({
            ...f,
            retained: false,
            deletedAt: f.deletedAt || now,
            deletedReason: r.retained ? 'retention_expired_auto_purge' : 'temp_ttl_expired',
          })),
          updatedAt: now,
        });
      }
      await store.appendVerificationAuditLog({
        id: `audit_${crypto.randomUUID().slice(0, 10)}`,
        verificationId: r.verification_id,
        userId: r.user_id,
        actorId: 'system_retention_worker',
        actorRole: 'system',
        action: r.retained ? 'EVIDENCE_RETENTION_EXPIRED_DELETED' : 'EVIDENCE_TEMP_EXPIRED_DELETED',
        reason: r.retained
          ? `Retained evidence automatically purged after deadline expiry (${r.retention_reason || 'investigation'})`
          : 'Temporary evidence expired and purged',
        metadata: { deletedAt: now },
        createdAt: now,
      });
    }
  } else {
    const db = ensureJsonVault(store);
    const expired = db.biometricEvidenceFrames.filter((f) => f.expiresAt <= now);
    if (expired.length === 0) return [];
    const grouped = new Map();
    for (const f of expired) {
      grouped.set(f.verificationId, f);
    }
    db.biometricEvidenceFrames = db.biometricEvidenceFrames.filter((f) => f.expiresAt > now);
    store._save();

    for (const [verifId, sample] of grouped.entries()) {
      affectedVerificationIds.add(verifId);
      const session = await store.getVerificationSession(verifId);
      if (session && Array.isArray(session.evidenceFrames)) {
        await store.saveVerificationSession({
          ...session,
          evidenceFrames: session.evidenceFrames.map((f) => ({
            ...f,
            retained: false,
            deletedAt: f.deletedAt || now,
            deletedReason: sample.retained ? 'retention_expired_auto_purge' : 'temp_ttl_expired',
          })),
          updatedAt: now,
        });
      }
      await store.appendVerificationAuditLog({
        id: `audit_${crypto.randomUUID().slice(0, 10)}`,
        verificationId: verifId,
        userId: sample.userId,
        actorId: 'system_retention_worker',
        actorRole: 'system',
        action: sample.retained ? 'EVIDENCE_RETENTION_EXPIRED_DELETED' : 'EVIDENCE_TEMP_EXPIRED_DELETED',
        reason: sample.retained
          ? `Retained evidence automatically purged after deadline expiry (${sample.retentionReason || 'investigation'})`
          : 'Temporary evidence expired and purged',
        metadata: { deletedAt: now },
        createdAt: now,
      });
    }
  }

  return Array.from(affectedVerificationIds);
}

module.exports = {
  detectImageMagicMime,
  encryptEvidenceBuffer,
  decryptEvidenceBuffer,
  storeEncryptedFrame,
  listFrameMetadata,
  decryptFrameForAdmin,
  retainFrames,
  deleteFramesForVerification,
  purgeExpiredEvidenceFrames,
};
