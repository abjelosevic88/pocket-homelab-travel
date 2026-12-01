package server

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
)

func (h *isoHarness) recordsAnswer(tok string) (core.RecordList, string) {
	h.t.Helper()
	code, raw := h.do(tok, "GET", core.RecordsPath, nil)
	if code != 200 {
		h.t.Fatalf("GET %s → %d %s", core.RecordsPath, code, raw)
	}
	var out core.RecordList
	if err := json.Unmarshal(raw, &out); err != nil {
		h.t.Fatal(err)
	}
	return out, string(raw)
}

// seedTrip gives a person one trip with a place, a stay, a leg and two
// expenses, every listed field filled and private things beside them.
func (h *isoHarness) seedTrip(tok, name, private string) map[string]int64 {
	h.t.Helper()
	ids := map[string]int64{}
	ids["trip"] = h.create(tok, "/api/v1/trips", map[string]any{"name": name, "destination": "Lisbon, Portugal", "description": private, "notes": private,
		"start_date": "2026-05-01", "end_date": "2026-05-05", "status": "booked", "currency": "EUR", "budget": 150000, "lat": 38.72, "lng": -9.14,
		"timezone": "Europe/Lisbon", "firefly_tag": "lisbon", "link": "https://example.com/" + private})
	base := fmt.Sprintf("/api/v1/trips/%d", ids["trip"])
	ids["place"] = h.create(tok, base+"/places", map[string]any{"name": "Time Out Market", "category": "food", "address": private + " street 1", "lat": 38.707, "lng": -9.146,
		"phone": private, "rating": 4.5, "price": 2500, "currency": "EUR", "day_date": "2026-05-02", "duration_min": 90, "status": "visited", "visited_at": "2026-05-02",
		"booking_ref": private, "tags": "food, market", "notes": private, "description": private, "link": "https://example.com/" + private})
	ids["stay"] = h.create(tok, base+"/lodging", map[string]any{"name": "Hotel Lisboa", "type": "hotel", "address": private + " avenue 2", "lat": 38.71, "lng": -9.13,
		"check_in": "2026-05-01", "check_out": "2026-05-05", "reservation_number": private, "phone": private, "price": 48000, "currency": "EUR", "paid": true,
		"rating": 4.2, "notes": private})
	ids["leg"] = h.create(tok, base+"/transport", map[string]any{"type": "flight", "name": "Flight out", "carrier": "TAP", "number": private, "from_name": "Vienna (VIE)",
		"from_lat": 48.11, "from_lng": 16.57, "to_name": "Lisbon (LIS)", "to_lat": 38.77, "to_lng": -9.13, "depart_at": "2026-05-01T07:00", "arrive_at": "2026-05-01T09:40",
		"booking_ref": private, "seat": private, "price": 21000, "currency": "EUR", "paid": true, "distance_km": 2300, "notes": private})
	ids["expense"] = h.create(tok, base+"/expenses", map[string]any{"name": "Dinner", "category": "food", "amount": 5000, "currency": "USD", "fx_rate": 0.9,
		"kind": "actual", "date": "2026-05-02", "notes": private})
	ids["planned"] = h.create(tok, base+"/expenses", map[string]any{"name": "Museums", "category": "activities", "amount": 3000, "currency": "EUR", "kind": "planned"})
	// a synced one, as the Pocket Money sync keeps it
	if _, err := h.st.DB.ExecContext(context.Background(), `UPDATE expenses SET source = 'money', external_id = '4711', link_kind = 'place', link_id = ? WHERE id = ?`,
		ids["place"], ids["expense"]); err != nil {
		h.t.Fatal(err)
	}
	h.create(tok, base+"/journal", map[string]any{"title": "Day one", "body": private, "date": "2026-05-01"})
	h.upload(tok, base+"/documents")
	return ids
}

