package server

import (
	"net/http"
	"strings"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
	"github.com/go-chi/chi/v5"
)

func overnightInTrip(trip *store.Trip, day string) bool {
	return trip.StartDate != "" && trip.StartDate <= day && day <= trip.EndDate
}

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
	if date == "" || !validDate(date) || decode(r, &in) != nil || in.Location == nil || len([]rune(*in.Location)) > 160 {
		writeErr(w, http.StatusBadRequest, "Expected a valid date and a location of up to 160 characters")
		return
	}
	location := strings.TrimSpace(*in.Location)
	// Shortening a trip can leave saved nights outside its current dates.
	if location != "" && !overnightInTrip(trip, date) {
		writeErr(w, http.StatusBadRequest, "Overnight location must be within the trip dates")
		return
	}
	if err := s.store.SetOvernight(ctx, trip.ID, date, location); err != nil {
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
