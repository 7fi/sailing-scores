-- What each regatta did to the rating of everyone who sailed it (ratings/changes.py): how many points higher
-- or lower they were rated for having sailed it, the first time it counted in the rankings. Later runs don't
-- change it. Apply this before running the rankings job and before deploying the profiles that show it.
CREATE TABLE rating_changes (
  -- The run that counted the regatta first.
  run_id BIGINT UNSIGNED NOT NULL,
  role ENUM('skipper', 'crew') NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  points DECIMAL(6, 1) NOT NULL,
  PRIMARY KEY (sailor_id, role, regatta_id),
  INDEX rating_changes_run_idx (run_id),
  INDEX rating_changes_regatta_idx (regatta_id),
  CONSTRAINT rating_changes_run_fk FOREIGN KEY (run_id) REFERENCES ranking_runs (id) ON DELETE CASCADE,
  CONSTRAINT rating_changes_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT rating_changes_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
