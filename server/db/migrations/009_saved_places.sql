-- Places from the weather search (Open-Meteo / GeoNames) that a user has saved.
--
-- The place itself lives in Open-Meteo; its name, region and position are copied here when it is
-- saved, so lists of saved places (and their wind now) don't need a geocoding call per place.
-- Saved places are private: only their owner sees them.
CREATE TABLE saved_places (
  user_id VARCHAR(36) NOT NULL,
  -- GeoNames id, as in /details/{id}
  place_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  -- State or province
  admin1 VARCHAR(200) NULL,
  country VARCHAR(100) NULL,
  country_code CHAR(2) NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, place_id),
  CONSTRAINT saved_places_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
