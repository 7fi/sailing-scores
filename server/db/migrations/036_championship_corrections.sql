-- What a site admin puts right on the championships page: someone who's in before the championship is here, a
-- place that was turned down, or how someone got in when the rules and results get it wrong.
-- Apply this before deploying the code: the old code doesn't look at it, the new code needs it.
CREATE TABLE championship_corrections (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- The school year by its fall, and which championship (shared/championships/names.ts).
  year SMALLINT UNSIGNED NOT NULL,
  championship VARCHAR(32) NOT NULL,
  team_id BIGINT UNSIGNED NOT NULL,
  -- At a singlehanded championship, whose place it is.
  sailor_id BIGINT UNSIGNED NULL,
  is_in BOOLEAN NOT NULL,
  -- In plain words, for everyone: "At-large", "Turned it down".
  note VARCHAR(120) NULL,
  created_by VARCHAR(36) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- One for each team or sailor, so two admins can't say two things.
  UNIQUE KEY championship_corrections_who_uq (year, championship, team_id, (COALESCE(sailor_id, 0))),
  KEY championship_corrections_sailor_idx (sailor_id),
  CONSTRAINT championship_corrections_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT championship_corrections_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT championship_corrections_user_fk FOREIGN KEY (created_by) REFERENCES user (id) ON DELETE SET NULL
);
