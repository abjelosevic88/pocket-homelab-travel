package server

import (
	"context"
	"net/http"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func (s *Server) reorder(save func(context.Context, int64, []int64, []int64) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.canEdit(w, r) {
			return
		}
		var in struct {
			Previous []int64 `json:"previous"`
			IDs      []int64 `json:"ids"`
		}
		if decode(r, &in) != nil || len(in.IDs) == 0 || len(in.IDs) != len(in.Previous) {
			writeErr(w, 400, "expected the previous and new order")
			return
		}
		remaining := make(map[int64]bool, len(in.Previous))
		for _, id := range in.Previous {
			remaining[id] = true
		}
		for _, id := range in.IDs {
			if !remaining[id] {
				writeErr(w, 400, "invalid or repeated ID")
				return
			}
			delete(remaining, id)
		}
		tripID := tripFrom(r.Context()).trip.ID
		err := save(r.Context(), tripID, in.Previous, in.IDs)
		if err == store.ErrConflict {
			writeErr(w, 409, "The order changed. Try moving the item again.")
			return
		}
		if err != nil {
			s.fail(w, err, "reorder items")
			return
		}
		s.store.TouchTrip(r.Context(), tripID)
		w.WriteHeader(http.StatusNoContent)
	}
}
