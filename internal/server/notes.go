package server

import (
	"errors"
	"net/http"
	"strings"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func (s *Server) handleNotes(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	trip := tripFrom(ctx).trip.ID
	if r.Method == http.MethodGet {
		notes, err := s.store.ListNotes(ctx, trip)
		if err != nil {
			s.fail(w, err, "list notes")
			return
		}
		writeJSON(w, 200, notes)
		return
	}
	if !s.canEdit(w, r) {
		return
	}
	if r.Method == http.MethodDelete {
		if err := s.store.DeleteNote(ctx, trip, idParam(r, "id")); err != nil {
			s.fail(w, err, "delete note")
			return
		}
		s.store.TouchTrip(ctx, trip)
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var n store.TripNote
	if decode(r, &n) != nil || strings.TrimSpace(n.Title) == "" {
		writeErr(w, 400, "Enter a note title")
		return
	}
	n.Title = strings.TrimSpace(n.Title)
	var err error
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
		err = s.store.CreateNote(ctx, trip, &n)
	} else {
		n.ID = idParam(r, "id")
		err = s.store.UpdateNote(ctx, trip, &n)
	}
	if errors.Is(err, store.ErrConflict) {
		writeErr(w, 409, "This note changed. Copy your edits before reloading.")
		return
	}
	if err != nil {
		s.fail(w, err, "save note")
		return
	}
	s.store.TouchTrip(ctx, trip)
	writeJSON(w, status, n)
}
