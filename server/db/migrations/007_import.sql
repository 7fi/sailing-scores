-- The sailor's identifier in the imported techscore data: their techscore link ("jane-doe"), or
-- "Name-School" for sailors techscore never linked. Lets a re-import (npm run db:import) and later
-- merges find the same sailor. NULL for sailors created on this site. Compared exactly: the source
-- has keys that differ only in case ("JANE DOE-School", "Jane Doe-School").
ALTER TABLE sailors
  ADD COLUMN source_key VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL AFTER user_id,
  ADD UNIQUE KEY sailors_source_key_uq (source_key);

-- ICSA's regatta tiers since 2024 (Fundamental, Regional, Cross Regional, Showcase), and scrimmages.
ALTER TABLE regattas
  MODIFY type ENUM('championship', 'conference_championship', 'intersectional', 'two_conference', 'conference', 'promotional', 'personal',
    'fundamental', 'regional', 'cross_regional', 'showcase', 'scrimmage') NOT NULL DEFAULT 'conference';

-- Some older techscore regattas counted every race even when divisions sailed different numbers of
-- races; PR 22(c) now counts only races every division sailed. Set by the import where techscore's
-- standings were scored that way, so the scores here match them.
ALTER TABLE regattas
  ADD COLUMN count_all_races BOOLEAN NOT NULL DEFAULT FALSE AFTER division_count;
