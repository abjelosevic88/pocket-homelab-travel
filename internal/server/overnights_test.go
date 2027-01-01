package server

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestOvernightOverride(t *testing.T) {
	h := newIsoHarness(t)
	ids := h.seedTrip(h.ownerTok, "Spring", "example")
	base := fmt.Sprintf("/api/v1/trips/%d", ids["trip"])
	put := func(tok, day, value string) int {
		code, _ := h.do(tok, "PUT", base+"/overnights/"+day, map[string]string{"location": value})
		return code
	}
	const day = "2026-05-02"
	if put(h.memberTok, day, "Other") == 200 || put(h.ownerTok, "2026-05-06", "Outside") != 400 {
		t.Fatal("invalid write accepted")
	}
	if err := h.st.SetTripMember(t.Context(), ids["trip"], h.member.ID, "viewer"); err != nil {
		t.Fatal(err)
	}
	if put(h.memberTok, day, "Camp") != 403 || put(h.ownerTok, day, strings.Repeat("é", 161)) != 400 {
		t.Fatal("viewer or oversized write accepted")
	}
	if err := h.st.SetTripMember(t.Context(), ids["trip"], h.member.ID, "editor"); err != nil {
		t.Fatal(err)
	}
	if put(h.memberTok, day, "  Camp  ") != 200 {
		t.Fatal("editor could not set overnight")
	}
	code, backup := h.do(h.ownerTok, "GET", base+"/export/trip.json", nil)
	if code != 200 {
		t.Fatal(code)
	}
	imported := h.create(h.ownerTok, "/api/v1/import/trip", json.RawMessage(backup))
	duplicate := h.create(h.ownerTok, base+"/duplicate", map[string]string{"start_date": "2026-06-01"})
	for id, date := range map[int64]string{imported: day, duplicate: "2026-06-02"} {
		nights, err := h.st.Overnights(t.Context(), id)
		if err != nil || nights[date] != "Camp" || len(nights) != 1 {
			t.Fatalf("copied nights: %v %v", nights, err)
		}
	}
	for _, name := range []string{"Tent", "Hut", ""} {
		if code := put(h.ownerTok, day, name); code != 200 {
			t.Fatalf("write returned %d", code)
		}
		code, data := h.do(h.ownerTok, "GET", base+"/overview", nil)
		var view struct {
			Overnights map[string]string
			Lodging    []any
		}
		if code != 200 || json.Unmarshal(data, &view) != nil || view.Overnights[day] != name || len(view.Lodging) != 1 || name == "" && len(view.Overnights) != 0 {
			t.Fatalf("unexpected overview %d %+v", code, view)
		}
	}
}
