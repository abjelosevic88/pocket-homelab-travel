package store

import (
	"context"
	"database/sql"
)

type TripNote struct {
	ID       int64  `json:"id"`
	Title    string `json:"title"`
	Body     string `json:"body"`
	Revision int    `json:"revision"`
}

func (s *Store) ListNotes(ctx context.Context, trip int64) ([]TripNote, error) {
	rows, err := s.DB.QueryContext(ctx, "SELECT id,title,body,revision FROM trip_notes WHERE trip_id=? ORDER BY sort_order, id DESC", trip)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []TripNote{}
	for rows.Next() {
		var n TripNote
		if err := rows.Scan(&n.ID, &n.Title, &n.Body, &n.Revision); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func (s *Store) CreateNote(ctx context.Context, trip int64, n *TripNote) error {
	n.Revision = 1
	return s.DB.QueryRowContext(ctx, `INSERT INTO trip_notes(trip_id,title,body,sort_order)
 SELECT ?,?,?,COALESCE(MIN(sort_order),0)-1 FROM trip_notes WHERE trip_id=? RETURNING id`, trip, n.Title, n.Body, trip).Scan(&n.ID)
}

// CreateTripWithDetails copies notes and overnight locations in the trip transaction.
func (s *Store) CreateTripWithDetails(ctx context.Context, trip *Trip, notes []TripNote, nights map[string]string) error {
	return s.CreateTrip(ctx, trip, func(tx *sql.Tx) error {
		for day, location := range nights {
			if _, err := tx.ExecContext(ctx, "INSERT INTO overnights(trip_id,night,location) VALUES(?,?,?)", trip.ID, day, location); err != nil {
				return err
			}
		}
		for i, n := range notes {
			if _, err := tx.ExecContext(ctx, `INSERT INTO trip_notes(trip_id,title,body,sort_order)
    VALUES (?,?,?,?)`, trip.ID, n.Title, n.Body, i+1); err != nil {
				return err
			}
		}
		return nil
	})
}

// UpdateNote applies only supplied fields and returns the row from the same revision check.
func (s *Store) UpdateNote(ctx context.Context, trip, id int64, revision int, title, body *string) (TripNote, error) {
	var n TripNote
	err := s.DB.QueryRowContext(ctx, `UPDATE trip_notes
  SET title=COALESCE(?,title), body=COALESCE(?,body), revision=revision+1
  WHERE trip_id=? AND id=? AND revision=?
  RETURNING id,title,body,revision`, title, body, trip, id, revision).Scan(&n.ID, &n.Title, &n.Body, &n.Revision)
	if err == sql.ErrNoRows {
		return TripNote{}, ErrConflict
	}
	return n, err
}

func (s *Store) DeleteNote(ctx context.Context, trip, id int64, revision int) error {
	res, err := s.DB.ExecContext(ctx, "DELETE FROM trip_notes WHERE trip_id=? AND id=? AND revision=?", trip, id, revision)
	if err != nil {
		return err
	}
	count, err := res.RowsAffected()
	if err == nil && count == 0 {
		return ErrConflict
	}
	return err
}
