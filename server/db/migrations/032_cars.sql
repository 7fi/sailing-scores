-- The team hub: cars for an event, and who rides in which.
-- Apply this before deploying the code: the old code works with it, the new code needs it.

-- Off, or who fills the seats: everyone picks their own, or the team's managers assign them. Turning it off keeps the cars.
ALTER TABLE hub_events
  ADD COLUMN cars ENUM('off', 'pick', 'assigned') NOT NULL DEFAULT 'off' AFTER has_pairs;

-- A car is for the whole trip for now. `trip`, here and below, leaves room for going and coming back to differ.
CREATE TABLE hub_cars (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  trip ENUM('both', 'there', 'back') NOT NULL DEFAULT 'both',
  sailor_id BIGINT UNSIGNED NULL,             -- whose it is, stored as in hub_event_roster. Neither for a rental or the team's van
  user_id VARCHAR(36) NULL,
  name VARCHAR(80) NULL,                      -- what to call one that's nobody's: "Rental van"
  driver_name VARCHAR(80) NULL,               -- a driver who isn't on the roster, such as a parent. Others are in hub_car_people
  seats TINYINT UNSIGNED NOT NULL,            -- for passengers
  leaves_day SMALLINT NOT NULL DEFAULT 0,     -- counted from the event's first day, so that it moves along with it: -1 is the day before
  leaves_at TIME NULL,
  leaves_from VARCHAR(255) NULL,
  note VARCHAR(500) NULL,
  created_by VARCHAR(36) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX hub_cars_event_idx (event_id),
  CONSTRAINT hub_cars_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_cars_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE SET NULL,
  CONSTRAINT hub_cars_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE SET NULL,
  CONSTRAINT hub_cars_created_fk FOREIGN KEY (created_by) REFERENCES `user` (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One row per person who has said or been told how they get there, so nobody can be in two cars. No car: they
-- get there another way. A car's passengers are in the order they got their seats (id).
CREATE TABLE hub_car_people (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NOT NULL,
  trip ENUM('both', 'there', 'back') NOT NULL DEFAULT 'both',
  car_id BIGINT UNSIGNED NULL,
  driver BOOLEAN NOT NULL DEFAULT FALSE,
  sailor_id BIGINT UNSIGNED NULL,
  user_id VARCHAR(36) NULL,
  UNIQUE KEY hub_car_people_sailor_uq (event_id, trip, sailor_id),
  UNIQUE KEY hub_car_people_user_uq (event_id, trip, user_id),
  INDEX hub_car_people_car_idx (car_id),
  INDEX hub_car_people_sailor_idx (sailor_id),
  INDEX hub_car_people_user_idx (user_id),
  CONSTRAINT hub_car_people_one_chk CHECK ((sailor_id IS NULL) <> (user_id IS NULL)),
  CONSTRAINT hub_car_people_event_fk FOREIGN KEY (event_id) REFERENCES hub_events (id) ON DELETE CASCADE,
  CONSTRAINT hub_car_people_car_fk FOREIGN KEY (car_id) REFERENCES hub_cars (id) ON DELETE CASCADE,
  CONSTRAINT hub_car_people_sailor_fk FOREIGN KEY (sailor_id) REFERENCES sailors (id) ON DELETE CASCADE,
  CONSTRAINT hub_car_people_user_fk FOREIGN KEY (user_id) REFERENCES `user` (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
