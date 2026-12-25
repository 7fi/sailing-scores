-- Place pages (/details/{id}) and saved places are gone, and with them the GeoNames id of each venue's
-- town and the index that found venues near a place. Deploy the code first: older code reads place_id.
DROP TABLE saved_places;

ALTER TABLE venues
  DROP INDEX venues_location_idx,
  DROP COLUMN place_id;
