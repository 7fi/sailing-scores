-- The team hub: which weekends each sailor can't make (server/db/queries/hubAvailability.ts). The team's managers see the
-- answers and reasons, and so does the sailor; teammates don't.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- No row: they haven't said, which isn't the same as being free.
CREATE TABLE hub_availability (
  team_id BIGINT UNSIGNED NOT NULL,           -- an answer stays with the team it was given to
  sailor_id BIGINT UNSIGNED NOT NULL,
  weekend DATE NOT NULL,                      -- the Saturday of the Monday to Sunday week
  free BOOLEAN NOT NULL,
  reason VARCHAR(200) NULL,                   -- only when they can't
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, sailor_id, weekend),
  INDEX hub_availability_weekend_idx (team_id, weekend),
  INDEX hub_availability_sailor_idx (sailor_id),
  CONSTRAINT hub_availability_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT hub_availability_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
