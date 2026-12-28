-- Team racing scored on this site. The tables from 019 hold it the same way they hold techscore's, so the public
-- pages and the rankings read both alike; these columns are what only a scorer here says. Apply before deploying.

-- What the scorer entered for a race: each boat's place, code and points, and who won if that was decided by hand.
-- places, codes, result and the penalties in the race are worked out from it. `note` is public.
ALTER TABLE team_races
  ADD COLUMN entered JSON NULL AFTER codes2,
  ADD COLUMN note VARCHAR(255) NULL AFTER entered;

ALTER TABLE team_rounds
  -- Ended before every race was sailed. `counted` then says whether its results still count (PR 25(c)). A round
  -- that isn't counted and didn't end early is a sail-off.
  ADD COLUMN ended BOOLEAN NOT NULL DEFAULT FALSE,
  -- The first of the places its teams sail for, where the regatta splits up: 1 for a final four, 5 for the next four.
  ADD COLUMN places_from SMALLINT UNSIGNED NULL;

ALTER TABLE regattas
  -- How many teams go on to another round or regatta. A tie across that line calls for a sail-off (PR 25(e)).
  ADD COLUMN qualifying_places SMALLINT UNSIGNED NULL,
  -- Orders the scorer set for ties the rules leave: [{"entryIds": [3, 1, 2], "note": "Coin toss"}]
  ADD COLUMN tie_orders JSON NULL,
  -- Places the scorer gave teams whatever the rules say, such as the winner of a bracket's final:
  -- [{"entryId": 3, "place": 1, "note": "Won the final 2-1"}]
  ADD COLUMN set_places JSON NULL;
