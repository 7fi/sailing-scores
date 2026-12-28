-- The season's schedule from ICSA's and the conferences' public spreadsheets (server/db/schedule), read every six hours by
-- the sync. A coming event becomes a row in regattas that everything else can refer to; what only the schedule knows about
-- it is here. Apply before deploying.

-- The sheets' tabs, so a run doesn't have to ask for the lists of them.
CREATE TABLE schedule_tabs (
  source VARCHAR(12) NOT NULL,
  gid VARCHAR(20) NOT NULL,
  name VARCHAR(120) NOT NULL,
  -- When the sheet's list of tabs was read, and when the tab itself was.
  listed_at DATETIME NOT NULL,
  read_at DATETIME NULL,
  -- Why the last try failed.
  error VARCHAR(255) NULL,
  PRIMARY KEY (source, gid)
);

-- Each event as one sheet lists it. The same regatta can be on ICSA's sheet and several conferences'.
CREATE TABLE schedule_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source VARCHAR(12) NOT NULL,
  -- "s27/peter-wenner-fleet": the same every time the sheet is read, unless the event is renamed.
  event_key VARCHAR(120) NOT NULL,
  gid VARCHAR(20) NOT NULL,
  name VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  -- Null when it wasn't matched to a regatta and isn't added by itself; `note` says why.
  regatta_id BIGINT UNSIGNED NULL,
  note VARCHAR(255) NULL,
  -- Everything the sheet says (ListedEvent in server/db/schedule/event.ts).
  data JSON NOT NULL,
  first_seen_at DATETIME NOT NULL,
  last_seen_at DATETIME NOT NULL,
  -- When it was found to be gone from the sheet.
  gone_at DATETIME NULL,
  UNIQUE KEY schedule_events_key_uq (source, event_key),
  KEY schedule_events_regatta_idx (regatta_id),
  KEY schedule_events_dates_idx (end_date),
  CONSTRAINT schedule_events_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE SET NULL
);

-- An event an admin said isn't this regatta, so they aren't put together again.
CREATE TABLE schedule_event_not (
  event_id BIGINT UNSIGNED NOT NULL,
  regatta_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (event_id, regatta_id),
  KEY schedule_event_not_regatta_idx (regatta_id),
  CONSTRAINT schedule_event_not_event_fk FOREIGN KEY (event_id) REFERENCES schedule_events (id) ON DELETE CASCADE,
  CONSTRAINT schedule_event_not_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
);

-- What the schedule says about a regatta, put together from its events: ICSA's first, the rest from the conferences'.
CREATE TABLE regatta_schedules (
  regatta_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  -- The sheet to link to, and when it was read.
  source VARCHAR(12) NOT NULL,
  gid VARCHAR(20) NOT NULL,
  read_at DATETIME NOT NULL,
  -- Whether the regatta is only here because of the schedule, which then also sets its name, dates, hosts and format.
  -- Not once techscore has it or someone has changed it here.
  owned BOOLEAN NOT NULL,
  -- Local to the venue. `report_time_later` is for the days after the first.
  report_time TIME NULL,
  report_time_later TIME NULL,
  start_time TIME NULL,
  -- The last day to drop out without a penalty, worked out from the text ("1 Month").
  drop_deadline DATE NULL,
  drop_deadline_text VARCHAR(120) NULL,
  format VARCHAR(255) NULL,
  boats VARCHAR(255) NULL,
  place VARCHAR(255) NULL,
  notes TEXT NULL,
  -- [{"conference": "MAISA", "berths": 4}]
  berths JSON NULL,
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  -- When it was found to be gone from every sheet that had it.
  gone_at DATETIME NULL,
  CONSTRAINT regatta_schedules_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regattas (id) ON DELETE CASCADE
);

-- The teams with a berth, waiting for one, or out. Who really sails is in entries, from techscore.
CREATE TABLE regatta_schedule_teams (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  regatta_id BIGINT UNSIGNED NOT NULL,
  -- Null for a code no team here has.
  team_id BIGINT UNSIGNED NULL,
  code VARCHAR(16) NOT NULL,
  -- Whose berth it is, "MAISA".
  conference CHAR(5) NULL,
  -- Which of the school's boats.
  boat TINYINT UNSIGNED NOT NULL,
  -- 'removed' was scheduled or an alternate, and has gone from the list without being among the drops.
  status ENUM('scheduled', 'alternate', 'dropped', 'removed') NOT NULL,
  dropped_on DATE NULL,
  -- In the order listed, which for alternates is who's next.
  position SMALLINT UNSIGNED NOT NULL,
  UNIQUE KEY regatta_schedule_teams_uq (regatta_id, code, boat),
  KEY regatta_schedule_teams_team_idx (team_id, status),
  CONSTRAINT regatta_schedule_teams_regatta_fk FOREIGN KEY (regatta_id) REFERENCES regatta_schedules (regatta_id) ON DELETE CASCADE,
  CONSTRAINT regatta_schedule_teams_team_fk FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

-- Each reading, for /admin/schedule: what was added and changed, and what wasn't recognised.
CREATE TABLE schedule_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  started_at DATETIME NOT NULL,
  finished_at DATETIME NULL,
  -- ScheduleReport in shared/types/schedule.ts
  report JSON NULL
);
