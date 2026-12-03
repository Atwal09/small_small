-- Migration 002: Encrypted biometric evidence frames, retention lifecycle, 3-day TTLs, rewind quota & auth hardening
-- Idempotent for existing PostgreSQL + PostGIS databases

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS sub_gender TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS rewind_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'free';

ALTER TABLE otps ADD COLUMN IF NOT EXISTS failed_attempts INTEGER NOT NULL DEFAULT 0;

ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS last_totp_step BIGINT;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS expires_at BIGINT;
CREATE INDEX IF NOT EXISTS idx_messages_expires ON messages(expires_at);

ALTER TABLE stories ADD COLUMN IF NOT EXISTS expires_at BIGINT;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS archive_expires_at BIGINT;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS expiry_notified BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE hangouts ADD COLUMN IF NOT EXISTS expires_at BIGINT;
ALTER TABLE hangouts ADD COLUMN IF NOT EXISTS archive_expires_at BIGINT;
ALTER TABLE hangouts ADD COLUMN IF NOT EXISTS expiry_notified BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS evidence_frames JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS telemetry_summary JSONB;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS decision_comment TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS decided_by TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS decided_at BIGINT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS retention_reason TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS retention_until BIGINT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS retention_by TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS retention_at BIGINT;

CREATE TABLE IF NOT EXISTS biometric_evidence_frames (
  id TEXT PRIMARY KEY,
  verification_id TEXT NOT NULL REFERENCES verification_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  challenge_stage TEXT NOT NULL,
  captured_at BIGINT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  cipher_iv TEXT NOT NULL,
  cipher_tag TEXT NOT NULL,
  encrypted_data BYTEA NOT NULL,
  sha256 TEXT NOT NULL,
  quality_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  retained BOOLEAN NOT NULL DEFAULT FALSE,
  retention_reason TEXT,
  retention_by TEXT,
  retained_at BIGINT,
  expires_at BIGINT NOT NULL,
  deleted_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_bio_frames_verif ON biometric_evidence_frames(verification_id);
CREATE INDEX IF NOT EXISTS idx_bio_frames_expires ON biometric_evidence_frames(expires_at);

CREATE TABLE IF NOT EXISTS user_notification_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at BIGINT NOT NULL DEFAULT 0
);
