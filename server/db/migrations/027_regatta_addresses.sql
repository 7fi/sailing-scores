-- Regattas can now come from the schedule (026) and be taken over by techscore under another name. Their old addresses
-- redirect. Apply before deploying.
CREATE TABLE regatta_addresses (
  season_id BIGINT UNSIGNED NOT NULL,
  slug VARCHAR(96) NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (season_id, slug),
  KEY regatta_addresses_regatta_idx (regatta_id),
  CONSTRAINT regatta_addresses_season_fk FOREIGN KEY (season_id) REFERENCES seasons (id) ON DELETE CASCADE,
  CONSTRAINT regatta_addresses_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
);

-- Left out of lists of regattas: called off, gone from the schedule, or long over without a result. Its page still opens,
-- and hubs that have it say so.
ALTER TABLE regattas
  ADD COLUMN hidden_at DATETIME NULL;
