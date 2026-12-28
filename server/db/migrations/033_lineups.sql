-- The team hub: who sails for the team at a regatta, in which division and with whom (server/db/queries/hubLineups.ts).
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- One row per regatta in a hub that somebody has started a lineup for. Managers work on a draft, which nobody else sees;
-- publishing copies it.
CREATE TABLE hub_lineups (
  event_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  -- What a manager said about the regatta while nothing else does. NULL: what the regatta and the schedule say.
  teams TINYINT UNSIGNED NULL,                -- how many the college sends
  divisions TINYINT UNSIGNED NULL,
  crews TINYINT UNSIGNED NULL,                -- in each boat, without the skipper
  -- Goes up with every change to the draft, so that nobody publishes or replaces what they haven't seen.
  version INT UNSIGNED NOT NULL DEFAULT 0,
  -- UTC. NULL until it's published, and again once an empty lineup is.
  published_at DATETIME NULL,
  published_by VARCHAR(36) NULL,
  -- Joining two rows of one regatta moves this row, and its seats follow it, so a lineup moves whole. Where both have one,
  -- server/db/schedule/join.ts has to drop one first.
  CONSTRAINT hub_lineups_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_lineups_user_fk FOREIGN KEY (published_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who is where: in the draft, and in what was last published. Nobody has two places at one regatta.
CREATE TABLE hub_lineup_seats (
  event_id BIGINT UNSIGNED NOT NULL,
  published BOOLEAN NOT NULL,
  team TINYINT UNSIGNED NOT NULL,             -- which of the college's teams, from 1. 0 for a reserve
  division CHAR(1) NOT NULL,                  -- in team racing the boat. '' for a reserve
  role ENUM('skipper', 'crew', 'reserve') NOT NULL,
  seat TINYINT UNSIGNED NOT NULL,             -- tells crews of one boat, and reserves, apart
  sailor_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (event_id, published, team, division, role, seat),
  UNIQUE KEY hub_lineup_seats_sailor_uq (event_id, published, sailor_id),
  INDEX hub_lineup_seats_sailor_idx (sailor_id, published),
  CONSTRAINT hub_lineup_seats_lineup_fk FOREIGN KEY (event_id) REFERENCES hub_lineups (event_id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT hub_lineup_seats_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
