# Architecture

```
Browser (React)  --/api/*-->  Vite dev proxy (5173)  -->  Express API (5000)
  /driver    (mobile-first, no map)                       routes -> services -> data (JSON) + in-memory ledger
  /dashboard (Leaflet map, judge view)                              |-> OSRM (routing)   |-> Nominatim (place search)
```

## Layers (backend)
| Layer | Files | Rule |
|---|---|---|
| Routes | `routes/parking.js`, `routes/claims.js`, `routes/route.js`, `routes/driver.js` | Validate input, call services, shape JSON. No business logic. |
| Services | `parkingService`, `recommendationService` (unchanged), `ledgerService`, `routingService`, `geocodeService`, `osmTransform` | All logic. Pure where possible (easy to test). |
| Data | `data/zones.json`, `data/profiles.json`, `data/osm/*` | Static JSON. Swappable later for DB/live feed by changing only `parkingService`. |
| State | ledger Map in `ledgerService` | In-memory; lost on restart. |

## Recommendation pipeline (`recommend()`)
1. **Candidates**: zones within `radiusM` (straight-line haversine) of the destination.
2. **Hard filters** (`hardFilterReason`): exclude if legality is `verified_prohibited`, or not `verified_allowed` (unverified), or the zone doesn't accept the vehicle type. Excluded zones are returned with a reason, never ranked. A high score can't override a filter.
3. **Walk distance**: `walkM = round(straightLine x 1.3)`; zones with `walkM > radiusM` are dropped.
4. **Factor scores (each 0..1)**
   - distance = `clamp(1 - walkM/800)`
   - availability = `clamp(freeEst / max(5, 0.2*capacity))`, where `baseFree = round(capacity x (1 - occupancyProfile[hour]))` and `freeEst = max(0, baseFree - pendingClaims)`. Unknown capacity/profile -> 0.3.
   - suitability = lot/multi-storey 1.0, designated on-street 0.85, side lane 0.7 (unknown 0.5)
   - reliability = `min(trust(occupancy source), trust(capacity source)) x exp(-ageDays/90)`; trust: reported .8, curated .7, osm .6, simulated .5, unknown .2
5. **Weights**: distance .35, availability .30, suitability .15, reliability .20 (assumptions, not tuned). `score = sum(weight x factor)`.
6. **Rank**: sort by score desc, tie-break by zone id (deterministic); take `limit`.
7. **Explain**: each result lists walk distance, estimated free (labelled simulated), type, reliability, and pending claims if any.

Assumptions/limits: weights, 800 m radius, 1.3 detour, 90-day decay, suitability values and occupancy profiles are starting guesses. No congestion factor. Occupancy is simulated. Because there's no rotation yet, a zone that stays best after claims is still recommended.

## Ledger (soft claims)
`createClaim` -> status `pending` (TTL: explicit, else driving ETA x 1.25 + 5 min clamped 5-60 min, else 10 min default). One active claim per `clientId`: same zone again = returns existing (`duplicate:true`); another zone = old claim `cancelled` ("superseded"). `markArrived` / `cancelClaim` end a claim; a second transition returns 409. `expireStale` runs before each read/write. `pendingCounts()` feeds the recommender. Claims are labelled `simulated_soft_claim`, `isReservation:false`.

## OSM ingestion (offline pipeline, separate from runtime)
`scripts/osmIngest.js` -> (live Overpass call OR `--input` file) -> `osmTransform.transformOverpass` -> `src/data/osm/osm-parking.json`. Keeps OSM type/id, original tags, attribution, retrieval time; legality always `unverified`, occupancy `unknown`. Not loaded by the API.

## Milestone 1 additions
**Two routes, one backend.** `client/src/router.js` is a ~25-line History API router (no new dependency); `/` redirects to `/driver`; unknown paths show a not-found page. Vite's dev/preview servers serve `index.html` for these paths; a production static host needs the same SPA fallback.

**Driver workflow (`/driver`, `routes/driver.js`).** `POST /api/driver/plan` orchestrates: (optional) route origin->destination to derive the arrival hour -> existing `recommend()` -> route origin->primary zone. The engine, weights and filters are untouched; the endpoint only adds routing and presentation fields. Arrival hour is derived from the ETA (never asked) and evaluated in the dataset's time zone, because the occupancy profiles are local-hour shapes and a server in UTC would otherwise be off by 5.5 h.

**Claim-then-navigate.** Viewing = pure read. Navigate = `POST /api/claims` first; navigation opens only on success; the target is the zone's coordinates. The claim's expiry is derived from the driving ETA when known.

**Stability.** The driver page never re-runs the plan on a timer. The plan re-runs only on an explicit user action (new destination, vehicle change, retry) and once per Navigate press when the tab becomes visible again. A recheck that disagrees is shown as an offer ("Switch to X"); the displayed recommendation and active claim do not change until the user taps.

**Client identity.** `localStorage['gridlockr.clientId']` (driver) and `['gridlockr.dashboardClientId']` (dashboard, kept separate so the two views in one browser don't supersede each other's claim). In-memory fallback if storage is blocked.

**Routing/geocoding services** accept an injectable `fetch` (`configureRouting`, `configureGeocode`) so failure modes are unit-testable offline. Routing never returns a straight line as a driving distance: failure -> `RoutingError` -> the UI says "unavailable".

## Frontend data flow (dashboard)
`pages/Dashboard.jsx` owns state (zones, destination, vehicle, hour, radius, result, selection, claim). `useEffect([dest, vehicle, hour, radius])` -> `fetchRecommendations` -> `result` -> props to `MapView`, `Recommendations`, `ZoneDetails`. A sequence counter discards stale responses. Claim actions call the API then re-run the search.

## Extending later
Live reports: add a reports service beside the ledger and blend into `occupancy` in `scoreZone`. Real zones: replace `zones.json` (keep the schema in FILE_GUIDE). Near-tie rotation / congestion: add inside `recommendationService` (engine stays the baseline).
