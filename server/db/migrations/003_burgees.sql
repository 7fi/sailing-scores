-- One burgee image (PNG) per team. The row is both the team association and the image.
-- Served at /burgees/{team-slug} (server/routes/burgees/[team].get.ts).

CREATE TABLE burgees (
  team_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  image MEDIUMBLOB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT burgees_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
