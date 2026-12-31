package store

import "context"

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

func (s *Store) UpdateNote(ctx context.Context, trip int64, n *TripNote) error {
	res, err := s.DB.ExecContext(ctx, "UPDATE trip_notes SET title=?,body=?,revision=revision+1 WHERE trip_id=? AND id=? AND revision=?", n.Title, n.Body, trip, n.ID, n.Revision)
	if err != nil {
		return err
	}
	if count, _ := res.RowsAffected(); count == 0 {
		return ErrConflict
	}
	n.Revision++
	return nil
}

func (s *Store) DeleteNote(ctx context.Context, trip, id int64) error {
	_, err := s.DB.ExecContext(ctx, "DELETE FROM trip_notes WHERE trip_id=? AND id=?", trip, id)
	return err
}
