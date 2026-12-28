-- Requests to manage a team ("I coach this team"), from its public page. A site admin decides, or someone who
-- manages the team already (server/db/queries/teamRequests.ts).
-- Apply this before deploying the code: the old code works with it, the new code needs it.

CREATE TABLE team_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  team_id BIGINT UNSIGNED NOT NULL,
  user_id VARCHAR(36) NOT NULL,
  role ENUM('coach', 'captain', 'manager') NOT NULL,
  -- What they wrote for whoever decides.
  note VARCHAR(500) NOT NULL DEFAULT '',
  -- Withdrawn ones are kept, because asking has a limit.
  status ENUM('pending', 'approved', 'rejected', 'withdrawn') NOT NULL DEFAULT 'pending',
  decided_by VARCHAR(36) NULL,
  decided_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Null once it's decided, so the key below allows one open request per person and team, and any number of old ones.
  is_open BOOLEAN GENERATED ALWAYS AS (IF(status = 'pending', TRUE, NULL)) VIRTUAL,
  UNIQUE KEY team_requests_open_uq (user_id, team_id, is_open),
  INDEX team_requests_status_idx (status, team_id),
  CONSTRAINT team_requests_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  CONSTRAINT team_requests_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE,
  CONSTRAINT team_requests_decider_fk FOREIGN KEY (decided_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
