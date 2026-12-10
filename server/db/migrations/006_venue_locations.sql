-- Where each venue is, for its map, its weather (Open-Meteo, by coordinates) and "nearby" lookups.
-- place_id is the Open-Meteo geocoding (GeoNames) id of the town the venue is in, so the venue
-- can link to that place's /details page.

ALTER TABLE venues
  ADD COLUMN latitude DECIMAL(8,5) NULL AFTER state,
  ADD COLUMN longitude DECIMAL(8,5) NULL AFTER latitude,
  ADD COLUMN place_id INT UNSIGNED NULL AFTER longitude,
  ADD INDEX venues_location_idx (latitude, longitude);
