# API

All endpoints live under `/api/v1`. Authenticate with the session cookie (the UI) or a token from Settings → API tokens: `Authorization: Bearer pt_…` (or `X-API-Key`). Amounts are integers in minor units (`1250` = 12.50 EUR, `1500` = ¥1500).

## Trips

| Method | Path | |
|---|---|---|
| GET | `/trips?archived=0&q=` | The caller's own trips and the ones shared with them, with counts. Everyone else's trips answer 404, admins included |
| POST | `/trips` | Create: `name`, `destination`, `start_date`, `end_date`, `currency`, `budget`, `firefly_tag` (the Money tag), … |
| GET/PUT/DELETE | `/trips/{id}` | |
| GET | `/trips/{id}/overview` | Everything: trip, places, lodging, transport, expenses, notes, checklists, journal, documents, budget, integrations |
| PUT | `/trips/{id}/members` | `{members:[{user_id, role}]}` (owner only) |
| POST | `/trips/{id}/cover` | multipart `file` |
| POST | `/trips/{id}/duplicate` | `{name, start_date}` |
| POST | `/trips/{id}/refresh` | Drop caches, re-sync the costs from Pocket Money |

## Overnight locations

The overview includes an `overnights` map of local dates to sleeping locations. Owners and editors can use `PUT /trips/{id}/overnights/{YYYY-MM-DD}` with `{"location":"Lake camp"}` for a date within the trip (up to 160 characters). An empty string clears that night, even if the trip has since been shortened and the date is now outside the trip. The response is the updated map. Lodging reservations remain unchanged.

JSON backups include these locations. Duplicating a trip copies only locations within the current trip dates and shifts them with the start date.

## World clocks

`GET /trips/{id}/overview` includes the caller's `world_clocks`. Anyone with access to the trip, including a viewer, can replace their own preferences with `PUT /trips/{id}/world-clocks`.

```json
{"mode":"smart","items":[{"label":"Vancouver","zone":"America/Vancouver"},{"label":"Home","zone":"Europe/Zurich"}]}
```

Choose `smart` to show non-local clocks first, `all` to preserve the saved order or `hidden` to hide the strip. Use up to 12 clocks with IANA time zones and labels of 1–40 characters. An empty list clears the clocks.

## Items

`/trips/{id}/places`, `/lodging`, `/transport`, `/expenses`, `/journal`, `/documents` — `GET` list, `POST` create, `PUT /{itemId}` update (only sent fields change), `DELETE /{itemId}`.

- `PUT /trips/{id}/places/reorder` `{day:"2026-08-02", ids:[…]}` moves places onto a day in order (`day:""` = unscheduled).
- Place photos: `GET /trips/{id}/places/{pid}/photos`, `POST …/photos` (multipart `file`), `POST …/photos/find` (Wikipedia/Commons lookup), `POST /trips/{id}/places/photos/find-missing` (background, every place without photos), `GET /trips/{id}/places/photos/{photoID}` (file), `DELETE …/photos/{photoID}`, `POST …/photos/{photoID}/cover`. `POST /trips/{id}/places/{pid}/image` and `/lodging/{lid}/image` still accept a single multipart `file`.
- `/trips/{id}/checklists` `POST {name, kind, template, items[]}`; `POST /checklists/{cid}/items {text}` (multi-line = several items); `PUT /checklists/items/{iid} {done, text}`.
- `POST /trips/{id}/documents` — multipart `file`, `kind`, `name`.

## Trip notes and journal

The trip overview includes `notes` in sidebar order. A note has `id`, `title`, `body` (Markdown) and `revision`. Trip members can read notes. Owners and editors can change them.

| Method | Path | Request and result |
|---|---|---|
| GET | `/trips/{id}/notes` | List notes in sidebar order. |
| POST | `/trips/{id}/notes` | Send `{"title":"Route","body":"## Day one"}`. The title must contain text. The body defaults to an empty string. Returns the new note at revision 1 and places it first. |
| PUT | `/trips/{id}/notes/{noteId}` | Send the current `revision` and at least one of `title` or `body`. For example, `{"revision":1,"title":"New route"}` keeps the body. An empty body string clears it. Returns the updated note with its revision incremented. |
| DELETE | `/trips/{id}/notes/{noteId}?revision=2` | Supply the current revision. Returns 204. |
| PUT | `/trips/{id}/notes/reorder` | Send both complete ID lists, e.g. `{"previous":[9,4],"ids":[4,9]}`. Returns 204. Reordering leaves note revisions unchanged. |

A missing or invalid revision returns 400. A stale revision, a removed note or a changed order returns 409. Fetch the current notes before retrying. Trip JSON, Pocket Move and duplication preserve note order. Copies receive new IDs and start at revision 1.

Journal entries support `markdown: true`. Omitting the flag on creation or import means plain text. Omitting it on update preserves the stored format. The web editor escapes plain text in a draft and saves the converted body and flag together. Exports preserve both formats. Trip duplication leaves journal entries behind.

