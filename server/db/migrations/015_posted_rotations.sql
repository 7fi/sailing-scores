-- Real rotations, as techscore posts them, in place of the made-up ones; and following is for sailors only.
-- Deploy the code first, then run this straight away: older code reads follows.user_id, and newer code
-- needs posted_rotations for the Rotation and Manage pages.

-- A regatta's rotation page on techscore. Every race's sail is kept as posted, because real rotations
-- don't all follow a rule (boats change when divisions switch, hosts swap a broken boat for another).
-- A rotation someone saves on this site (rotations.updated_by) is used instead of this one.
CREATE TABLE posted_rotations (
  regatta_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  -- Techscore's sentence on how teams move: "Rotate into the next boat in the sequence every 2 races."
  description VARCHAR(500) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT posted_rotations_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE posted_sails (
  entry_id BIGINT UNSIGNED NOT NULL,
  division ENUM('A', 'B', 'C', 'D') NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  -- One per race from race 1; null where the page has none. Colors (of the sail) only if the host set any.
  sails JSON NOT NULL,
  colors JSON NULL,
  PRIMARY KEY (entry_id, division),
  INDEX posted_sails_regatta_idx (regatta_id),
  CONSTRAINT posted_sails_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT posted_sails_rotation_fk FOREIGN KEY (regatta_id) REFERENCES posted_rotations (regatta_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- The made-up ones: nobody saved them.
DELETE FROM rotations WHERE updated_by IS NULL;

-- A follow of an account becomes a follow of the sailor it's linked to, if any; the rest go.
INSERT IGNORE INTO follows (follower_id, sailor_id)
  SELECT f.follower_id, s.id FROM follows f JOIN sailors s ON s.user_id = f.user_id WHERE f.follower_id <> f.user_id;
DELETE FROM follows WHERE user_id IS NOT NULL;
ALTER TABLE follows
  DROP CHECK follows_one_target,
  DROP FOREIGN KEY follows_user_fk,
  DROP INDEX follows_user_uq,
  DROP INDEX follows_user_idx,
  DROP COLUMN user_id;
ALTER TABLE follows
  DROP FOREIGN KEY follows_sailor_fk;
ALTER TABLE follows
  MODIFY sailor_id BIGINT UNSIGNED NOT NULL,
  ADD CONSTRAINT follows_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE;
