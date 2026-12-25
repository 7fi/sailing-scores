-- Hosei University was imported as two teams, because techscore's link for it changed from HOSEI to
-- hosei. The import now reads links in lowercase; this combines the two it had already made, keeping
-- /teams/hosei. Does nothing on a database that has only one (or neither).
START TRANSACTION;

SET @keep = (SELECT id FROM teams WHERE slug = 'hosei' AND school_name LIKE 'Hosei%');
SET @gone = (SELECT id FROM teams WHERE slug = 'hosei-2' AND school_name LIKE 'Hosei%' AND @keep IS NOT NULL);

UPDATE entries SET team_id = @keep WHERE team_id = @gone;
UPDATE sailors SET team_id = @keep WHERE team_id = @gone;
UPDATE sailor_merges SET team_id = @keep WHERE team_id = @gone;
-- IGNORE: a row the kept team already has is left behind, and goes with the other team.
UPDATE IGNORE roster_entries SET team_id = @keep WHERE team_id = @gone;
UPDATE IGNORE regatta_hosts SET team_id = @keep WHERE team_id = @gone;
UPDATE IGNORE team_managers SET team_id = @keep WHERE team_id = @gone;

-- Techscore's later name for it is misspelled ("Hosei Univerisity").
UPDATE teams SET school_name = 'Hosei' WHERE id = @keep AND @gone IS NOT NULL;
DELETE FROM teams WHERE id = @gone;

COMMIT;
