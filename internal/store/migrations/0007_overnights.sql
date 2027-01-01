-- Actual sleeping locations can temporarily differ from the reserved base.
CREATE TABLE overnights (
  trip_id INTEGER NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  night TEXT NOT NULL,
  location TEXT NOT NULL,
  PRIMARY KEY (trip_id, night)
);
