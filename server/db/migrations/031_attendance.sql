-- The team hub: who came to each practice, and the reminders managers send people who haven't answered one.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- When a manager last saved who was there. NULL: nobody has said, which isn't the same as nobody having come.
-- The version goes up with every save, so that of two managers at once the second is told about the first.
ALTER TABLE hub_events
  ADD COLUMN attendance_at DATETIME NULL,
  ADD COLUMN attendance_by VARCHAR(36) NULL,
  ADD COLUMN attendance_version INT UNSIGNED NOT NULL DEFAULT 0,
  ADD CONSTRAINT hub_events_attendance_fk FOREIGN KEY (attendance_by) REFERENCES `user` (id) ON DELETE SET NULL;

-- One row per person who was expected, or came anyway. It doesn't follow the roster: whoever joins or leaves
-- that later, this is who it was about on the day. The person is stored as in hub_event_roster.
CREATE TABLE hub_attendance (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  mark ENUM('there', 'late', 'missed', 'excused') NOT NULL,
  UNIQUE KEY hub_attendance_sailor_uq (event_id, sailor_id),
  UNIQUE KEY hub_attendance_user_uq (event_id, user_id),
  INDEX hub_attendance_sailor_idx (sailor_id),
  INDEX hub_attendance_user_idx (user_id),
  CONSTRAINT hub_attendance_one_chk CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT hub_attendance_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_attendance_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT hub_attendance_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Each time a manager reminded the people who hadn't answered a practice. The emails themselves are rows of
-- `notifications`, about the thing 'event:7:nudge:3' (3 is the id here).
CREATE TABLE hub_reminders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  sent_by VARCHAR(36) NULL,
  sent_at DATETIME NOT NULL,
  people SMALLINT UNSIGNED NOT NULL,          -- how many were emailed
  INDEX hub_reminders_event_idx (event_id, sent_at),
  CONSTRAINT hub_reminders_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_reminders_user_fk FOREIGN KEY (sent_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
