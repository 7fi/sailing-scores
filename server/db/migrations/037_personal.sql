-- What an account's own pages go by. Apply before deploying; the code from before works with it.

-- What someone said they're here for when they registered (pages/welcome.vue), or that they skipped the question. It
-- decides what the home page suggests. Null: they never got to it.
ALTER TABLE profiles
  ADD COLUMN started_as ENUM('sailor', 'coach', 'spectator', 'skipped') NULL AFTER grad_year;

-- The private address of someone's calendar (server/calendar/address.ts). The address is this key and a signature made
-- with the site's secret, so the table alone doesn't give anyone's away. Replacing the key ends the old address.
CREATE TABLE calendar_feeds (
  user_id VARCHAR(36) NOT NULL PRIMARY KEY,
  feed_key CHAR(22) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME NOT NULL,
  -- The last time a calendar asked for it, to the hour.
  read_at DATETIME NULL,
  UNIQUE KEY calendar_feeds_key_uq (feed_key),
  CONSTRAINT calendar_feeds_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
);
