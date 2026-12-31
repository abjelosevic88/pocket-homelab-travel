package store

import (
	"context"
	"slices"
)

func (s *Store) ReorderChecklists(ctx context.Context, tripID int64, previous, ids []int64) error {
	return s.reorder(ctx, tripID, previous, ids,
		"SELECT id FROM checklists WHERE trip_id = ? ORDER BY sort_order, id",
		"UPDATE checklists SET sort_order = ? WHERE trip_id = ? AND id = ?")
}

func (s *Store) ReorderNotes(ctx context.Context, tripID int64, previous, ids []int64) error {
	return s.reorder(ctx, tripID, previous, ids,
		"SELECT id FROM trip_notes WHERE trip_id = ? ORDER BY sort_order, id DESC",
		"UPDATE trip_notes SET sort_order = ? WHERE trip_id = ? AND id = ?")
}

// Compare the full trip order and move the rows in the same transaction.
func (s *Store) reorder(ctx context.Context, tripID int64, previous, ids []int64, readOrder, writePosition string) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, readOrder, tripID)
	if err != nil {
		return err
	}
	defer rows.Close()
	var current []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return err
		}
		current = append(current, id)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if !slices.Equal(previous, current) {
		return ErrConflict
	}
	for i, id := range ids {
		if _, err := tx.ExecContext(ctx, writePosition, i+1, tripID, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
