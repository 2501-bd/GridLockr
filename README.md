# GridLockr

*Don't just find parking. Distribute it intelligently.*

A congestion-aware parking recommender for Nagpur (pilot area: Sitabuldi). Drivers pick a destination and get one best parking recommendation (`/driver`); judges get a detailed map dashboard (`/dashboard`). GridLockr filters out prohibited/unverified zones, ranks the rest with a transparent rule-based score, explains each ranking, and uses a **pending-arrivals ledger** so drivers already on their way lower a zone's estimated availability for the next driver.

## IMPORTANT: data status
- `server/src/data/zones.json` is a **DEMO SEED**: 8 illustrative zones near Sitabuldi. Coordinates are approximate placeholders, **not surveyed parking sites**. Legality ("verified_allowed" etc.), capacity and occupancy are **assumed/simulated** and labelled so in the UI.
- **There is no live occupancy data.** Availability = a simulated hour-of-day baseline minus pending soft claims.
- OSM ingestion (`npm run osm:ingest`) produces a **separate** file of mapped candidates, all `legality: unverified`. Nothing loads it into the app yet.
- A "claim" (created when the driver presses Navigate) is a **simulated soft claim**, never a reservation.
- Not included (by design): ML, LLMs/Gemini, JEV, auth, payments, sensors.

## Prerequisites (Windows)
1. **Node.js 20 LTS or newer** (built and tested here on Node 22) - https://nodejs.org. Includes npm.
2. **VS Code** (optional but recommended). 
3. Check in a terminal: `node -v` and `npm -v`.

## Install and run
Two terminals are needed because backend and frontend are two separate programs that each keep running.

Terminal 1 (backend, VS Code: Terminal > New Terminal):
```
cd server
npm install
npm run dev
```
Expect: `GridLockr API running on http://localhost:5000`

Terminal 2 (frontend, use the "+" button for a second terminal):
```
cd client
npm install
npm run dev
```
Expect: `Local: http://localhost:5173/`

Open **http://localhost:5173/driver** (or `/dashboard`). No environment variables are required (backend port can be changed with `PORT`).

### Check the frontend can reach the backend
Open http://localhost:5173/api/health - it should show `{"status":"ok","service":"gridlockr-api"}`. (This goes through the Vite proxy, the same path the app uses.) Then open `/dashboard` and click the map: ranked suggestions should appear on the left.

### Stop / restart
Ctrl+C in each terminal. Restart with `npm run dev`. Restarting the backend clears all ledger claims (in-memory).

Optional production-style check of the client: `cd client && npm run build && npm run preview` (serves `/driver` and `/dashboard` on 4173 with the same API proxy).

## Using the app
Two routes share one backend:

**`/driver`** (mobile-first, default for `/`)
1. Search a place (OpenStreetMap Nominatim) or tap "Use demo destination". Optionally pick Car / Two-wheeler.
2. The browser asks for your location **after** you choose a destination. Denied/unavailable -> you still get a recommendation (based on the destination), just without driving time.
3. You see **one** best zone: name, drive time + road distance (OSRM, no live traffic), walking distance (labelled an estimate), estimated free spaces (labelled simulated), data reliability and age. Other options are collapsed; choosing one is always your explicit tap.
4. **Navigate to parking** first logs a *soft claim* with the backend (expiry = your drive time x 1.25 + 5 min, or 10 min if unknown). Only if that succeeds does Google Maps open, pointed at the **parking zone's coordinates**. If the claim fails, nothing opens and an error is shown.
5. When you return to the tab (once per Navigate) the app rechecks. If a different zone now ranks first it is *offered*, never swapped in silently.

**`/dashboard`** (judge view): click the map or "Use pilot-area centre"; vehicle, arrival hour and radius are manual here. Shows legality-coloured zones and a legend with real counts, primary vs alternative recommendations, the engine's score with factor x weight breakdown, estimated availability and pending arrivals, data source / reliability / freshness, expandable "why this rank", demand distribution (share of active soft claims per zone) and system status (dataset status, last routing outcome, claim counts). "Simulate driver claim" is for judging; it uses its own client id.

## Environment variables (all optional)
| Variable | Purpose |
|---|---|
| `PORT` | backend port (default 5000) |
| `OSRM_BASE_URL` | routing server (default `https://router.project-osrm.org`, the **public demo server**: no SLA, no traffic, rate-limited, demo use only; self-host for anything real) |
| `GEOCODE_CONTACT` | your email, put in the Nominatim User-Agent as their usage policy asks |

## Testing on a phone
Browsers only allow geolocation on HTTPS or `localhost`. Opening `http://<laptop-ip>:5173` on a phone will **not** get location. Use an HTTPS tunnel to the Vite port (e.g. `cloudflared tunnel --url http://localhost:5173` or `ngrok http 5173`); you may need to add the tunnel hostname to `server.allowedHosts` in `client/vite.config.js`. The tunnel was **not** tried in development.

## Tests
```
cd server && npm test      # 42 tests: API, filters, ledger, OSM transform, routing/geocode/driver plan/claims (mocked network)
cd client && npm test      # 66 tests (Vitest + jsdom): router, client id, geolocation, /driver, /dashboard, integration with the real backend process
```
**Not covered by any automated test:** real-browser layout/mobile responsiveness, the Leaflet map, real OSRM/Nominatim responses, Google Maps handoff on a real device. See `TROUBLESHOOTING.md` for the manual checklist and `MILESTONE1_REPORT.md` for results.

## OSM ingestion
```
cd server
npm run osm:ingest -- --input tests/fixtures/overpass-sample.json --output src/data/osm/test-output.json   # offline
npm run osm:ingest -- --bbox 21.136,79.078,21.156,79.098 --save-raw                                           # live, run once
```
For live runs set a contact in PowerShell first: `$env:OVERPASS_CONTACT="you@example.com"` (cmd: `set OVERPASS_CONTACT=you@example.com`). The live path has **not** been tested (it needs internet access to overpass-api.de). OSM data is © OpenStreetMap contributors (ODbL).

## Known limitations
- Demo data only (see above). Real use needs site-verified zones.
- Walking distance = 1.3 x straight-line distance (an assumption), not routed. OSRM's public demo server only serves driving, so there is no routed walking estimate.
- Driving ETA has no live traffic; the claim-expiry formula (ETA x 1.25 + 5 min) is an untuned assumption.
- A soft claim only lowers the *estimate* for the next driver; it holds nothing. Ledger is in memory (lost on restart) and ids are guessable.
- No congestion factor, no near-tie rotation yet.
- Frontend visuals, the map and the phone experience have not been verified in a real browser (no browser was available during development).
- The Vite proxy/SPA fallback covers dev and `vite preview`; a production deploy needs its own static host with fallback and a reverse proxy for `/api`.
- Full list: `MILESTONE1_REPORT.md`.

## Documents
ARCHITECTURE.md · FILE_GUIDE.md · API_DOCUMENTATION.md · TROUBLESHOOTING.md
