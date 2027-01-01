package server

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestItineraryRescheduleRoundTrip(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Winter", "start_date": "2026-12-20", "end_date": "2027-01-12"})
	base := "/api/v1/trips/" + itoa(trip)
	place := h.create(h.ownerTok, base+"/places", map[string]any{"name": "Museum", "day_date": "2026-12-31", "start_time": "12:30", "lat": 48.1, "lng": 11.5})
	h.create(h.ownerTok, base+"/lodging", map[string]string{"name": "Lodge", "check_in": "2026-12-30", "check_out": "2027-01-03"})
	h.create(h.ownerTok, base+"/transport", map[string]string{"name": "Express", "type": "train", "depart_at": "2027-01-03T09:00", "from_name": "A", "to_name": "B"})
	move := map[string]any{"day": "2027-01-01", "ids": []int64{place}}
	if code, b := h.do(h.ownerTok, "PUT", base+"/places/reorder", move); code != 200 {
		t.Fatalf("move: %d %s", code, b)
	}
	export := func(path string) TripExport {
		code, b := h.do(h.ownerTok, "GET", path+"/export/trip.json", nil)
		var ex TripExport
		if code != 200 || json.Unmarshal(b, &ex) != nil {
			t.Fatalf("export: %d", code)
		}
		if len(ex.Places) != 1 || ex.Places[0].DayDate != "2027-01-01" || ex.Places[0].StartTime != "12:30" ||
			len(ex.Lodging) != 1 || ex.Lodging[0].CheckIn != "2026-12-30" || ex.Lodging[0].CheckOut != "2027-01-03" ||
			len(ex.Transport) != 1 || ex.Transport[0].DepartAt != "2027-01-03T09:00" {
			t.Fatalf("itinerary changed: %s", b)
		}
		return ex
	}
	imported := h.create(h.ownerTok, "/api/v1/import/trip", export(base))
	copyPath := "/api/v1/trips/" + itoa(imported)
	export(copyPath)
	for file, want := range map[string]string{"calendar.ics": "DTSTART:20270101T123000", "trip.gpx": "Museum"} {
		if code, b := h.do(h.ownerTok, "GET", copyPath+"/export/"+file, nil); code != 200 || !strings.Contains(string(b), want) {
			t.Fatalf("%s: %d %s", file, code, b)
		}
	}
}
