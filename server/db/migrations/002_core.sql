-- Core regatta scoring schema.

-- ---------------------------------------------------------------- reference

CREATE TABLE seasons (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(8) NOT NULL UNIQUE,            -- f25, s26
  name VARCHAR(64) NOT NULL,                  -- Fall 2025
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX seasons_dates_idx (start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE conferences (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(32) NOT NULL UNIQUE,
  abbreviation VARCHAR(16) NOT NULL,          -- NEISA
  name VARCHAR(128) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE venues (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(96) NOT NULL UNIQUE,
  name VARCHAR(128) NOT NULL,
  address VARCHAR(255) NULL,
  city VARCHAR(96) NULL,
  state VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FULLTEXT INDEX venues_ft (name, city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE boat_classes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(64) NOT NULL,                  -- FJ, Z420, Laser
  crew_count TINYINT UNSIGNED NOT NULL,       -- crews per boat, drives RP validation
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A team is the organization (usually a school). Its regatta entries live in `entries`.
CREATE TABLE teams (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(96) NOT NULL UNIQUE,
  school_name VARCHAR(128) NOT NULL,          -- Northeastern University
  nickname VARCHAR(64) NOT NULL,              -- Huskies
  conference_id BIGINT UNSIGNED NULL,
  city VARCHAR(96) NULL,
  state VARCHAR(32) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT teams_conference_fk FOREIGN KEY (conference_id) REFERENCES conferences (id) ON DELETE SET NULL,
  FULLTEXT INDEX teams_ft (school_name, nickname)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sailors exist without accounts; a user can claim one (user_id).
CREATE TABLE sailors (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(96) NOT NULL UNIQUE,
  first_name VARCHAR(64) NOT NULL,
  last_name VARCHAR(64) NOT NULL,
  grad_year SMALLINT UNSIGNED NULL,
  gender ENUM('M', 'F', 'X') NULL,
  team_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX sailors_team_idx (team_id, last_name),
  CONSTRAINT sailors_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE SET NULL,
  CONSTRAINT sailors_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE SET NULL,
  FULLTEXT INDEX sailors_ft (first_name, last_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- permissions

CREATE TABLE team_managers (
  team_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  role ENUM('coach', 'captain', 'manager') NOT NULL DEFAULT 'manager',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, user_id),
  INDEX team_managers_user_idx (user_id),
  CONSTRAINT team_managers_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT team_managers_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sailor_claims (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sailor_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  decided_by VARCHAR(36) NULL,
  decided_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX sailor_claims_sailor_idx (sailor_id, status),
  CONSTRAINT sailor_claims_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT sailor_claims_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE,
  CONSTRAINT sailor_claims_decider_fk FOREIGN KEY (decided_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- regattas

CREATE TABLE regattas (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  season_id BIGINT UNSIGNED NOT NULL,
  slug VARCHAR(96) NOT NULL,
  name VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  venue_id BIGINT UNSIGNED NULL,
  boat_class_id BIGINT UNSIGNED NULL,
  scoring ENUM('standard', 'combined') NOT NULL DEFAULT 'standard',
  division_count TINYINT UNSIGNED NOT NULL DEFAULT 2,
  participant ENUM('coed', 'women') NOT NULL DEFAULT 'coed',
  type ENUM('championship', 'conference_championship', 'intersectional', 'two_conference', 'conference', 'promotional', 'personal')
    NOT NULL DEFAULT 'conference',
  status ENUM('scheduled', 'in_progress', 'final') NOT NULL DEFAULT 'scheduled',
  -- Cached by the scoring recompute:
  entry_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  races_counted SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_by VARCHAR(36) NULL,
  finalized_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY regattas_season_slug_uq (season_id, slug),
  INDEX regattas_start_idx (start_date),
  INDEX regattas_venue_idx (venue_id, start_date),
  CONSTRAINT regattas_division_count_chk CHECK (division_count BETWEEN 1 AND 4),
  CONSTRAINT regattas_season_fk FOREIGN KEY (season_id) REFERENCES seasons (id) ON DELETE RESTRICT,
  CONSTRAINT regattas_venue_fk FOREIGN KEY (venue_id) REFERENCES venues (id) ON DELETE SET NULL,
  CONSTRAINT regattas_boat_class_fk FOREIGN KEY (boat_class_id) REFERENCES boat_classes (id) ON DELETE SET NULL,
  CONSTRAINT regattas_created_by_fk FOREIGN KEY (created_by) REFERENCES `user` (id) ON DELETE SET NULL,
  FULLTEXT INDEX regattas_ft (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE regatta_hosts (
  regatta_id BIGINT UNSIGNED NOT NULL,
  team_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (regatta_id, team_id),
  INDEX regatta_hosts_team_idx (team_id),
  CONSTRAINT regatta_hosts_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT regatta_hosts_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE regatta_scorers (
  regatta_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (regatta_id, user_id),
  INDEX regatta_scorers_user_idx (user_id),
  CONSTRAINT regatta_scorers_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT regatta_scorers_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One team's entry in one regatta ("Huskies", "Huskies 2").
CREATE TABLE entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  team_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(96) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY entries_regatta_team_name_uq (regatta_id, team_id, name),
  INDEX entries_team_idx (team_id),
  CONSTRAINT entries_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT entries_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Races are per division. In combined scoring, a start is every division row sharing a number.
CREATE TABLE races (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  division ENUM('A', 'B', 'C', 'D') NOT NULL,
  number SMALLINT UNSIGNED NOT NULL,
  status ENUM('scheduled', 'sailed', 'abandoned') NOT NULL DEFAULT 'scheduled',
  counted BOOLEAN NOT NULL DEFAULT FALSE,     -- set by recompute (PR 22(c))
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY races_regatta_div_num_uq (regatta_id, division, number),
  CONSTRAINT races_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per boat per race. place/code/assigned_points are input; points/explanation are computed.
CREATE TABLE finishes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  race_id BIGINT UNSIGNED NOT NULL,
  entry_id BIGINT UNSIGNED NOT NULL,
  place SMALLINT UNSIGNED NULL,
  code ENUM('DNC', 'DNS', 'DNF', 'RET', 'OCS', 'BFD', 'UFD', 'DSQ', 'DNE', 'RAF', 'BKD', 'RDG', 'BYE') NULL,
  assigned_points DECIMAL(5,1) NULL,
  points DECIMAL(5,1) NULL,
  explanation VARCHAR(255) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY finishes_race_entry_uq (race_id, entry_id),
  INDEX finishes_entry_idx (entry_id),
  CONSTRAINT finishes_race_fk FOREIGN KEY (race_id) REFERENCES races (id) ON DELETE CASCADE,
  CONSTRAINT finishes_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- PR 33(a): points added to an entry's score in one division.
CREATE TABLE team_penalties (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entry_id BIGINT UNSIGNED NOT NULL,
  division ENUM('A', 'B', 'C', 'D') NOT NULL,
  type ENUM('MRP', 'PFD', 'LOP', 'GDQ', 'OTHER') NOT NULL,
  points DECIMAL(5,1) NOT NULL DEFAULT 20,
  comment VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX team_penalties_entry_idx (entry_id, division),
  CONSTRAINT team_penalties_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Record of participation: one row per sailor per race per role.
CREATE TABLE rp_entries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  race_id BIGINT UNSIGNED NOT NULL,
  entry_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  role ENUM('skipper', 'crew') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY rp_race_entry_sailor_uq (race_id, entry_id, sailor_id),
  INDEX rp_sailor_idx (sailor_id),
  INDEX rp_entry_idx (entry_id),
  CONSTRAINT rp_race_fk FOREIGN KEY (race_id) REFERENCES races (id) ON DELETE CASCADE,
  CONSTRAINT rp_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT rp_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------- derived results (written only by recompute)

CREATE TABLE entry_results (
  entry_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  points DECIMAL(6,1) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL,
  tiebreak_note VARCHAR(255) NULL,
  computed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX entry_results_regatta_idx (regatta_id, position),
  CONSTRAINT entry_results_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT entry_results_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE entry_division_results (
  entry_id BIGINT UNSIGNED NOT NULL,
  division ENUM('A', 'B', 'C', 'D') NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  race_points DECIMAL(6,1) NOT NULL,
  penalty_points DECIMAL(6,1) NOT NULL DEFAULT 0,
  points DECIMAL(6,1) NOT NULL,
  position SMALLINT UNSIGNED NOT NULL,
  tiebreak_note VARCHAR(255) NULL,
  computed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entry_id, division),
  INDEX entry_division_results_regatta_idx (regatta_id, division, position),
  CONSTRAINT entry_division_results_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT entry_division_results_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
