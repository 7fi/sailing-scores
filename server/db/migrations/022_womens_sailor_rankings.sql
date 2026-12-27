-- The women's skipper, crew and pair lists: the place each has among women with 15 races in women's
-- regattas, by the rating they already have. Null for everyone else. Empty until the rankings job runs again.
--
-- An early copy of 020_rankings.sql had these columns, so each table gets them only if it doesn't yet.
SET @columns = 'ADD COLUMN women_position SMALLINT UNSIGNED NULL AFTER worst_position,
                ADD COLUMN women_best_position SMALLINT UNSIGNED NULL AFTER women_position,
                ADD COLUMN women_worst_position SMALLINT UNSIGNED NULL AFTER women_best_position';

SET @missing = NOT EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'sailor_rankings' AND column_name = 'women_position');
SET @change = IF(@missing, CONCAT('ALTER TABLE sailor_rankings ', @columns), 'DO 0');
PREPARE change_table FROM @change;
EXECUTE change_table;
DEALLOCATE PREPARE change_table;

SET @missing = NOT EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'pair_rankings' AND column_name = 'women_position');
SET @change = IF(@missing, CONCAT('ALTER TABLE pair_rankings ', @columns), 'DO 0');
PREPARE change_table FROM @change;
EXECUTE change_table;
DEALLOCATE PREPARE change_table;
