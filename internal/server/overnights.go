package server

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
)

func (s *Server) handleOvernight(w http.ResponseWriter, r *http.Request) {
	if !s.canEdit(w, r) {
		return
	}
	ctx := r.Context()
	trip := tripFrom(ctx).trip
	date := chi.URLParam(r, "date")
	var in struct {
		Location *string `json:"location"`
	}
	if trip.StartDate == "" || date == "" || !validDate(date) || date < trip.StartDate || date > trip.EndDate || decode(r, &in) != nil || in.Location == nil || len([]rune(*in.Location)) > 160 {
		writeErr(w, http.StatusBadRequest, "Expected a trip date and a location of up to 160 characters")
		return
	}
	if err := s.store.SetOvernight(ctx, trip.ID, date, strings.TrimSpace(*in.Location)); err != nil {
		s.fail(w, err, "update overnight")
		return
	}
	s.store.TouchTrip(ctx, trip.ID)
	nights, err := s.store.Overnights(ctx, trip.ID)
	if err != nil {
		s.fail(w, err, "read overnights")
		return
	}
	writeJSON(w, http.StatusOK, nights)
}