## Money & integrations

| Method | Path | |
|---|---|---|
| GET | `/trips/{id}/budget` | Summary: planned, actual, remaining, per day, by category, by day |
| POST | `/trips/{id}/money/sync` | Pull the trip owner's tagged withdrawals from Pocket Money now (`/firefly/sync` still works) |
| GET | `/money/tags` | Your own Pocket Money tags, through your connection mode (`/firefly/tags` still works) |

Synced expenses have `source` `money` or `firefly` (direct connection to a real Firefly III); only `category` and `notes` may be changed. The budget's `firefly_count` counts both. `GET /settings` returns `money_mode` (`core` / `direct` / `off`, the mode in effect), `money_via` (`core` / `direct`, or empty when not connected), `money_detail` (why not) and `core_configured`; `PUT /settings` takes `money_mode`, and `firefly_url` / `firefly_token` for Direct (send both empty to disconnect). `POST /integrations/test` with `which: "money"` tests a typed token directly, otherwise the saved mode. Dawarich and Immich report the same way: `dawarich_mode` / `dawarich_via` / `dawarich_detail` and `immich_mode` / `immich_via` / `immich_detail`, plus `dawarich_source` / `immich_source` (`personal` or `box`: whose key Pocket Core hands out); `PUT /settings` takes `dawarich_mode` / `immich_mode`, and the URL + key for Direct. `which: "dawarich"` / `"immich"` test a typed key directly, otherwise the saved mode. Pocket Places (only through Pocket Core) reports `places_mode` (`core` / `off`), `places_via` (`core` or empty) and `places_detail`; `PUT /settings` takes `places_mode`; `which: "places"` asks Core for a fresh link token and reads one place. Pocket Wallet the same: `wallet_mode` / `wallet_via` / `wallet_detail`, `PUT /settings` takes `wallet_mode`, `which: "wallet"` reads the next pass. Pocket Trails the same: `trails_mode` / `trails_via` / `trails_detail`, `PUT /settings` takes `trails_mode`, `which: "trails"` reads Trails' summary.
| GET | `/trips/{id}/dawarich/route` | Simplified polyline `points:[[lat,lng,ts]]`, `distance_km`, `days_km` |
| GET | `/trips/{id}/dawarich/timeline` | Dawarich's day summaries with journeys and visits |
| GET | `/trips/{id}/photos` | Immich assets in the date range |
| GET | `/trips/{id}/photos/{assetId}/thumb?size=thumbnail\|preview` | Proxied thumbnail |
| GET | `/trips/{id}/weather` | Daily weather for the trip dates |
| GET | `/trips/{id}/pocket-places` | The viewer's own Pocket Places for the trip (through Pocket Core, `places:read`): `{status, reason, detail, places_url, trip_url, lists, want, been, visits, spent}`. Always 200; `status` is `ok`, `no_core`, `off` (switched off in Settings), `unavailable` (Core refused the link, `reason` says which) or `error` (no answer within 6 s). Open a place at `places_url + /places/{id}`, a list at `/lists/{id}` |
| GET | `/trips/{id}/pocket-wallet` | The viewer's own tickets and boarding passes for the trip from Pocket Wallet (through Pocket Core, `wallet:read`): `{status, reason, detail, wallet_url, passes}`. `passes` are the ones filed with the trip plus the ones starting between its dates not filed with another trip, each once, by `starts_at` (local time where it happens); each has `id, kind (ticket\|boarding), name, issuer, starts_at, ends_at, venue, destination, seat, gate, ref, holder, has_code, trip_id, archived`. Same statuses as Pocket Places. Open a pass full screen at `wallet_url + /cards/{id}?show=1` |
| GET | `/trips/{id}/pocket-trails` | The viewer's own outings for the trip from Pocket Trails (through Pocket Core, `trails:read`): `{status, reason, detail, trails_url, outings}`. `outings` are the ones filed with the trip in Trails (`trip_ref` = the trip id) plus the ones dated between its dates not filed with another trip, each once, by date and start time; each has `id, title, activity, date, start_time, back_by, status (planned\|out\|done\|cancelled), route_name, distance_m, gain_m, minutes, trip_ref, trip_name`. Same statuses as Pocket Places. Open an outing at `trails_url + /outings/{id}` |
| GET | `/fx?from=USD&to=EUR&date=` | Exchange rate |
| GET | `/currencies` | ISO 4217 list |
| POST | `/integrations/test` | `{which, url, key}`; a masked key means the caller's own stored one |

Add `?refresh=1` to the Dawarich / Immich / weather endpoints to bypass the cache.

## AI (needs an OpenAI key)

