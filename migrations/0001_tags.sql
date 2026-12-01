CREATE TABLE tags (
  token TEXT PRIMARY KEY CHECK (length(token) = 22),
  edit_hash TEXT NOT NULL CHECK (length(edit_hash) = 64),
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  tag_token TEXT
);
