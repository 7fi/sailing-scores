-- The rankings, worked out from the results by ratings/ (npm run rankings). Only that job writes these
-- tables, and it only reads the others. Apply this before running it and before deploying the pages that
-- show them: team pages and profiles need these tables.
--
-- Each run ranks everyone as of one day and is kept, so past rankings can be shown. Running the same day
-- again replaces it.
CREATE TABLE ranking_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  -- Counts regattas that ended before this day.
  day DATE NOT NULL,
  computed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Every number in ratings/settings.py, as it was.
  settings JSON NOT NULL,
  -- How many regattas, and finishes (a boat in a race), the rankings came from.
  regattas INT UNSIGNED NOT NULL,
  finishes INT UNSIGNED NOT NULL,
  UNIQUE KEY ranking_runs_day_uq (day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- In all three tables below:
--   position                       1 is best
--   best_position, worst_position  80% sure the true position is in here
--   rating, margin                 80% sure the true rating is within the margin of this one
--   women_...                      the same places, on the women's list. The rating is the same on both.
-- 100 rating points ahead means beating the other boat in 64% of races. The average ranked skipper is 1500.

CREATE TABLE team_rankings (
  run_id BIGINT UNSIGNED NOT NULL,
  list ENUM('open', 'women', 'open_team_racing', 'women_team_racing') NOT NULL,
  team_id BIGINT UNSIGNED NOT NULL,
  position SMALLINT UNSIGNED NOT NULL,
  best_position SMALLINT UNSIGNED NOT NULL,
  worst_position SMALLINT UNSIGNED NOT NULL,
  rating DECIMAL(6, 1) NOT NULL,
  margin DECIMAL(6, 1) NOT NULL,
  PRIMARY KEY (run_id, list, team_id),
  INDEX team_rankings_position_idx (run_id, list, position),
  INDEX team_rankings_team_idx (team_id, list),
  CONSTRAINT team_rankings_run_fk FOREIGN KEY (run_id) REFERENCES ranking_runs (id) ON DELETE CASCADE,
  CONSTRAINT team_rankings_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A crew's rating is points above or below the average ranked crew, so it's near 0 instead of 1500.
CREATE TABLE sailor_rankings (
  run_id BIGINT UNSIGNED NOT NULL,
  role ENUM('skipper', 'crew') NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  -- The team they raced for last.
  team_id BIGINT UNSIGNED NOT NULL,
  -- Races in this role in the 12 months before. Under 15, they have a rating but no position yet.
  races SMALLINT UNSIGNED NOT NULL,
  position SMALLINT UNSIGNED NULL,
  best_position SMALLINT UNSIGNED NULL,
  worst_position SMALLINT UNSIGNED NULL,
  -- Null without 15 races in women's regattas.
  women_position SMALLINT UNSIGNED NULL,
  women_best_position SMALLINT UNSIGNED NULL,
  women_worst_position SMALLINT UNSIGNED NULL,
  rating DECIMAL(6, 1) NOT NULL,
  margin DECIMAL(6, 1) NOT NULL,
  -- What the rating is made of: their own sailing, their team, and (crews only) their usual skippers.
  -- These add up to the rating, counting from 1500 for skippers and 0 for crews.
  own_part DECIMAL(6, 1) NOT NULL,
  team_part DECIMAL(6, 1) NOT NULL,
  skippers_part DECIMAL(6, 1) NULL,
  PRIMARY KEY (run_id, role, sailor_id),
  INDEX sailor_rankings_position_idx (run_id, role, position),
  INDEX sailor_rankings_sailor_idx (sailor_id, role),
  INDEX sailor_rankings_team_idx (team_id),
  CONSTRAINT sailor_rankings_run_fk FOREIGN KEY (run_id) REFERENCES ranking_runs (id) ON DELETE CASCADE,
  -- Merging a sailor into another removes their own rankings. The next run ranks them as one.
  CONSTRAINT sailor_rankings_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT sailor_rankings_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Skippers and crews with at least 15 races together in the 12 months before.
CREATE TABLE pair_rankings (
  run_id BIGINT UNSIGNED NOT NULL,
  skipper_id BIGINT UNSIGNED NOT NULL,
  crew_id BIGINT UNSIGNED NOT NULL,
  team_id BIGINT UNSIGNED NOT NULL,
  races SMALLINT UNSIGNED NOT NULL,
  position SMALLINT UNSIGNED NOT NULL,
  best_position SMALLINT UNSIGNED NOT NULL,
  worst_position SMALLINT UNSIGNED NOT NULL,
  -- Null unless they're both women with 15 races together in women's regattas.
  women_position SMALLINT UNSIGNED NULL,
  women_best_position SMALLINT UNSIGNED NULL,
  women_worst_position SMALLINT UNSIGNED NULL,
  rating DECIMAL(6, 1) NOT NULL,
  margin DECIMAL(6, 1) NOT NULL,
  PRIMARY KEY (run_id, skipper_id, crew_id),
  INDEX pair_rankings_position_idx (run_id, position),
  INDEX pair_rankings_skipper_idx (skipper_id),
  INDEX pair_rankings_crew_idx (crew_id),
  INDEX pair_rankings_team_idx (team_id),
  CONSTRAINT pair_rankings_run_fk FOREIGN KEY (run_id) REFERENCES ranking_runs (id) ON DELETE CASCADE,
  CONSTRAINT pair_rankings_skipper_fk FOREIGN KEY (skipper_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT pair_rankings_crew_fk FOREIGN KEY (crew_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT pair_rankings_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
