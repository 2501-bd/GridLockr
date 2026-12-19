# GridLockr - Milestone 1 report

Renamed from ParkFlow. ("ParkWise" appears nowhere in the supplied zip, only `ParkFlow`; all `ParkFlow` variants - names, titles, User-Agent, health-check service id, package names - were replaced.)

## 1. Files changed and why
**Backend (new)**
- `server/src/services/routingService.js` - OSRM driving route + ETA, timeouts, typed errors, cache, last-outcome status. Never returns straight-line as driving.
- `server/src/services/geocodeService.js` - Nominatim destination search, 1 req/s, identifying User-Agent.
- `server/src/routes/driver.js` - `POST /api/driver/plan` (no claim; derives arrival hour from ETA; calls the unchanged engine; routes to the zone).
- `server/src/routes/route.js` - `POST /api/route`, `GET /api/geocode`.
- `server/src/utils/time.js` - local-hour helper (profiles are local-hour; server TZ must not matter).
- `server/tests/driver.test.js` - 23 new tests.

**Backend (modified)**
- `ledgerService.js` - `ttlFromEta`, `getClaim`, `ttlSeconds` on public claims. Existing behaviour unchanged.
- `routes/claims.js` - optional `etaSeconds`; expiry precedence explicit > ETA > default; `GET /api/claims/:id`.
- `app.js` - mounts new routers; `GET /api/status`. `zones.json` - added `meta.timezone`. `package.json` - test script.
- `recommendationService.js`, `parkingService.js`, `profiles.json`: **untouched** (engine preserved; a test asserts `/driver/plan` matches `recommend()` output).

**Frontend**
- New: `router.js` (no new dependency), `clientId.js`, `geo.js`, `pages/Driver.jsx`, `pages/Dashboard.jsx` (the old `App.jsx` logic), `components/SystemPanel.jsx`, `components/Legend.jsx`, `tests/*` (4 files).
- Modified: `App.jsx` (now just the route switch), `api.js`, `labels.js` (nav URL targets the zone, format helpers), `ZoneDetails.jsx` (factor x weight breakdown, expandable explanation, freshness, direct Navigate link **removed** because it bypassed the claim flow), `Recommendations.jsx` (primary/alternative labels, walking labelled as estimate), `styles.css`, `index.html` (title, `viewport-fit`), `vite.config.js` (preview proxy, Vitest), `package.json` (+4 test-only devDependencies: vitest, jsdom, @testing-library/react, @testing-library/dom).
- Docs: README, ARCHITECTURE, API_DOCUMENTATION, FILE_GUIDE, TROUBLESHOOTING updated; name-only edits in `osmIngest.js`, `osmTransform.js`, `index.js`.

## 2. Architecture changes
See `ARCHITECTURE.md` -> "Milestone 1 additions". In short: two SPA routes over one backend; driver flow = locate -> `plan` -> (view) -> claim -> open navigation -> one visibility recheck; routing/geocoding are isolated services with injectable network; claim expiry can derive from ETA.

## 3. Tests executed and actual results
| Suite | Command | Result |
|---|---|---|
| Backend (19 original + 23 new) | `cd server && npm test` | **42 passed, 0 failed** |
| Frontend (Vitest + jsdom) | `cd client && npm test` | **66 passed, 0 failed** (unit 17, driver 33, dashboard 11, integration 5) |
| Client production build | `npx vite build` | succeeds |
| Smoke test, real processes | backend + `vite` dev server, curl via proxy | `/`, `/driver`, `/dashboard`, `/driver/` -> 200; proxy health OK; plan w/o origin returns a real recommendation; plan with origin degrades to `drivingError: unreachable` (sandbox has no internet) and `/api/status` records it |
| Mutation check | temporarily broke 3 rules | "open navigation before claim" -> 6 tests failed; "navigate to destination not zone" -> 2 failed; "unbounded recheck" -> 1 failed. Restored; all pass |

Coverage by requested area: existing backend (original 19, still green) · both routes (render, route switching, not-found) · geolocation (success, denied, unavailable, timeout, unsupported, insecure context, retry) · routing/ETA failures (network down, timeout, 429, no-route, bad body, HTTP 500, on-demand alternative ETA failure) · recommendation (one primary, alternatives collapsed, engine parity, filters, no-result) · claims (viewing creates none, claim-before-open ordering, failure -> nothing opens, ETA-based and default expiry, expiry boundary, duplicate, stable client id) · navigation (zone coordinates, not destination; popup-blocked fallback) · API errors (400/404/409/500/network) · recheck (once only, no timers, offers not applies, expired claim, failure).
Integration tests ran the **real backend process** with a **stub OSRM** HTTP server.

