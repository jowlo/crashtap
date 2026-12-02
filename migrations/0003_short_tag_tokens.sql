CREATE TABLE tags_next (
  token TEXT PRIMARY KEY CHECK (length(token) IN (12, 22)),
  edit_hash TEXT NOT NULL CHECK (length(edit_hash) = 64),
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT INTO tags_next (token, edit_hash, profile_json, created_at, updated_at)
SELECT token, edit_hash, profile_json, created_at, updated_at FROM tags;

DROP TABLE tags;
ALTER TABLE tags_next RENAME TO tags;
