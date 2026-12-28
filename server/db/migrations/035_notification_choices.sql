-- Two kinds of notification are off until someone turns them on (NOTIFICATIONS_ON_AT_FIRST in
-- shared/validation/constants.ts), so turning one on has to be stored too. A row is now what someone chose,
-- on or off; no row means they haven't. Every row from before is something they turned off.
-- Apply this before deploying the code: the old code works with it, the new code needs it.
ALTER TABLE notification_opt_outs ADD COLUMN is_on BOOLEAN NOT NULL DEFAULT FALSE AFTER kind;
