CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  onboarding_stage TEXT NOT NULL DEFAULT '1',
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT,
  username TEXT NOT NULL DEFAULT '',
  age INTEGER NOT NULL DEFAULT 24,
  date_of_birth TEXT DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Chandigarh',
  neighborhood TEXT,
  latitude DOUBLE PRECISION NOT NULL DEFAULT 30.7333,
  longitude DOUBLE PRECISION NOT NULL DEFAULT 76.7794,
  location GEOGRAPHY(Point, 4326),
  gender TEXT NOT NULL DEFAULT 'Woman',
  bio TEXT NOT NULL DEFAULT '',
  open_to JSONB NOT NULL DEFAULT '[]'::jsonb,
  interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  profession TEXT,
  education TEXT,
  height TEXT,
  dietary TEXT,
  lifestyle TEXT,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  distance_km DOUBLE PRECISION NOT NULL DEFAULT 1.5,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  safety_settings JSONB NOT NULL DEFAULT '{"showDistance":true,"showOnlineStatus":true,"readReceipts":true,"allowOpenChatNotes":true}'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_location ON users USING GIST(location);

CREATE TABLE IF NOT EXISTS otps (
  contact_key TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  provider TEXT NOT NULL,
  contact TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS device_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'android',
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_device_tokens_user ON device_tokens(user_id);

CREATE TABLE IF NOT EXISTS likes (
  from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (from_user_id, to_user_id)
);

CREATE TABLE IF NOT EXISTS passes (
  id SERIAL PRIMARY KEY,
  from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  user_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_mutual_match BOOLEAN NOT NULL DEFAULT FALSE,
  initiated_by_user_id TEXT NOT NULL,
  unread_by JSONB NOT NULL DEFAULT '{}'::jsonb,
  free_messages_sent_by JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL,
  text TEXT NOT NULL,
  timestamp_label TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  viewed_by JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS hangouts (
  id TEXT PRIMARY KEY,
  host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  distance_km DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  latitude DOUBLE PRECISION NOT NULL DEFAULT 30.7333,
  longitude DOUBLE PRECISION NOT NULL DEFAULT 76.7794,
  location_geog GEOGRAPHY(Point, 4326),
  date_label TEXT NOT NULL,
  time_label TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_image_url TEXT,
  max_people INTEGER NOT NULL DEFAULT 4,
  interested_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  join_requests JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hangouts_location ON hangouts USING GIST(location_geog);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_uploads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nonce TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'INITIALIZING',
  challenges JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_challenge_results JSONB NOT NULL DEFAULT '[]'::jsonb,
  pad_result JSONB,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  risk_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  suspicious_indicators JSONB NOT NULL DEFAULT '[]'::jsonb,
  failed_reason TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  manual_review_status TEXT NOT NULL DEFAULT 'none',
  nonce_consumed BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_verif_user ON verification_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS verification_audit_logs (
  id TEXT PRIMARY KEY,
  verification_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'moderator',
  password_hash TEXT NOT NULL,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret TEXT,
  last_totp_step BIGINT,
  token_version INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  last_login_at BIGINT,
  created_at BIGINT NOT NULL
);

ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS admin_refresh_tokens (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS report_cases (
  report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT NOT NULL DEFAULT 'medium',
  assigned_to TEXT,
  internal_notes TEXT NOT NULL DEFAULT '',
  resolution_reason TEXT NOT NULL DEFAULT '',
  timeline JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_warnings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  admin_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_audiences (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rules JSONB NOT NULL,
  rules_summary TEXT NOT NULL DEFAULT '',
  last_eligible_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  image_url TEXT,
  deep_link TEXT,
  channel TEXT NOT NULL DEFAULT 'both',
  audience_id TEXT,
  rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft',
  scheduled_for BIGINT,
  eligible_count INTEGER NOT NULL DEFAULT 0,
  delivered_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  opened_count INTEGER NOT NULL DEFAULT 0,
  clicked_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  sent_at BIGINT
);

CREATE TABLE IF NOT EXISTS in_app_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campaign_id TEXT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  image_url TEXT,
  deep_link TEXT,
  category TEXT NOT NULL DEFAULT 'announcement',
  read_at BIGINT,
  clicked_at BIGINT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_in_app_notif_user ON in_app_notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_config (
  config_key TEXT PRIMARY KEY,
  config_value JSONB NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config_history (
  id TEXT PRIMARY KEY,
  config_key TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_resource TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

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

ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS account_verification_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS active_liveness_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS passive_pad_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS admin_decision_status TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS decision_source TEXT;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS capture_quality_warnings JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS active_tracking_score DOUBLE PRECISION;
ALTER TABLE verification_sessions ADD COLUMN IF NOT EXISTS confidence_breakdown JSONB;
ALTER TABLE verification_sessions ALTER COLUMN confidence_score DROP NOT NULL;
