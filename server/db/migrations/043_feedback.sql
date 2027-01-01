-- What people write from the contact page: bugs, questions and ideas, for the site's admins (server/db/queries/feedback.ts).
-- Apply this before deploying the code: the old code works with it, the new code needs it.

CREATE TABLE feedback (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- FEEDBACK_KINDS in shared/validation/constants.ts.
  kind VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  -- Where to answer, if they gave one. It doesn't have to be their account's.
  email VARCHAR(254) NULL,
  -- The page of the site they came from, unless they left it out.
  page VARCHAR(500) NULL,
  -- NULL for someone without an account, or once it's deleted.
  user_id VARCHAR(36) NULL,
  -- When an admin was done with it. NULL: it's waiting.
  done_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX feedback_done_idx (done_at),
  CONSTRAINT feedback_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
