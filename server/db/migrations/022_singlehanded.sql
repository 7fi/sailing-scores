-- Singlehanded regattas, where each boat is one sailor's rather than a team's. They have one division
-- (division_count = 1, scoring = 'standard'), as do some doublehanded and keelboat regattas. Apply this
-- before deploying the code: the old code ignores both columns, the new sync and pages need them.
ALTER TABLE regattas
  ADD COLUMN singlehanded BOOLEAN NOT NULL DEFAULT FALSE AFTER division_count;

-- Who the boat is entered for, in a singlehanded regatta. Null if nobody has said yet. rp_entries still has
-- who sailed each race, which is the same sailor unless someone stood in for them.
ALTER TABLE entries
  ADD COLUMN sailor_id BIGINT UNSIGNED NULL AFTER name,
  ADD INDEX entries_sailor_idx (sailor_id),
  ADD CONSTRAINT entries_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE SET NULL;

-- Keelboats take more than one crew. New ones get this from crewCount() in server/db/import/build.ts.
UPDATE boat_classes SET crew_count = 3 WHERE crew_count = 1 AND name IN ('J-70', 'J-22', 'J-80', 'Sonar', 'Colgate 26', 'Match Race 3-4');
UPDATE boat_classes SET crew_count = 9 WHERE crew_count = 1 AND name IN ('Catalina 37', 'Navy 44');

-- The rankings get a list of those who sail singlehanded (ratings/README.md).
ALTER TABLE sailor_rankings MODIFY role ENUM('skipper', 'crew', 'singlehanded') NOT NULL;
ALTER TABLE rating_changes MODIFY role ENUM('skipper', 'crew', 'singlehanded') NOT NULL;
