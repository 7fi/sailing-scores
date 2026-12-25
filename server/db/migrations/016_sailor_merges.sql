-- Merging two sailor records that are one person. Techscore starts a new profile when someone
-- transfers, and often a second one at the same school, and publishes nothing that ties them together.
-- Apply this before deploying the code: the old code works with it, the new code needs it.
--
-- A merged record leaves `sailors`: what it had moves to the record that's kept, and it stays here so
-- that its address redirects, the sync knows its techscore key, and the merge can be undone
-- (server/db/mergeSailors.ts). So nothing that lists sailors has to know about merges.
CREATE TABLE sailor_merges (
  sailor_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,  -- the id it had in sailors, and gets back if undone
  into_id BIGINT UNSIGNED NOT NULL,
  slug VARCHAR(96) NOT NULL,
  source_key VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
  first_name VARCHAR(64) NOT NULL,
  last_name VARCHAR(64) NOT NULL,
  grad_year SMALLINT UNSIGNED NULL,
  gender ENUM('M', 'F', 'X') NULL,
  team_id BIGINT UNSIGNED NULL,
  moved JSON NOT NULL,                             -- what the merge changed, for undoing it
  merged_by VARCHAR(36) NULL,                      -- NULL: from the command line
  merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY sailor_merges_slug_uq (slug),
  UNIQUE KEY sailor_merges_source_key_uq (source_key),
  INDEX sailor_merges_into_idx (into_id),
  CONSTRAINT sailor_merges_into_fk FOREIGN KEY (into_id) REFERENCES sailors (id) ON DELETE RESTRICT,
  CONSTRAINT sailor_merges_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE SET NULL,
  CONSTRAINT sailor_merges_user_fk FOREIGN KEY (merged_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The merged record (sailor_merges.sailor_id) a race was recorded under; NULL for the sailor's own.
ALTER TABLE rp_entries ADD COLUMN recorded_as BIGINT UNSIGNED NULL, ALGORITHM = INSTANT;

-- Pairs an admin looked at and said are different people, so they aren't suggested again. sailor_a < sailor_b.
CREATE TABLE distinct_sailors (
  sailor_a BIGINT UNSIGNED NOT NULL,
  sailor_b BIGINT UNSIGNED NOT NULL,
  marked_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (sailor_a, sailor_b),
  INDEX distinct_sailors_b_idx (sailor_b),
  CONSTRAINT distinct_sailors_a_fk FOREIGN KEY (sailor_a) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT distinct_sailors_b_fk FOREIGN KEY (sailor_b) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT distinct_sailors_user_fk FOREIGN KEY (marked_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
