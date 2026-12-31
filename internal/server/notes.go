package server

import (
	"errors"
	"net/http"
	"strconv"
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
		revision, err := strconv.Atoi(r.URL.Query().Get("revision"))
		if err != nil || revision < 1 {
			writeErr(w, 400, "A positive note revision is required")
			return
		}
		err = s.store.DeleteNote(ctx, trip, idParam(r, "id"), revision)
		if errors.Is(err, store.ErrConflict) {
			writeErr(w, 409, "This note changed or was deleted. Reload before deleting.")
			return
		}
		if err != nil {
			s.fail(w, err, "delete note")
			return
		}
		s.store.TouchTrip(ctx, trip)
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var in struct {
		Title    *string `json:"title"`
		Body     *string `json:"body"`
		Revision int     `json:"revision"`
	}
	if decode(r, &in) != nil {
		writeErr(w, 400, "Invalid note")
		return
	}
	if in.Title != nil {
		*in.Title = strings.TrimSpace(*in.Title)
	}
	if (in.Title != nil && *in.Title == "") || (r.Method == http.MethodPost && in.Title == nil) {
		writeErr(w, 400, "Enter a note title")
		return
	}
	var n store.TripNote
	var err error
	status := http.StatusOK
	if r.Method == http.MethodPost {
		status = http.StatusCreated
		n.Title = *in.Title
		if in.Body != nil {
			n.Body = *in.Body
		}
		err = s.store.CreateNote(ctx, trip, &n)
	} else {
		if in.Revision < 1 || (in.Title == nil && in.Body == nil) {
			writeErr(w, 400, "Provide a positive revision and a title or body")
			return
		}
		n, err = s.store.UpdateNote(ctx, trip, idParam(r, "id"), in.Revision, in.Title, in.Body)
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
