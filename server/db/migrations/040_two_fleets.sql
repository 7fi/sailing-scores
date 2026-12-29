-- Two fleets of boats at one venue (FJs and 420s): one division sails each, and they switch now and then.
-- Apply this before deploying the code: the old code works with it, the new code needs it.
--
-- NULL when every division sails the same boats. Otherwise { "names": ["FJ", "420"], "every": 2, "after": [] }: A division
-- starts in the first and B in the second. They switch every so many races, or (every is null) after the races listed,
-- which are the last of each day. A division's rows in rotation_sails are the first boats in the fleet it starts in.
ALTER TABLE rotations ADD COLUMN two_fleets JSON NULL;
