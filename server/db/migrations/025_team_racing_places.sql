-- Places the scorer of a team racing regatta gave teams whatever the rules say, such as the winner of a bracket's
-- final: [{"entryId": 3, "place": 1, "note": "Won the final 2-1"}]. Apply before deploying.
ALTER TABLE regattas
  ADD COLUMN set_places JSON NULL AFTER tie_orders;
