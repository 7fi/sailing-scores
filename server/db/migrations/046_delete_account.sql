-- So that deleting an account leaves what was made with it as it was. Who made something is forgotten then, and until now
-- that was also how to tell regattas made here, and rotations saved here, from ones nobody had touched.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- Someone made it on this site, so neither the sync nor the season's schedule may take it over.
ALTER TABLE regattas ADD COLUMN made_here BOOLEAN NOT NULL DEFAULT FALSE AFTER created_by;
UPDATE regattas SET made_here = TRUE, updated_at = updated_at WHERE created_by IS NOT NULL;

-- Seed data (server/db/fakeRotations.ts), which one posted on techscore wins over.
ALTER TABLE rotations ADD COLUMN made_up BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE rotations SET made_up = TRUE, updated_at = updated_at WHERE updated_by IS NULL;
