package server

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

// Viewers can also change their own display preferences.
func (s *Server) handleWorldClocks(w http.ResponseWriter, r *http.Request) {
	var clocks store.WorldClocks
	if decode(r, &clocks) != nil || clocks.Items == nil || len(clocks.Items) > 12 || (clocks.Mode != "smart" && clocks.Mode != "all" && clocks.Mode != "hidden") {
		writeErr(w, http.StatusBadRequest, "choose a display mode and up to 12 clocks")
		return
	}
	for i := range clocks.Items {
		c := &clocks.Items[i]
		c.Label = strings.TrimSpace(c.Label)
		c.Zone = strings.TrimSpace(c.Zone)
		if c.Label == "" || utf8.RuneCountInString(c.Label) > 40 {
			writeErr(w, http.StatusBadRequest, "each clock needs a label of up to 40 characters")
			return
		}
		if _, err := time.LoadLocation(c.Zone); err != nil || c.Zone == "" || c.Zone == "Local" {
			writeErr(w, http.StatusBadRequest, "choose a valid IANA time zone")
			return
		}
	}
	ctx := r.Context()
	if err := s.store.SaveWorldClocks(ctx, userFrom(ctx).ID, tripFrom(ctx).trip, clocks); err != nil {
		s.fail(w, err, "save world clocks")
		return
	}
	writeJSON(w, http.StatusOK, clocks)
}
