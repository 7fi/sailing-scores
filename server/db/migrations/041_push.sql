-- Notifications on people's devices (web push) about new messages in the team hub's chat.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- A browser that gets them. It belongs to the session it was turned on in, so logging out, a new password or deleting the
-- account ends it. `endpoint` is the address at the browser's push service, and the keys encrypt what's sent there.
CREATE TABLE push_devices (
  session_id VARCHAR(36) NOT NULL PRIMARY KEY,
  endpoint VARCHAR(1024) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  p256dh VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  auth VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY push_devices_endpoint_uq (endpoint),
  CONSTRAINT push_devices_session_fk FOREIGN KEY (session_id) REFERENCES `session` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Channels someone doesn't want to be notified about, on any of their devices.
CREATE TABLE hub_channel_mutes (
  channel_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  PRIMARY KEY (channel_id, user_id),
  INDEX hub_channel_mutes_user_idx (user_id),
  CONSTRAINT hub_channel_mutes_channel_fk FOREIGN KEY (channel_id) REFERENCES hub_channels (id) ON DELETE CASCADE,
  CONSTRAINT hub_channel_mutes_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