**NOT tested (honest gaps):** actual layout/mobile responsiveness (no browser available; jsdom has no layout - only static CSS sanity checks exist, which do not prove it looks right) · the Leaflet map (stubbed) · real OSRM and Nominatim responses (sandbox blocks them; both clients are verified only against mocks of the documented response shapes) · real geolocation prompts · Google Maps handoff on a real phone (including popup-blocker behaviour after an async claim) · behaviour behind a production host.

## 4. Remaining limitations
- Not verified in any real browser or phone. Treat "mobile-first" as *implemented*, not *verified*.
- Phones cannot use geolocation over plain `http://<lan-ip>`; needs HTTPS/tunnel (documented, untried).
- OSRM public demo: no SLA/traffic/rate limits; walking is a 1.3 x straight-line estimate because the demo server has no walking profile.
- Nominatim search is explicit-submit only (no autocomplete) by policy; results biased to Nagpur, not restricted.
- All parking data is a DEMO SEED; availability is a simulated baseline, never live.
- Soft-claim ledger is in memory, claim ids are sequential and unauthenticated, no rate limiting on the API.
- Arrival hour uses OSRM's no-traffic ETA; if routing fails it assumes "now" (shown in the UI).
- After the Navigate press the same-tab `window.open` after an `await` may be blocked by some mobile browsers; the claim stays valid and a manual "Open navigation again" link is shown, but this was not exercised on a device.
- Recheck compares only the top zone and claim status; it does not refresh ETA display for the active navigation.
- Switching destination/vehicle cancels the active claim best-effort; closing the tab does not (claim just expires).
- Production hosting (static SPA fallback + `/api` proxy) not set up.

## 5. Data sources and verification status
| Data | Source | Status |
|---|---|---|
| Parking zones, capacity, legality, occupancy profiles | `zones.json` / `profiles.json` manual demo seed | **Simulated placeholders, not surveyed, not verified** |
| Driving route/ETA | OSRM public demo (`router.project-osrm.org`), OpenStreetMap-derived | Code tested against mocks only; **live response not verified** |
| Destination search | OSM Nominatim | Code tested against mocks only; **live response not verified** |
| Walking distance | computed: straight-line x 1.3 | Assumption, labelled as estimate |
| Claim expiry | ETA x 1.25 + 5 min (clamped 5-60 min) | Untuned assumption |
| Map tiles | OSM tile server | Not verified (needs internet/browser) |
| Navigation | Google Maps URL scheme `dir/?api=1&destination=lat,lng&travelmode=driving` | URL format built to the documented scheme; not opened on a device |

OSM data (c) OpenStreetMap contributors (ODbL).

## 6. Run locally
```
# terminal 1
cd server && npm install && npm run dev          # http://localhost:5000
# terminal 2
cd client && npm install && npm run dev          # http://localhost:5173
```
Open `http://localhost:5173/driver` and `http://localhost:5173/dashboard`. Optional: `OSRM_BASE_URL`, `GEOCODE_CONTACT`, `PORT`. For phone geolocation use an HTTPS tunnel (README). Tests: `npm test` in each folder. Node 20+ (built on 22).

## 7. Decisions that need human approval
1. **Claim expiry formula** (ETA x 1.25 + 5 min, 5-60 min clamp, 10 min default when no ETA). Invented, untuned.
2. **Arrival hour is derived** (now + driving ETA to destination; "now" on failure) and evaluated in `Asia/Kolkata` (added `timezone` to dataset meta). Changes which occupancy hour the engine uses vs. the old manual picker.
3. **Navigate is blocked if the claim fails** - no "navigate anyway" escape hatch. Safer for the workflow, worse if the backend is flaky during the demo.
4. **Removed the plain Navigate link from the dashboard** (it bypassed the claim step); dashboard uses "Simulate driver claim".
5. **Changing destination/vehicle auto-cancels the driver's active claim.**
6. **Location fallback:** if denied, show a destination-only recommendation with no ETA (no manual origin entry, per brief). Alternative: add a manual start picker.
7. **Destination input:** Nominatim text search + a demo-centre button; no map picker or autocomplete on `/driver`. Public Nominatim is policy-limited; consider a hosted geocoder for a real launch.
8. **Public OSRM demo server** as the routing provider (fine for a hackathon, not beyond).
9. **Router:** hand-written ~25-line router instead of adding `react-router`; new test-only devDependencies (vitest, jsdom, testing-library).
10. **Dashboard keeps manual arrival hour/radius** and a separate client id from `/driver`.
11. **Demand distribution** = share of *active soft claims* per zone (the only real demand signal in the system).
12. **Legend label corrected** during testing: "Marked allowed" counts all allowed zones in the dataset, including recommended ones.
13. Whether to include `GET /api/claims` (lists everyone's claims) and sequential claim ids in anything public.
