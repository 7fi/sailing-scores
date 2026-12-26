-- Team racing, as techscore posts it: two teams of three boats sail each race, and teams are ranked by the
-- races they won. Apply this before deploying the code: the old code ignores what's new here, and the new
-- sync and pages need it. Update the sync server after deploying, since older pages can't show a team race.
ALTER TABLE regattas
  MODIFY scoring ENUM('standard', 'combined', 'team') NOT NULL DEFAULT 'standard';

-- A team racing result is a record, not points. As techscore publishes it: a penalty can take off half
-- a win, or leave a team with fewer than none. rank_group is the part of the ranking a team is in, from 1,
-- where a regatta was split up (gold and silver fleets).
ALTER TABLE entry_results
  MODIFY points DECIMAL(6, 1) NULL,
  ADD COLUMN wins DECIMAL(6, 2) NULL AFTER points,
  ADD COLUMN losses DECIMAL(6, 2) NULL AFTER wins,
  ADD COLUMN ties DECIMAL(6, 2) NULL AFTER losses,
  ADD COLUMN rank_group TINYINT UNSIGNED NULL AFTER ties;

CREATE TABLE team_rounds (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  -- Order in the regatta, from 0.
  position SMALLINT UNSIGNED NOT NULL,
  name VARCHAR(128) NOT NULL,
  -- False for a sail-off, which breaks a tie but isn't in the teams' records.
  counted BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY team_rounds_regatta_uq (regatta_id, position),
  CONSTRAINT team_rounds_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Every race, sailed or still to come. Who sailed is in rp_entries, like any regatta's: `races` has a row for each
-- of a team's three boats (as division A, B and C) in each race sailed, with the same number as here. Those have
-- no finishes, since techscore has the places a team took but not which boat took which.
CREATE TABLE team_races (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  round_id BIGINT UNSIGNED NOT NULL,
  number SMALLINT UNSIGNED NOT NULL,
  entry1_id BIGINT UNSIGNED NOT NULL,
  entry2_id BIGINT UNSIGNED NOT NULL,
  -- NULL until it's sailed. As techscore says, since penalties can turn a race around.
  result ENUM('team1', 'team2', 'tie') NULL,
  -- Where each team's boats finished ("1-2-5"), and any codes they were scored ("DNF").
  places1 VARCHAR(32) NULL,
  places2 VARCHAR(32) NULL,
  codes1 VARCHAR(64) NULL,
  codes2 VARCHAR(64) NULL,
  -- From the posted rotation: the flight, the boat class if there are several, and the boats each team
  -- sails, as [[{"sail": "1", "color": "#f80"}, …], […]].
  flight SMALLINT UNSIGNED NULL,
  boat VARCHAR(64) NULL,
  boats JSON NULL,
  UNIQUE KEY team_races_number_uq (regatta_id, number),
  INDEX team_races_entry1_idx (entry1_id),
  INDEX team_races_entry2_idx (entry2_id),
  CONSTRAINT team_races_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT team_races_round_fk FOREIGN KEY (round_id) REFERENCES team_rounds (id) ON DELETE CASCADE,
  CONSTRAINT team_races_entry1_fk FOREIGN KEY (entry1_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT team_races_entry2_fk FOREIGN KEY (entry2_id) REFERENCES entries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Penalties, as techscore lists them. They're already in the results above.
CREATE TABLE team_race_penalties (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  entry_id BIGINT UNSIGNED NOT NULL,
  -- The race it was in ("12"), or "All" for one on the team's record.
  race VARCHAR(16) NOT NULL,
  type VARCHAR(32) NOT NULL,
  -- "8 points (Orig: 2)", "-1 wins"
  amount VARCHAR(64) NOT NULL,
  comment VARCHAR(500) NULL,
  INDEX team_race_penalties_entry_idx (entry_id),
  CONSTRAINT team_race_penalties_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
