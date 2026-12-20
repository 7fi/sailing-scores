-- Keeping regattas up to date with techscore (npm run db:sync, server/db/sync/).
--
-- source_key is the record's identifier on techscore, so a sync finds what it stored before:
-- the school link for a team ("boston-university"), season and slug for a regatta ("f26/oberg").
-- NULL for anything created on this site; the sync never changes those regattas.
ALTER TABLE teams
  ADD COLUMN source_key VARCHAR(96) NULL AFTER state,
  ADD UNIQUE KEY teams_source_key_uq (source_key);

ALTER TABLE regattas
  ADD COLUMN source_key VARCHAR(96) NULL AFTER slug,
  ADD UNIQUE KEY regattas_source_key_uq (source_key);

-- What the sync last saw of each techscore regatta, so a run only fetches what changed.
CREATE TABLE techscore_sync (
  source_key VARCHAR(96) NOT NULL PRIMARY KEY,
  -- The Status column of techscore's season page ("Official", "In progress: 3C"), when it was listed there.
  listed_status VARCHAR(64) NULL,
  -- HTTP validators per page, e.g. {"full-scores": {"etag": "\"abc\"", "lastModified": "…"}}, sent back as
  -- If-None-Match / If-Modified-Since. Saved in the same transaction as the regatta they produced.
  pages JSON NULL,
  checked_at DATETIME NOT NULL,
  -- When the regatta was last written from techscore; NULL if it never has been.
  synced_at DATETIME NULL,
  -- Why the last check stored nothing, e.g. "no scores yet".
  note VARCHAR(255) NULL,
  INDEX techscore_sync_checked_idx (checked_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
