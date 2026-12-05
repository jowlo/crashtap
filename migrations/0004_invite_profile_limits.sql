ALTER TABLE invites
ADD COLUMN max_profiles INTEGER DEFAULT 1
CHECK (max_profiles IS NULL OR max_profiles >= 1);

ALTER TABLE invites
ADD COLUMN profiles_created INTEGER NOT NULL DEFAULT 0
CHECK (profiles_created >= 0);

UPDATE invites
SET max_profiles = CASE WHEN reusable = 1 THEN NULL ELSE 1 END,
    profiles_created = CASE WHEN consumed_at IS NOT NULL THEN 1 ELSE 0 END;
