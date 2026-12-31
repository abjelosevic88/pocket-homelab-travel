package server

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func TestTripNotes(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Notes"})
	other := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Other"})
	base := fmt.Sprintf("/api/v1/trips/%d", trip)
	second := fmt.Sprintf("/api/v1/trips/%d", other)
	call := func(method, path string, body any, want int) []byte {
		t.Helper()
		code, data := h.do(h.ownerTok, method, path, body)
		if code != want {
			t.Fatalf("%s %s: %d %s", method, path, code, data)
		}
		return data
	}
	n := store.TripNote{Title: " Car ", Body: "## Options\n\n|A|B|\n|-|-|\n|1|2|\n"}
	if code, _ := h.do(h.memberTok, "POST", base+"/notes", n); code < 400 {
		t.Fatal("unauthorized write")
	}
	call("POST", base+"/notes", store.TripNote{Title: " "}, 400)
	var saved store.TripNote
	if err := json.Unmarshal(call("POST", base+"/notes", n, 201), &saved); err != nil || saved.Body != n.Body || saved.Title != "Car" || saved.Revision != 1 {
		t.Fatal(saved, err)
	}
	path := fmt.Sprintf("/notes/%d", saved.ID)
	saved.Body += "**Edited**"
	call("PUT", second+path, saved, 409)
	call("DELETE", second+path+"?revision=1", nil, 409)
	call("PUT", base+path, saved, 200)
	call("PUT", base+path, saved, 409)
	var ov struct{ Notes []store.TripNote }
	if err := json.Unmarshal(call("GET", base+"/overview", nil, 200), &ov); err != nil {
		t.Fatal(err)
	}
	if len(ov.Notes) != 1 || ov.Notes[0].Body != saved.Body {
		t.Fatal(ov.Notes)
	}
	call("DELETE", base+path+"?revision=2", nil, 204)
	if notes, err := h.st.ListNotes(t.Context(), trip); err != nil || len(notes) != 0 {
		t.Fatal(notes, err)
	}
}

func TestNoteOrderingAndCopies(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Trip"})
	base := "/api/v1/trips/" + itoa(trip)
	create := func(title string) int64 {
		return h.create(h.ownerTok, base+"/notes", store.TripNote{Title: title, Body: "## " + title})
	}
	a, b := create("A"), create("B")
	if err := h.st.SetTripMember(t.Context(), trip, h.member.ID, "viewer"); err != nil {
		t.Fatal(err)
	}
	reorder := func(token string, ids []int64, want int) {
		t.Helper()
		code, data := h.do(token, "PUT", base+"/notes/reorder", map[string][]int64{"previous": {b, a}, "ids": ids})
		if code != want {
			t.Fatalf("reorder: %d %s", code, data)
		}
	}
	reorder(h.memberTok, []int64{a, b}, 403)
	reorder(h.ownerTok, []int64{a, a}, 400)
	reorder(h.ownerTok, []int64{a, b + 1}, 400)
	reorder(h.ownerTok, []int64{a, b}, 204)
	reorder(h.ownerTok, []int64{b, a}, 409)
	create("C")
	code, data := h.do(h.ownerTok, "GET", base+"/export/trip.json", nil)
	var ex TripExport
	if code != 200 || json.Unmarshal(data, &ex) != nil {
		t.Fatal(code, string(data))
	}
	imported := h.create(h.ownerTok, "/api/v1/import/trip", ex)
	duplicate := h.create(h.ownerTok, base+"/duplicate", map[string]string{"name": "Copy"})
	for _, id := range []int64{trip, imported, duplicate} {
		notes, err := h.st.ListNotes(t.Context(), id)
		if err != nil || len(notes) != 3 {
			t.Fatal(notes, err)
		}
		for i, title := range []string{"C", "A", "B"} {
			if notes[i].Title != title || notes[i].Body != "## "+title || notes[i].Revision != 1 {
				t.Fatalf("trip %d: %+v", id, notes)
			}
		}
	}
}

