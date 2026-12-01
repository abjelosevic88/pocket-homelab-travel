package server

import (
	"net/http"
	"strconv"
	"strings"

	core "github.com/abjelosevic88/pocket-homelab-core/sdk"
	"github.com/abjelosevic88/pocket-homelab-travel/internal/store"
)

// Listed fields only (docs/records.md in pocket-homelab-core): a reader that
// analyses, such as Pocket Insights, reads the person's trips and what is in
// them through GET /api/v1/pocket/records under its own scope pocket:records,
// cut down to the fields below. Like the export, only the trips the person
// owns (shared trips stay with their owners). Never descriptions, notes,
// journal, checklists, documents, photos, addresses, phone numbers, links,
// booking or reservation numbers, seats or flight numbers.

// records is the route's contract (scope, offer); the lists come from
// (*Server).records, bound to the store.
var records = &core.Records{Schema: "1"}

var recordKinds = []struct {
	kind   string
	fields []string
}{
	{"trip", []string{"id", "name", "destination", "city", "country", "start_date", "end_date", "days", "status", "currency", "budget", "spent", "planned",
		"lat", "lng", "timezone", "money_tag", "archived", "created_at", "updated_at"}},
	{"place", []string{"id", "trip_id", "name", "category", "lat", "lng", "day_date", "duration_min", "status", "visited_at", "rating", "price", "currency", "tags", "created_at"}},
	{"stay", []string{"id", "trip_id", "name", "type", "lat", "lng", "check_in", "check_out", "price", "currency", "paid", "rating", "created_at"}},
	{"leg", []string{"id", "trip_id", "type", "name", "carrier", "from_name", "from_lat", "from_lng", "to_name", "to_lat", "to_lng", "depart_at", "arrive_at",
		"distance_km", "price", "currency", "paid", "created_at"}},
	{"expense", []string{"id", "trip_id", "name", "category", "kind", "amount", "currency", "amount_home", "trip_currency", "fx_rate", "date", "source", "money_tx_id",
		"link_kind", "link_id", "created_at"}},
}

// tripRecord is a trip as listed: city and country are read from the
// destination ("Lisbon, Portugal"); spent and planned are its expenses in
// the trip's currency (minor units), as its Budget tab adds them.
type tripRecord struct {
	ID          int64    `json:"id"`
	Name        string   `json:"name"`
	Destination string   `json:"destination"`
	City        string   `json:"city"`
	Country     string   `json:"country"`
	StartDate   string   `json:"start_date"`
	EndDate     string   `json:"end_date"`
	Days        int      `json:"days"`
	Status      string   `json:"status"`
	Currency    string   `json:"currency"`
	Budget      int64    `json:"budget"`
	Spent       int64    `json:"spent"`
	Planned     int64    `json:"planned"`
	Lat         *float64 `json:"lat"`
	Lng         *float64 `json:"lng"`
	Timezone    string   `json:"timezone"`
	MoneyTag    string   `json:"money_tag"`
	Archived    bool     `json:"archived"`
	CreatedAt   string   `json:"created_at"`
	UpdatedAt   string   `json:"updated_at"`
}

type expenseRecord struct {
	store.Expense
	TripCurrency string `json:"trip_currency"`
	MoneyTxID    string `json:"money_tx_id"`
}

// cityCountry splits "Lisbon, Portugal" into its city and country; a
// destination without a comma is neither.
func cityCountry(dest string) (string, string) {
	i := strings.LastIndex(dest, ",")
	if i < 0 {
		return "", ""
	}
	city := strings.TrimSpace(dest[:i])
	if j := strings.Index(city, ","); j >= 0 {
		city = strings.TrimSpace(city[:j])
	}
	return city, strings.TrimSpace(dest[i+1:])
}

// handleRecords serves the route with a fresh reading per request.
func (s *Server) handleRecords(w http.ResponseWriter, r *http.Request) { s.records().Handler()(w, r) }

// records lists the person's own trips and everything in them, read once
// per Records value (handleRecords makes one per request).
func (s *Server) records() *core.Records {
	type all struct {
		kinds map[string]map[string]any
	}
	var cached *all
	read := func(r *http.Request) (*all, error) {
		if cached != nil {
			return cached, nil
		}
		ctx := r.Context()
		u := userFrom(ctx)
		if u == nil {
			return &all{kinds: map[string]map[string]any{}}, nil
		}
		trips, err := s.store.ListTrips(ctx, store.TripFilter{UserID: u.ID, Owned: true})
		if err != nil {
			return nil, err
		}
		out := &all{kinds: map[string]map[string]any{"trip": {}, "place": {}, "stay": {}, "leg": {}, "expense": {}}}
		id := func(n int64) string { return strconv.FormatInt(n, 10) }
		for _, t := range trips {
			places, err := s.store.ListPlaces(ctx, t.ID)
			if err != nil {
				return nil, err
			}
			stays, err := s.store.ListLodging(ctx, t.ID)
			if err != nil {
				return nil, err
			}
			legs, err := s.store.ListTransport(ctx, t.ID)
			if err != nil {
				return nil, err
			}
			exps, err := s.store.ListExpenses(ctx, t.ID)
			if err != nil {
				return nil, err
			}
			tr := tripRecord{ID: t.ID, Name: t.Name, Destination: t.Destination, StartDate: t.StartDate, EndDate: t.EndDate, Days: t.Days, Status: t.Status,
				Currency: t.Currency, Budget: t.Budget, Lat: t.Lat, Lng: t.Lng, Timezone: t.Timezone, MoneyTag: t.FireflyTag, Archived: t.Archived,
				CreatedAt: t.CreatedAt, UpdatedAt: t.UpdatedAt}
			tr.City, tr.Country = cityCountry(t.Destination)
			for _, e := range exps {
				if e.Kind == "actual" {
					tr.Spent += e.AmountHome
				} else {
					tr.Planned += e.AmountHome
				}
				er := expenseRecord{Expense: e, TripCurrency: t.Currency}
				if e.Source == "money" {
					er.MoneyTxID = e.ExternalID
				}
				out.kinds["expense"][id(e.ID)] = er
			}
			out.kinds["trip"][id(t.ID)] = tr
			for _, p := range places {
				out.kinds["place"][id(p.ID)] = p
			}
			for _, l := range stays {
				out.kinds["stay"][id(l.ID)] = l
			}
			for _, x := range legs {
				out.kinds["leg"][id(x.ID)] = x
			}
		}
		cached = out
		return out, nil
	}
	rs := &core.Records{Schema: records.Schema,
		Meta: func(r *http.Request) (map[string]any, error) {
			m := map[string]any{"app": "pocket-travel", "version": Version, "exported_at": store.Now(),
				"money": "minor units of each record's currency; a trip's budget, spent and planned and an expense's amount_home are in the trip's currency"}
			if u := userFrom(r.Context()); u != nil {
				if st, err := s.store.GetSettings(r.Context(), u.ID); err == nil {
					m["home_currency"] = st.HomeCurrency
				}
			}
			return m, nil
		}}
	for _, k := range recordKinds {
		kind := k.kind
		rs.Kinds = append(rs.Kinds, core.RecordKind{Kind: kind, Fields: k.fields, List: func(r *http.Request) (map[string]any, error) {
			a, err := read(r)
			if err != nil {
				return nil, err
			}
			return a.kinds[kind], nil
		}})
	}
	return rs
}
