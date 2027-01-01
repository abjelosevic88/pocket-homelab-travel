package store

import "context"

func (s *Store) Overnights(ctx context.Context, trip int64) (map[string]string, error) {
	rows, err := s.DB.QueryContext(ctx, "SELECT night, location FROM overnights WHERE trip_id=?", trip)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	nights := map[string]string{}
	for rows.Next() {
		var date, location string
		if err := rows.Scan(&date, &location); err != nil {
			return nil, err
		}
		nights[date] = location
	}
	return nights, rows.Err()
}

func (s *Store) SetOvernight(ctx context.Context, trip int64, date, location string) error {
	if location == "" {
		_, err := s.DB.ExecContext(ctx, "DELETE FROM overnights WHERE trip_id=? AND night=?", trip, date)
		return err
	}
	_, err := s.DB.ExecContext(ctx, `INSERT INTO overnights(trip_id,night,location) VALUES(?,?,?)
 ON CONFLICT(trip_id,night) DO UPDATE SET location=excluded.location`, trip, date, location)
	return err
}
