-- Private notes a team's managers keep on its sailors. Who can read one is in server/db/queries/coachNotes.ts.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

CREATE TABLE coach_notes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- The team it was written for. It stays with that team if the sailor goes to another.
  team_id BIGINT UNSIGNED NOT NULL,
  sailor_id BIGINT UNSIGNED NOT NULL,
  author_id VARCHAR(36) NOT NULL,
  noted_on DATE NOT NULL,
  body TEXT NOT NULL,
  -- With the team's coaches. Otherwise only its author sees it.
  shared BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX coach_notes_sailor_idx (sailor_id, team_id, noted_on),
  INDEX coach_notes_team_idx (team_id),
  INDEX coach_notes_author_idx (author_id),
  CONSTRAINT coach_notes_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE,
  -- A merge moves them to the record that's kept before it deletes the other (server/db/mergeSailors.ts).
  CONSTRAINT coach_notes_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT coach_notes_author_fk FOREIGN KEY (author_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
