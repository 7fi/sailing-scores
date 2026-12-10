-- Sail rotations. Scorers record finishes by sail number, and teams move through the boats every
-- few races. A regatta without a row here uses the default: alphabetical order, sails 1 to n,
-- up one sail every two races. The sail for any race is computed from these (shared/scoring/rotation.ts).

CREATE TABLE rotations (
  regatta_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  style ENUM('standard', 'swap', 'none') NOT NULL DEFAULT 'standard',
  races_per_set TINYINT UNSIGNED NOT NULL DEFAULT 2,
  updated_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT rotations_races_per_set_chk CHECK (races_per_set BETWEEN 1 AND 20),
  CONSTRAINT rotations_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT rotations_updated_by_fk FOREIGN KEY (updated_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Each entry's sail in the first race, per division. Sails are unique within a division
-- (case-insensitive, like the column's collation).
CREATE TABLE rotation_sails (
  entry_id BIGINT UNSIGNED NOT NULL,
  division ENUM('A', 'B', 'C', 'D') NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  sail VARCHAR(8) NOT NULL,
  PRIMARY KEY (entry_id, division),
  UNIQUE KEY rotation_sails_sail_uq (regatta_id, division, sail),
  CONSTRAINT rotation_sails_entry_fk FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE,
  CONSTRAINT rotation_sails_rotation_fk FOREIGN KEY (regatta_id) REFERENCES rotations (regatta_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
