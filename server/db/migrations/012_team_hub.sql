-- Team hub: private chat and events for a team that turns it on (/teams/{team}/hub).
-- Everything here is separate from the core tables, and nothing public reads it.
--
-- Who is on a team isn't stored: it's the team's managers plus the sailors on its recent rosters
-- (server/db/queries/hub.ts), so access ends as soon as someone leaves either.

-- A team without a row has never turned the hub on. Turning it off keeps everything in it.
CREATE TABLE team_hubs (
  team_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  enabled BOOLEAN NOT NULL,
  changed_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT team_hubs_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT team_hubs_user_fk FOREIGN KEY (changed_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Sailors a manager has shut out of the hub even though they're on a roster.
CREATE TABLE hub_removed_sailors (
  team_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (team_id, sailor_id),
  INDEX hub_removed_sailors_sailor_idx (sailor_id),
  CONSTRAINT hub_removed_sailors_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT hub_removed_sailors_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A practice, meeting and so on, or the team's side of a regatta. A regatta's name and dates are
-- read from `regattas`, so they stay in step with the public site; here it only has the team's own
-- details (when and where to meet, notes, who is going).
-- Dates and times are wall-clock times where the team is, with no time zone.
CREATE TABLE hub_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id BIGINT UNSIGNED NOT NULL,
  regatta_id BIGINT UNSIGNED NULL,
  kind ENUM('regatta', 'practice', 'workout', 'meeting', 'travel', 'social', 'other') NOT NULL,
  title VARCHAR(160) NULL,                    -- NULL for a regatta, as are the dates
  start_date DATE NULL,
  end_date DATE NULL,
  start_time TIME NULL,                       -- NULL: all day (for a regatta: no meeting time set)
  end_time TIME NULL,
  location VARCHAR(255) NULL,
  notes TEXT NULL,
  everyone BOOLEAN NOT NULL DEFAULT FALSE,    -- the whole team is on the roster, now and later
  removed_at DATETIME NULL,                   -- a regatta taken off the calendar (kept so it isn't added again)
  created_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY hub_events_team_regatta_uq (team_id, regatta_id),
  INDEX hub_events_team_dates_idx (team_id, start_date),
  INDEX hub_events_regatta_idx (regatta_id),
  CONSTRAINT hub_events_details_chk CHECK (
    (regatta_id IS NULL AND kind <> 'regatta' AND title IS NOT NULL AND start_date IS NOT NULL AND end_date IS NOT NULL)
    OR (regatta_id IS NOT NULL AND kind = 'regatta' AND title IS NULL AND start_date IS NULL AND end_date IS NULL)
  ),
  CONSTRAINT hub_events_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT hub_events_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE,
  CONSTRAINT hub_events_user_fk FOREIGN KEY (created_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who is on an event's roster, unless it's everyone. A row is a sailor, who may not have an account
-- yet, or the account of a manager who isn't one of the team's sailors (exactly one of the two).
CREATE TABLE hub_event_roster (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  UNIQUE KEY hub_event_roster_sailor_uq (event_id, sailor_id),
  UNIQUE KEY hub_event_roster_user_uq (event_id, user_id),
  INDEX hub_event_roster_sailor_idx (sailor_id),
  INDEX hub_event_roster_user_idx (user_id),
  CONSTRAINT hub_event_roster_one_chk CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT hub_event_roster_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_event_roster_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT hub_event_roster_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A chat channel. Every event has one too (event_id), named after the event and open to its roster.
CREATE TABLE hub_channels (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id BIGINT UNSIGNED NOT NULL,
  event_id BIGINT UNSIGNED NULL,
  name VARCHAR(80) NULL,                      -- NULL for an event's channel
  everyone BOOLEAN NOT NULL DEFAULT FALSE,    -- open to the whole team (unused for an event's channel)
  archived_at DATETIME NULL,                  -- read-only from then on
  created_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY hub_channels_event_uq (event_id),
  INDEX hub_channels_team_idx (team_id),
  CONSTRAINT hub_channels_name_chk CHECK ((event_id IS NULL) = (name IS NOT NULL)),
  CONSTRAINT hub_channels_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT hub_channels_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_channels_user_fk FOREIGN KEY (created_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who is in a private channel. Rows work like hub_event_roster's.
CREATE TABLE hub_channel_members (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  channel_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  UNIQUE KEY hub_channel_members_sailor_uq (channel_id, sailor_id),
  UNIQUE KEY hub_channel_members_user_uq (channel_id, user_id),
  INDEX hub_channel_members_sailor_idx (sailor_id),
  INDEX hub_channel_members_user_idx (user_id),
  CONSTRAINT hub_channel_members_one_chk CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT hub_channel_members_channel_fk FOREIGN KEY (channel_id) REFERENCES hub_channels (id) ON DELETE CASCADE,
  CONSTRAINT hub_channel_members_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT hub_channel_members_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE hub_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  channel_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NULL,                   -- NULL once the author's account is deleted
  body TEXT NOT NULL,                         -- emptied when the message is deleted
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  edited_at DATETIME(3) NULL,
  deleted_at DATETIME(3) NULL,
  INDEX hub_messages_channel_idx (channel_id, id),
  INDEX hub_messages_user_idx (user_id),
  CONSTRAINT hub_messages_channel_fk FOREIGN KEY (channel_id) REFERENCES hub_channels (id) ON DELETE CASCADE,
  CONSTRAINT hub_messages_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- How far each person has read in each channel, for unread counts.
CREATE TABLE hub_reads (
  channel_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  last_message_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (channel_id, user_id),
  INDEX hub_reads_user_idx (user_id),
  CONSTRAINT hub_reads_channel_fk FOREIGN KEY (channel_id) REFERENCES hub_channels (id) ON DELETE CASCADE,
  CONSTRAINT hub_reads_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
