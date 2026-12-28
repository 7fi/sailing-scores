-- Email notifications (server/notifications/): what each account wants, and what it has been sent.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- Every kind of notification is on until someone turns it off, so only that is stored. Kinds are
-- NOTIFICATION_KINDS in shared/validation/constants.ts, or 'all' for everything.
CREATE TABLE notification_opt_outs (
  user_id VARCHAR(36) NOT NULL,
  kind VARCHAR(24) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, kind),
  CONSTRAINT notification_opt_outs_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- When the job first saw a regatta final, or a practice asking who's coming. Nothing else says: the sync
-- dates every regatta's finalized_at to the evening of its last day. `silent` ones were already so when
-- notifications were first turned on, and nobody is told. The 'start' row (ref_id 0) says that has happened.
CREATE TABLE notification_news (
  about ENUM('start', 'regatta', 'practice') NOT NULL,
  ref_id BIGINT UNSIGNED NOT NULL,
  silent BOOLEAN NOT NULL,
  seen_at DATETIME NOT NULL,
  PRIMARY KEY (about, ref_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row for each thing to tell someone, kept after it's sent. The key is what makes sure nobody is told
-- twice. `thing` is what it's about, e.g. 'regatta:12' or 'event:7:reminder' (server/notifications/rules.ts).
CREATE TABLE notifications (
  user_id VARCHAR(36) NOT NULL,
  kind VARCHAR(24) NOT NULL,
  thing VARCHAR(64) NOT NULL,
  -- skipped: they had it turned off, hadn't confirmed their address, or it was old news when it could go out.
  status ENUM('waiting', 'sent', 'skipped', 'failed') NOT NULL,
  found_at DATETIME NOT NULL,
  -- The email it goes out in, with whatever else of its kind there is to say. Set from its first try, so that
  -- every other try is the same email, and anything newer goes in the next.
  batch CHAR(36) NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  first_try_at DATETIME NULL,
  try_after DATETIME NULL,
  sent_at DATETIME NULL,
  error VARCHAR(255) NULL,
  PRIMARY KEY (user_id, kind, thing),
  INDEX notifications_status_idx (status),
  CONSTRAINT notifications_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- When someone was put on an event's roster. NULL for everyone already on one: the default is added
-- afterwards so that it only applies to new rows.
ALTER TABLE hub_event_roster
  ADD COLUMN added_at DATETIME NULL,
  ADD INDEX hub_event_roster_added_idx (added_at);
ALTER TABLE hub_event_roster ALTER COLUMN added_at SET DEFAULT (CURRENT_TIMESTAMP);
