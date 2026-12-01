CREATE TABLE invites_next (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  expires_at INTEGER,
  consumed_at INTEGER,
  tag_token TEXT,
  reusable INTEGER NOT NULL DEFAULT 0 CHECK (reusable IN (0, 1)),
  revoked_at INTEGER
);

INSERT INTO invites_next (token_hash, expires_at, consumed_at, tag_token)
SELECT token_hash, expires_at, consumed_at, tag_token FROM invites;

DROP TABLE invites;
ALTER TABLE invites_next RENAME TO invites;
