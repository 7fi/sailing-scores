-- A team's roster for one season. sailors.team_id is only the sailor's current team;
-- this records who was on which team each season, so past rosters stay correct.

CREATE TABLE roster_entries (
  team_id BIGINT UNSIGNED NOT NULL,
  season_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, season_id, sailor_id),
  INDEX roster_entries_sailor_idx (sailor_id, season_id),
  INDEX roster_entries_season_idx (season_id),
  CONSTRAINT roster_entries_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT roster_entries_season_fk FOREIGN KEY (season_id) REFERENCES seasons (id) ON DELETE CASCADE,
  CONSTRAINT roster_entries_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
