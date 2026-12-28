-- The team hub: what's planned for a regatta (its roster, cars, notes, and when and where to meet) is for the team's managers
-- alone until they publish it, as its lineup already was.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

ALTER TABLE hub_events
  ADD COLUMN planning BOOLEAN NOT NULL DEFAULT FALSE;     -- only regattas: the team's other events are seen as soon as they're made

-- Coming regattas nobody has been picked for in a way the team could see.
UPDATE hub_events e
  JOIN regattas r ON r.id = e.regatta_id
  LEFT JOIN hub_lineups l ON l.event_id = e.id
   SET e.planning = TRUE
 WHERE r.end_date >= CURRENT_DATE() AND NOT e.everyone AND l.published_at IS NULL
   AND NOT EXISTS(SELECT 1 FROM hub_event_roster p WHERE p.event_id = e.id);
