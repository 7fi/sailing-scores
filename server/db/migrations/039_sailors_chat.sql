-- The team hub: a regatta can have a second chat, for the sailors going and without the coaches.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

ALTER TABLE hub_channels
  ADD COLUMN sailors_only BOOLEAN NOT NULL DEFAULT FALSE,   -- only for an event's channel. Made when a sailor first opens the event.
  ADD UNIQUE KEY hub_channels_event_kind_uq (event_id, sailors_only),
  DROP KEY hub_channels_event_uq;
