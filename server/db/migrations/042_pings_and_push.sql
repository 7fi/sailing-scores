-- Pings in the team hub's chat, and notifications on people's devices about what only went out by email before.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- Who a message pings, besides everyone. `name` is what stands after the @ in its text, to find it there again once
-- someone has changed their name.
ALTER TABLE hub_messages ADD COLUMN pings_everyone BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE hub_message_pings (
  message_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  name VARCHAR(200) NOT NULL,
  PRIMARY KEY (message_id, user_id),
  INDEX hub_message_pings_user_idx (user_id),
  CONSTRAINT hub_message_pings_message_fk FOREIGN KEY (message_id) REFERENCES hub_messages (id) ON DELETE CASCADE,
  CONSTRAINT hub_message_pings_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A muted channel can still tell someone when they're pinged in it.
ALTER TABLE hub_channel_mutes ADD COLUMN but_pings BOOLEAN NOT NULL DEFAULT FALSE;

-- What someone chose, and what they've been told, for email and for their devices apart. Everything so far was email.
ALTER TABLE notification_opt_outs
  ADD COLUMN via ENUM('email', 'push') NOT NULL DEFAULT 'email' AFTER user_id,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (user_id, via, kind);
ALTER TABLE notifications
  ADD COLUMN via ENUM('email', 'push') NOT NULL DEFAULT 'email' AFTER user_id,
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (user_id, via, kind, thing);

-- What people were told by email lately isn't news to their phones.
INSERT INTO notifications (user_id, via, kind, thing, status, found_at)
SELECT user_id, 'push', kind, thing, 'skipped', found_at FROM notifications WHERE found_at > UTC_TIMESTAMP() - INTERVAL 10 DAY;
