package server

import (
	"encoding/json"
	"testing"

	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

func TestJournalFormats(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Journal"})
	base := "/api/v1/trips/" + itoa(trip)
	const body = "# Literal heading\n**stars** and _underscores_\n\n  <tag>  \n"
	plain := h.create(h.ownerTok, base+"/journal", map[string]any{"date": "2026-01-01", "body": body})
	md := h.create(h.ownerTok, base+"/journal", map[string]any{"date": "2026-01-02", "body": body, "markdown": true})
	update := func(id int64, patch map[string]any, markdown bool) {
		t.Helper()
		code, data := h.do(h.ownerTok, "PUT", base+"/journal/"+itoa(id), patch)
		var j store.JournalEntry
		if code != 200 || json.Unmarshal(data, &j) != nil || j.Markdown != markdown || j.Body != body {
			t.Fatalf("update: %d %s", code, data)
		}
	}
	// Older clients can change metadata without changing the rendering mode.
	update(plain, map[string]any{"title": "Edited"}, false)
	update(md, map[string]any{"mood": "😊"}, true)
	latest, err := h.st.LatestJournal(t.Context(), h.owner.ID, 2)
	if err != nil || len(latest) != 2 || !latest[0].Markdown || latest[1].Markdown {
		t.Fatal(latest, err)
	}
	code, data := h.do(h.ownerTok, "GET", base+"/export/trip.json", nil)
	var ex TripExport
	if code != 200 || json.Unmarshal(data, &ex) != nil {
		t.Fatal(code, string(data))
	}
	imported := h.create(h.ownerTok, "/api/v1/import/trip", ex)
	for _, id := range []int64{trip, imported} {
		entries, err := h.st.ListJournal(t.Context(), id)
		if err != nil || len(entries) != 2 || entries[0].Markdown || !entries[1].Markdown || entries[0].Body != body || entries[1].Body != body {
			t.Fatal(id, entries, err)
		}
	}
	update(plain, map[string]any{"markdown": true}, true)
	update(plain, map[string]any{"markdown": false}, false)
}

func TestImportJournalWithoutFormat(t *testing.T) {
	h := newIsoHarness(t)
	const body = `* literal stars *

#1 trip`
	id := h.create(h.ownerTok, "/api/v1/import/trip", map[string]any{
		"trip":    map[string]string{"name": "Old export"},
		"journal": []map[string]string{{"date": "2026-01-01", "body": body}},
	})
	entries, err := h.st.ListJournal(t.Context(), id)
	if err != nil || len(entries) != 1 || entries[0].Markdown || entries[0].Body != body {
		t.Fatal(entries, err)
	}
}
