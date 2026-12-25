-- A regatta's notice board on techscore: sailing instructions, course diagrams, protest notices and so on.
-- Only the titles and links are kept; the files stay on techscore. Apply this before deploying the code:
-- the old code ignores the table, the new Notice board page and sync need it.
CREATE TABLE regatta_notices (
  regatta_id BIGINT UNSIGNED NOT NULL,
  -- Order on the board, from 0.
  position SMALLINT UNSIGNED NOT NULL,
  title VARCHAR(255) NOT NULL,
  url VARCHAR(1024) NOT NULL,
  -- The races it's about, if the host said: "Division A: 4".
  races VARCHAR(255) NULL,
  description TEXT NULL,
  -- False if techscore lists the file but no longer has it, as with everything posted before October 29, 2026.
  available BOOLEAN NOT NULL,
  PRIMARY KEY (regatta_id, position),
  CONSTRAINT regatta_notices_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
