
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  public_id TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  username TEXT PRIMARY KEY COLLATE NOCASE,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS pair_requests (
  id TEXT PRIMARY KEY,
  from_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'rejected')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK(from_user_id <> to_user_id),
  UNIQUE(from_user_id, to_user_id)
);
CREATE INDEX IF NOT EXISTS idx_pair_requests_inbox ON pair_requests(to_user_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_pair_requests_outbox ON pair_requests(from_user_id, status, created_at);

CREATE TABLE IF NOT EXISTS pairs (
  id TEXT PRIMARY KEY CHECK(id = 'main'),
  user_a TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('active', 'ended')),
  created_at INTEGER NOT NULL,
  CHECK(user_a <> user_b)
);

CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  pair_id TEXT NOT NULL REFERENCES pairs(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('text', 'image')),
  body TEXT,
  media_key TEXT,
  media_type TEXT,
  media_size INTEGER,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  CHECK(
    (kind = 'text' AND body IS NOT NULL AND media_key IS NULL)
    OR
    (kind = 'image' AND body IS NULL AND media_key IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_messages_pair_seq ON messages(pair_id, seq);
CREATE INDEX IF NOT EXISTS idx_messages_media ON messages(media_key);
