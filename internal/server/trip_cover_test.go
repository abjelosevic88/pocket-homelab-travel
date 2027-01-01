package server

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func TestOverviewDistinguishesCustomCoverFromFallback(t *testing.T) {
	h := newIsoHarness(t)
	id := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Coast"})
	base := fmt.Sprintf("/api/v1/trips/%d", id)
	if err := h.st.CreatePlace(t.Context(), &store.Place{TripID: id, Name: "Beach", ImagePath: "beach.jpg"}); err != nil {
		t.Fatal(err)
	}
	check := func(want bool) {
		t.Helper()
		code, data := h.do(h.ownerTok, "GET", base+"/overview", nil)
		var view struct {
			Trip   store.Trip
			Custom *bool `json:"has_custom_cover"`
		}
		if code != 200 || json.Unmarshal(data, &view) != nil || !view.Trip.HasCover || view.Custom == nil || *view.Custom != want {
			t.Fatalf("expected cover, custom=%v, got %d %s", want, code, data)
		}
	}
	check(false)
	trip, err := h.st.GetTrip(t.Context(), id, h.owner.ID)
	if err != nil {
		t.Fatal(err)
	}
	trip.CoverPath = "cover.jpg"
	if err := h.st.UpdateTrip(t.Context(), trip); err != nil {
		t.Fatal(err)
	}
	check(true)
	if code, _ := h.do(h.ownerTok, "DELETE", base+"/cover", nil); code != 204 {
		t.Fatal(code)
	}
	check(false)
}
