package server

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestChecklistTagsAndCopies(t *testing.T) {
	h := newIsoHarness(t)
	trip := h.create(h.ownerTok, "/api/v1/trips", map[string]string{"name": "Road trip"})
	base := "/api/v1/trips/" + itoa(trip)
	id := h.create(h.ownerTok, base+"/checklists", map[string]any{
		"name": "Supplies", "kind": "shopping", "items": []string{"Water"}, "tags": []string{" Car ", "car", "", "Gear"},
	})
	path := base + "/checklists/" + itoa(id)
	lists, err := h.st.ListChecklists(t.Context(), trip)
	if err != nil || len(lists) == 0 {
		t.Fatal(err)
	}
	list := lists[len(lists)-1]
	if !slices.Equal(list.Tags, []string{"Car", "Gear"}) {
		t.Fatal(list.Tags)
	}
	if err := h.st.SetTripMember(t.Context(), trip, h.member.ID, "viewer"); err != nil {
		t.Fatal(err)
	}
	tags := map[string]any{"tags": []string{"Travel", "car"}}
	if code, _ := h.do(h.memberTok, "PUT", path+"/tags", tags); code != 403 {
		t.Fatal(code)
	}
	if code, _ := h.do(h.ownerTok, "PUT", path+"/tags", tags); code != 200 {
		t.Fatal(code)
	}
	if code, _ := h.do(h.ownerTok, "PUT", path, map[string]string{"name": "Buy", "kind": "shopping"}); code != 200 {
		t.Fatal(code)
	}
	code, b := h.do(h.ownerTok, "GET", base+"/export/trip.json", nil)
	var ex TripExport
	if code != 200 || json.Unmarshal(b, &ex) != nil {
		t.Fatalf("export failed: %d", code)
	}
	imported := h.create(h.ownerTok, "/api/v1/import/trip", ex)
	duplicate := h.create(h.ownerTok, base+"/duplicate", map[string]string{"name": "Next trip"})
	for _, tid := range []int64{trip, imported, duplicate} {
		got, err := h.st.ListChecklists(t.Context(), tid)
		if err != nil || len(got) != len(lists) {
			t.Fatalf("trip %d: %v, %v", tid, got, err)
		}
		c := got[len(got)-1]
		if c.Name != "Buy" || c.Kind != "shopping" || !slices.Equal(c.Tags, []string{"Travel", "car"}) || len(c.Items) != 1 || c.Items[0].Text != "Water" {
			t.Fatalf("trip %d: %+v", tid, c)
		}
	}
	if code, _ := h.do(h.ownerTok, "PUT", path+"/tags", map[string]any{"tags": []string{}}); code != 200 {
		t.Fatal(code)
	}
	got, err := h.st.ListChecklists(t.Context(), trip)
	if err != nil || len(got[len(got)-1].Tags) != 0 {
		t.Fatal("tags not cleared", err)
	}
}