func TestNotePartialUpdatesAndStaleDelete(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Notes"})
	base := "/api/v1/trips/" + itoa(trip) + "/notes"
	id := h.create(h.ownerTok, base, map[string]string{"title": "Old", "body": "Keep **this**"})
	path := base + "/" + itoa(id)
	check := func(method, query string, body any, want int) []byte {
		t.Helper()
		code, data := h.do(h.ownerTok, method, path+query, body)
		if code != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, query, code, want, data)
		}
		return data
	}
	update := func(fields map[string]any, want store.TripNote) {
		t.Helper()
		var got store.TripNote
		if err := json.Unmarshal(check("PUT", "", fields, 200), &got); err != nil || got != want {
			t.Fatalf("got %+v, want %+v: %v", got, want, err)
		}
	}
	update(map[string]any{"revision": 1, "title": " New "}, store.TripNote{ID: id, Title: "New", Body: "Keep **this**", Revision: 2})
	check("PUT", "", map[string]any{"revision": 1, "body": "stale"}, 409)
	check("PUT", "", map[string]any{"revision": 2, "title": " "}, 400)
	check("PUT", "", map[string]any{"revision": 2}, 400)
	check("PUT", "", map[string]any{"body": "no revision"}, 400)
	update(map[string]any{"revision": 2, "body": "Revised"}, store.TripNote{ID: id, Title: "New", Body: "Revised", Revision: 3})
	check("DELETE", "", nil, 400)
	check("DELETE", "?revision=invalid", nil, 400)
	check("DELETE", "?revision=2", nil, 409)
	notes, err := h.st.ListNotes(t.Context(), trip)
	if err != nil || len(notes) != 1 || notes[0].Body != "Revised" {
		t.Fatal(notes, err)
	}
	update(map[string]any{"revision": 3, "body": ""}, store.TripNote{ID: id, Title: "New", Revision: 4})
	check("DELETE", "?revision=4", nil, 204)
}

func TestNoteCopyFailures(t *testing.T) {
	for _, failure := range []string{"read", "write"} {
		t.Run(failure, func(t *testing.T) {
			h := newIsoHarness(t)
			trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Original"})
			base := "/api/v1/trips/" + itoa(trip)
			h.create(h.ownerTok, base+"/notes", map[string]string{"title": "Last"})
			h.create(h.ownerTok, base+"/notes", map[string]string{"title": "First"})
			code, backup := h.do(h.ownerTok, "GET", base+"/export/trip.json", nil)
			if code != 200 {
				t.Fatal(code, string(backup))
			}
			// The harness owns an isolated database. Fail the second insert to exercise rollback.
			fault := `CREATE TRIGGER reject_note BEFORE INSERT ON trip_notes WHEN NEW.title='Last'
    BEGIN SELECT RAISE(ABORT,'note insert failed'); END`
			if failure == "read" {
				fault = "ALTER TABLE trip_notes RENAME TO inaccessible_notes"
			}
			if _, err := h.st.DB.Exec(fault); err != nil {
				t.Fatal(err)
			}
			if failure == "read" {
				for _, path := range []string{base + "/export/trip.json", "/api/v1/export.json"} {
					if code, _ := h.do(h.ownerTok, "GET", path, nil); code != 500 {
						t.Fatalf("%s: got %d, want 500", path, code)
					}
				}
			} else if code, _ := h.do(h.ownerTok, "POST", "/api/v1/import/trip", json.RawMessage(backup)); code != 500 {
				t.Fatalf("import: got %d, want 500", code)
			}
			if code, _ := h.do(h.ownerTok, "POST", base+"/duplicate", map[string]string{"name": "Copy"}); code != 500 {
				t.Fatalf("duplicate: got %d, want 500", code)
			}
			trips, err := h.st.ListTrips(t.Context(), store.TripFilter{UserID: h.owner.ID, Owned: true})
			if err != nil || len(trips) != 1 || trips[0].ID != trip {
				t.Fatalf("partial trip left behind: %v %v", trips, err)
			}
		})
	}
}
