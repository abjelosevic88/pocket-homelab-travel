package server

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func TestWorldClocks(t *testing.T) {
	h := newIsoHarness(t)
	id := h.seedTrip(h.ownerTok, "Test", "trail")["trip"]
	base := fmt.Sprintf("/api/v1/trips/%d", id)
	save := func(token string, prefs store.WorldClocks, want int) {
		t.Helper()
		if code, b := h.do(token, "PUT", base+"/world-clocks", prefs); code != want {
			t.Fatalf("save returned %d, want %d: %s", code, want, b)
		}
	}
	check := func(token string, want store.WorldClocks) {
		t.Helper()
		code, b := h.do(token, "GET", base+"/overview", nil)
		var result struct {
			Clocks store.WorldClocks `json:"world_clocks"`
		}
		if code != 200 || json.Unmarshal(b, &result) != nil || !reflect.DeepEqual(result.Clocks, want) {
			t.Fatalf("overview returned %d, clocks %#v, want %#v", code, result.Clocks, want)
		}
	}
	defaults := store.WorldClocks{Mode: "smart", Items: []store.Clock{}}
	prefs := store.WorldClocks{Mode: "all", Items: []store.Clock{{Label: "Home", Zone: "Europe/Zurich"}, {Label: "Tokyo", Zone: "Asia/Tokyo"}}}
	check(h.ownerTok, defaults)
	save(h.memberTok, prefs, 404)
	if code, b := h.do(h.ownerTok, "PUT", base+"/members", map[string]any{"members": []any{map[string]any{"user_id": h.member.ID, "role": "viewer"}}}); code != 200 {
		t.Fatal(string(b))
	}
	save(h.memberTok, prefs, 200)
	for _, bad := range []store.WorldClocks{
		{Mode: "unknown", Items: prefs.Items},
		{Mode: "smart"},
		{Mode: "smart", Items: make([]store.Clock, 13)},
		{Mode: "smart", Items: []store.Clock{{Label: "Home", Zone: "Nowhere"}}},
		{Mode: "smart", Items: []store.Clock{{Label: " ", Zone: "UTC"}}},
		{Mode: "smart", Items: []store.Clock{{Label: strings.Repeat("x", 41), Zone: "UTC"}}},
	} {
		save(h.memberTok, bad, 400)
	}
	check(h.memberTok, prefs)
	check(h.ownerTok, defaults)

	// Simulate a new trip with a recycled ID.
	other := &store.Trip{ID: id, CreatedAt: "2031-01-01T00:00:00Z"}
	got, err := h.st.WorldClocks(t.Context(), h.member.ID, other)
	if err != nil || !reflect.DeepEqual(got, defaults) {
		t.Fatalf("reused trip ID: %+v, %v", got, err)
	}

	prefs.Mode = "hidden"
	save(h.memberTok, prefs, 200)
	check(h.memberTok, prefs)
	save(h.memberTok, defaults, 200)
	check(h.memberTok, defaults)
}
