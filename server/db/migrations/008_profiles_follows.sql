-- Public profiles for accounts, and following.
--
-- Every account gets a profile at /profile/{slug}. Sailor records already have one
-- (/profile/{sailor slug}); an account that has claimed a sailor uses the sailor's page, and
-- its own slug redirects there. Account slugs and sailor slugs share one namespace, which the
-- code that creates either keeps free of clashes.
CREATE TABLE profiles (
  user_id VARCHAR(36) NOT NULL PRIMARY KEY,
  slug VARCHAR(96) NOT NULL,
  -- Class year for accounts without a claimed sailor; a claimed sailor's own grad_year wins.
  grad_year SMALLINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY profiles_slug_uq (slug),
  CONSTRAINT profiles_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- An account follows a sailor record or another account (exactly one of the two).
CREATE TABLE follows (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  follower_id VARCHAR(36) NOT NULL,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY follows_sailor_uq (follower_id, sailor_id),
  UNIQUE KEY follows_user_uq (follower_id, user_id),
  INDEX follows_sailor_idx (sailor_id),
  INDEX follows_user_idx (user_id),
  CONSTRAINT follows_one_target CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT follows_follower_fk FOREIGN KEY (follower_id) REFERENCES `user` (id) ON DELETE CASCADE,
  CONSTRAINT follows_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT follows_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
