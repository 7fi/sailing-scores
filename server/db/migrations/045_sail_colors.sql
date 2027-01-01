-- The colors of the sails, where the scorer gave any, so that sailors can find their next boat.
-- Apply this before deploying the code: the old code works with it, the new code needs it.
--
-- A color goes with the sail's number, not with a team: [{ "1": "#dc2626", "2": "#dc2626" }]. With two fleets
-- (two_fleets) there's one of these for each, in the order of their names, since both can have a sail 1.
ALTER TABLE rotations ADD COLUMN sail_colors JSON NULL;