func TestRecordsContract(t *testing.T) {
	h := newIsoHarness(t)
	const private = "PRIVATE-c0ffee"
	own := h.seedTrip(h.ownerTok, "Owner Lisbon", private)
	mem := h.seedTrip(h.memberTok, "Member Lisbon", private)

	out, raw := h.recordsAnswer("pcx_owner_records")
	if out.Format != "pocket-records/1" || out.Meta["schema_version"] != "1" || !out.Filtered || !out.Full || out.Meta["app"] != "pocket-travel" || out.Meta["home_currency"] != "EUR" {
		t.Fatalf("answer: %+v", out)
	}
	contract := h.srv.records().Contract()
	seen, ids, filled := map[string]map[string]bool{}, map[string]map[string]bool{}, map[string]map[string]bool{}
	for _, c := range out.Changes {
		if seen[c.Kind] == nil {
			seen[c.Kind], ids[c.Kind], filled[c.Kind] = map[string]bool{}, map[string]bool{}, map[string]bool{}
		}
		ids[c.Kind][c.ID] = true
		for _, p := range core.RecordPaths(c.Record) {
			seen[c.Kind][p] = true
		}
		for k, v := range c.Record.(map[string]any) {
			if v != nil && v != "" {
				filled[c.Kind][k] = true
			}
		}
	}
	for kind, fields := range contract {
		for _, f := range fields {
			if !seen[kind][f] || !filled[kind][f] {
				t.Errorf("%s.%s is listed but not sent with a value", kind, f)
			}
		}
	}
	// only the owner's
	for kind, key := range map[string]string{"trip": "trip", "place": "place", "stay": "stay", "leg": "leg", "expense": "expense"} {
		if !ids[kind][itoa(own[key])] || ids[kind][itoa(mem[key])] {
			t.Errorf("%s: %v (owner %d, member %d)", kind, ids[kind], own[key], mem[key])
		}
	}
	if len(ids["expense"]) != 4 || len(ids["trip"]) != 1 { // two typed in, and the paid stay and leg as costs
		t.Errorf("counts: %v", ids)
	}
	for _, c := range out.Changes {
		r := c.Record.(map[string]any)
		switch c.Kind {
		case "trip":
			if r["city"] != "Lisbon" || r["country"] != "Portugal" || r["planned"].(float64) != 3000 || r["spent"].(float64) <= 0 {
				t.Errorf("trip %v", r)
			}
		case "expense":
			if r["id"].(float64) == float64(own["expense"]) && (r["money_tx_id"] != "4711" || r["trip_currency"] != "EUR" || r["currency"] != "USD") {
				t.Errorf("expense %v", r)
			}
		}
	}
	for _, bad := range []string{private, "private thoughts", "address", "phone", "booking_ref", "reservation_number", "seat", "notes", "description", "ticket", "external_id"} {
		if strings.Contains(raw, bad) {
			t.Errorf("%q went out: %s", bad, raw)
		}
	}

	// pocket:records reaches the route and nothing else; move:export does not reach it
	trip := itoa(own["trip"])
	for _, c := range []struct {
		tok, method, path string
		want              int
	}{
		{"pcx_owner_records", "GET", core.RecordsPath, 200},
		{"pcx_owner_records", "POST", core.RecordsPath, 405},
		{"pcx_owner_records", "GET", "/api/v1/export.json", 403},
		{"pcx_owner_records", "GET", core.PortablePath, 403},
		{"pcx_owner_records", "GET", "/api/v1/trips", 403},
		{"pcx_owner_records", "GET", "/api/v1/trips/" + trip, 403},
		{"pcx_owner_records", "GET", "/api/v1/trips/" + trip + "/export/trip.json", 403},
		{"pcx_owner_records", "GET", "/api/v1/pocket/search?q=lisbon", 403},
		{"pcx_owner_export", "GET", core.RecordsPath, 403},
		{"pcx_owner_export", "GET", "/api/v1/export.json", 200},
		{"pcx_member_trips", "GET", core.RecordsPath, 403},
		{"", "GET", core.RecordsPath, 401},
	} {
		if code, body := h.do(c.tok, c.method, c.path, nil); code != c.want {
			t.Errorf("%s %s %s → %d, want %d (%s)", c.tok, c.method, c.path, code, c.want, body)
		}
	}
	// the member through the link, and signed in, reads their own
	for _, tok := range []string{"pcx_member_records", h.memberTok} {
		got, _ := h.recordsAnswer(tok)
		n := 0
		for _, c := range got.Changes {
			if c.Kind == "trip" {
				n++
				if c.ID != itoa(mem["trip"]) {
					t.Errorf("member sees trip %s", c.ID)
				}
			}
		}
		if n != 1 {
			t.Errorf("member trips: %d", n)
		}
	}
}

func TestRecordsOffer(t *testing.T) {
	h := newIsoHarness(t)
	h.srv.cfg.CoreRegistrationKey = "key"
	if err := h.srv.registerWithCore(context.Background()); err != nil {
		t.Fatal(err)
	}
	m := h.manifest.Load()
	if m == nil {
		t.Fatal("no manifest")
	}
	offers, _ := (*m)["offers"].([]any)
	for _, o := range offers {
		if o.(map[string]any)["scope"] == core.ScopeRecords {
			return
		}
	}
	t.Fatalf("no pocket:records offer in %v", offers)
}

func TestCityCountry(t *testing.T) {
	for in, want := range map[string]string{"Lisbon, Portugal": "Lisbon|Portugal", "Lisbon": "|", "Sintra, Lisbon, Portugal": "Sintra|Portugal", "": "|"} {
		c, k := cityCountry(in)
		if c+"|"+k != want {
			t.Errorf("%q → %s|%s", in, c, k)
		}
	}
}
