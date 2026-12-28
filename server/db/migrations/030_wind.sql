-- The wind on the days regattas were sailed, for the stats on sailors' profiles (server/db/wind/). Filled by
-- `npm run db:wind` for regattas already over, and by the sync for new ones. Apply this before deploying the code:
-- the old code ignores it, and the new stats pages and sync read it.
--
-- By place and day instead of by regatta, because that's what weather is about: regattas at one venue on one day
-- share a row, and when a venue's position is corrected, or a regatta's dates change, the row that's missing is
-- fetched. Rows nothing uses any more do no harm.
CREATE TABLE wind_days (
  latitude DECIMAL(8, 5) NOT NULL,            -- as in venues
  longitude DECIMAL(8, 5) NOT NULL,
  day DATE NOT NULL,
  -- Knots, over the hours 10:00 to 16:00 there (summarizeDays in shared/utils/wind.ts).
  low TINYINT UNSIGNED NOT NULL,
  high TINYINT UNSIGNED NOT NULL,
  average DECIMAL(4, 1) NOT NULL,
  gust TINYINT UNSIGNED NULL,
  direction VARCHAR(3) NULL,                  -- where it mostly blew from: SW
  fetched_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (latitude, longitude, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