| Method | Path | |
|---|---|---|
| POST | `/trips/{id}/ai/suggest` | `{interests, near, category, count}` → `{suggestions:[{name, category, why, area, lat, lng, address, website, geocoded, duration_min, best_time, exists}]}` |
| POST | `/trips/{id}/ai/plan` | `{pace: relaxed\|\|packed, notes, reschedule}` → `{items:[{place_id, name, day_date, start_time, duration_min, note}], summary, unplaced}`; `{apply:true, items}` writes it |
| POST | `/trips/{id}/ai/describe` | `{place_id}` or `{name, address, category}` → `{description, tips, duration_min, best_time}` |
| POST | `/trips/{id}/ai/packing` | `{notes, name, create}` → groups of items; `create:true` makes the checklist |
| POST | `/trips/{id}/ai/recap` | `{style: story\|summary\|social, save}` → `{text}` |

## Outside world

`GET /geo/search?q=` (Nominatim), `GET /geo/reverse?lat&lng`, `GET /geo/discover?lat&lng&radius=3000&category=food` (Overpass), `GET /geo/wiki?q=` (Wikipedia summary), `GET /geo/weather?lat&lng&start&end` (Open-Meteo).

## Exports & imports

- `GET /trips/{id}/export/calendar.ics`, `/export/trip.gpx?route=1`, `/export/trip.json`
- `GET /cal/{id}.ics?token=pt_…` — calendar subscription URL for phones
- `POST /import/adventurelog/collections {url, username, password}` → list; `POST /import/adventurelog {…, collections:[ids], images:true}`
- `POST /import/trip` — a JSON export
- `GET /export.json` — every trip you made in one file; `POST /import` takes it (or one trip's file) back and skips trips you already have (same name and dates). Pocket Move can copy your trips out and bring them in (`GET /pocket/portable`, links `move:export` / `move:import`).

## Pocket Search, Day and Hub

Three read-only routes in the shape every Pocket app answers in (Pocket Core's `docs/capabilities.md`). A signed-in person or a token can call them; another Pocket app needs the link named below, which opens that one route only. All three run as the person asking and cover their own trips and the ones shared with them.

| Method | Path | Link | |
|---|---|---|---|
| GET | `/pocket/search?q=&limit=8` | `pocket:search` | `{items: [{id, title, snippet, kind, date, url}]}`. `kind` is `trip`, `booking` (a stay or a leg) or `stop` (a place); `id` is `trip:1`, `stay:3`, `transport:5`, `place:9`. Trips match on name, destination and description; stays, legs and places on their own names, addresses, carrier, flight number and booking numbers, where some words may be the trip's name or destination. Every word must be found; a query without a letter or digit finds nothing. Order: trips found by name or destination (the one you are on, the ones ahead soonest first, without dates, past ones newest first, archived and cancelled last), then what is inside trips in the same order, then trips found only by their description. `url` opens the trip, or its *Stay & transport*, *Itinerary* or *Places* tab |
| GET | `/pocket/day/{YYYY-MM-DD}` | `pocket:day` | `{date, summary, items: [{id, time, end, title, sub, kind, done, url, note}]}` for each trip that runs that day (not archived, not cancelled): one `trip day` row ("Day 2 of 5 in Lisbon", with where you sleep), then the itinerary's rows in its order: legs leaving or landing that day (`kind` = `flight`, `train`, `bus`, `car`, `ferry`, `taxi`, `bike`, `walk`, `travel`), check-in and check-out (`stay`) and the places with that day (`plan`; `done` when visited; skipped ones are left out). `time` is the local clock where it happens, absent when none was entered (a stay has dates only). No trip that day: no summary and no items. `?tz=` is accepted and not used |
| GET | `/pocket/widget` | `pocket:widget` | `{line, items: [{id, title, detail, url}], url}`: the trip you are on (`line` = "Day 2 of 5 in Lisbon") or else the next one ("Lisbon in 12 days", "Lisbon tomorrow") with the next five itinerary rows from today on, without the places already visited (`detail` = "Today · 15:00", "Tomorrow", "Sat 14 Aug · 07:30"). No trip now or ahead: empty |

`GET /pocket/records` (link `pocket:records`, for Pocket Insights): the person's own trips (like the export; shared trips stay with their owners) and their places, stays, legs and costs, cut down to listed fields only: names, destination with its city and country, dates, status, coordinates, categories, carriers, prices and amounts in minor units with their currency, a trip's budget, spent and planned in its currency, and the Pocket Money transaction behind a synced cost. Never descriptions, notes, the journal, lists, documents, photos, addresses, phone numbers, links, booking or reservation numbers, seats or flight numbers. The allowlist is in `meta.fields`; that link opens nothing else, and `move:export` does not open this route.

## Misc

`GET /home` (home page data), `GET /dashboard` (flat numbers for a Homepage widget: `trips`, `upcoming`, `days_traveled`, `places`, `next_trip_text`), `GET /meta` (category lists), `/users`, `/settings` (the caller's own preferences and integrations; title and `fx_auto` are box-wide, admin only), `/settings/system` (admin), `/tokens`, `GET /backup` (SQLite download, admin), `/healthz`, `/readyz`, `/metrics`.
