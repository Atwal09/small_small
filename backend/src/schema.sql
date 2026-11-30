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
