-- Practices in the team hub: who's coming, and who sails with whom.

ALTER TABLE hub_events
  ADD COLUMN asks_rsvp BOOLEAN NOT NULL DEFAULT FALSE AFTER everyone,  -- everyone on the roster has to say if they're going
  ADD COLUMN has_pairs BOOLEAN NOT NULL DEFAULT FALSE AFTER asks_rsvp; -- off for singlehanded or keelboat practices

-- New practices start with both on, so practices still to come do too.
UPDATE hub_events SET asks_rsvp = TRUE, has_pairs = TRUE WHERE kind = 'practice' AND end_date >= CURRENT_DATE();

-- By account, since answering takes one. No row: not answered yet, or for a coach, going.
CREATE TABLE hub_rsvps (
  event_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  answer ENUM('going', 'maybe', 'not_going') NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id, user_id),
  INDEX hub_rsvps_user_idx (user_id),
  CONSTRAINT hub_rsvps_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_rsvps_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per person in a pair, so nobody can be in two. A pair can have an empty seat; `pair` only
-- tells an event's pairs apart and orders them. The person is stored as in hub_event_roster.
CREATE TABLE hub_pairs (
  event_id BIGINT UNSIGNED NOT NULL,
  pair SMALLINT UNSIGNED NOT NULL,
  seat ENUM('skipper', 'crew') NOT NULL,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  PRIMARY KEY (event_id, pair, seat),
  UNIQUE KEY hub_pairs_sailor_uq (event_id, sailor_id),
  UNIQUE KEY hub_pairs_user_uq (event_id, user_id),
  INDEX hub_pairs_sailor_idx (sailor_id),
  INDEX hub_pairs_user_idx (user_id),
  CONSTRAINT hub_pairs_one_chk CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT hub_pairs_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_pairs_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT hub_pairs_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
