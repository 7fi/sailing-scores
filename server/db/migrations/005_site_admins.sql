-- Site admins can edit any team and regatta, decide any sailor claim, and reopen final regattas.
-- Granted from the command line: npm run db:user -- admin someone@example.com

CREATE TABLE site_admins (
  user_id VARCHAR(36) NOT NULL PRIMARY KEY,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT site_admins_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
