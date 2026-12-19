# API Documentation
Base URL (backend): `http://localhost:5000`. Through the frontend proxy: `http://localhost:5173`. All bodies are JSON. Errors: `{"error": "message"}` with 400/404/409/500.

## GET /api/health
`{"status":"ok","service":"gridlockr-api"}`

## GET /api/parking
All zones. Response: `{ meta, count, zones[] }`.
`meta`: `datasetId`, `status` (`DEMO_SEED`), `description`, `pilotCenter{lat,lng}`, `lastUpdated`.
Zone fields: `id, name, location{lat,lng}, type, capacity{value|null,source}, occupancyProfile, legality{status,evidence}, vehicleTypes[], provenance{geometry,capacity,occupancy,legality}, dataSource, lastUpdated`.
`legality.status`: `verified_allowed | unverified | verified_prohibited`. `type`: `off_street_lot | multi_storey | designated_on_street | side_lane`.

## GET /api/parking/nearby?lat=&lng=&radius=
Zones within `radius` metres (default 800, max 5000), nearest first, each with `distanceM`. **Not legality-filtered** (the map shows everything). 400 if lat/lng missing or radius invalid.
```
curl "http://localhost:5000/api/parking/nearby?lat=21.1458&lng=79.0882&radius=500"
```

## POST /api/parking/recommend
Body: `lat`, `lng` (required numbers); `vehicleType` (`car` default | `two_wheeler`); `arrivalHour` (0-23, default = server's current hour); `radiusM` (1-5000, default 800); `limit` (default 3).
```
curl -X POST http://localhost:5000/api/parking/recommend -H "Content-Type: application/json" -d "{\"lat\":21.1458,\"lng\":79.0882,\"vehicleType\":\"car\",\"arrivalHour\":18}"
```
Windows cmd quoting shown; in PowerShell use `curl.exe` and the same escaped JSON.
Response: `{ meta, query, weights, recommendations[], excluded[], notice }`.
Each recommendation: `rank, zone{...}, walkM, score, factors{distance,availability,suitability,reliability}, estimatedFree (number|null), pendingClaims, explanation[], labels{legality, occupancy, isLive:false}`.
Each excluded: `id, name, reason, legalityStatus`.
Example from the demo data (car, 18:00, no claims): ranks z-02 (277 m, score 0.73, ~5 free), z-04 (436 m, 0.71, ~6 free), z-03 (363 m, 0.64, ~4 free); excluded z-06 (prohibited), z-07 (not suitable for car), z-05 (legality not verified). Free counts are simulated.

## Claims (simulated soft claims; NOT reservations)
### GET /api/claims
`{ note, pendingByZone{zoneId:n}, claims[] }`
### POST /api/claims
Body: `zoneId`, `clientId` (string, <=64) required; `vehicleType` (default car); optional expiry inputs: `etaSeconds` (0-86400, driving ETA) or `ttlSeconds` (10-3600).
Expiry precedence: explicit `ttlSeconds` > `etaSeconds` (TTL = ETA x 1.25 + 5 min, clamped to 5-60 min) > default 600 s. The response reports `ttlBasis` (`explicit | eta_plus_buffer | default`) for new claims and `claim.ttlSeconds`. The 1.25 margin and 5 min buffer are ASSUMPTIONS, not tuned.
201 new claim, 200 duplicate (same client+zone), 404 unknown zone, 409 zone not claimable (prohibited/unverified/wrong vehicle), 400 bad input.
Response: `{ note, ttlBasis, claim{id,kind:"simulated_soft_claim",isReservation:false,zoneId,status,reason,createdAt,expiresAt,ttlSeconds}, duplicate, superseded }`.
A duplicate (same client, same zone) returns the existing claim and does NOT extend its expiry.
### GET /api/claims/:id
`{ note, claim }` (expiry applied first, so a lapsed claim reads `expired`). 404 unknown id. Note: ids are sequential (`c-1`...) and unauthenticated - fine for a demo, not for production.
### POST /api/claims/:id/arrive  and  POST /api/claims/:id/cancel
Status becomes `arrived` / `cancelled`. 404 unknown id, 409 if already ended or expired.
Statuses: `pending | arrived | cancelled | expired`.

## Request-response flow: a driver searches
1. Browser: user clicks map -> `POST /api/parking/recommend {lat,lng,vehicleType,arrivalHour,radiusM,limit:3}` (to `/api`, Vite proxies to 5000).
2. Route validates -> `recommend()` reads pending counts from the ledger, filters, scores, ranks.
3. JSON returns -> React renders cards, markers and the notice.
4. "I'm heading here" -> `POST /api/claims` -> ledger +1 -> frontend repeats step 1; the zone's `estimatedFree` is now lower.


## Driver workflow (added in Milestone 1)
### POST /api/driver/plan
Body: `destination{lat,lng}` required; `origin{lat,lng}` optional (the driver's geolocation); `vehicleType` (`car|two_wheeler`, default car). **Does not create a claim.**
1. If `origin` is given, routes origin -> destination (OSRM) and sets `arrivalHour` = local hour of (now + driving ETA) in `meta.timezone` (`Asia/Kolkata`). If there is no origin or routing fails, `arrivalHour` = current local hour and `arrivalBasis` says so (`now_plus_driving_eta | assumed_now_no_location | assumed_now_routing_failed`).
2. Calls the unchanged `recommend()` (radius 800 m, limit 3).
3. If `origin` is given, routes origin -> the **primary zone** (not the destination) and attaches `primary.driving{distanceM,durationS,provider,trafficAware:false,geometry}` or `primary.drivingError{code,message}`. Alternatives carry no driving data; fetch it on demand with `/api/route`.
Response: `{ meta, query, weights, generatedAt, arrivalHour, arrivalBasis, destinationTrip, destinationTripError, hasOrigin, primary|null, alternatives[], excluded[], notice }`. Each recommendation = engine output + `walking{distanceM, method}` (an **estimate**: straight-line x 1.3) + `confidence{reliability, availabilityIsLive:false, availabilityBasis, dataSource, lastUpdated, ageDays}`.
### POST /api/route
Body `{from:{lat,lng}, to:{lat,lng}}` -> `{route:{distanceM,durationS,geometry[[lat,lng]],provider,trafficAware:false}}`. Errors never fall back to a straight line: `404 no_route`, `502 timeout | unreachable | rate_limited | http_error | bad_response`, `400` bad input. Identical lookups are cached for 60 s.
### GET /api/geocode?q=
3-120 chars -> `{source, results:[{name,lat,lng}]}` (max 5, OSM Nominatim, biased to Nagpur, not restricted). Server enforces 1 request/second (`429 too_fast`); upstream problems -> `502`.
### GET /api/status
Real system state: `{ service, time, dataset(meta), routing{provider,lastOutcome:none|ok|error,lastAt,lastError}, claims{pendingByZone,totalPending,totalCreatedThisRun} }`.

## Driver request-response flow
1. User picks a destination (search or demo button) -> browser asks for geolocation (after the tap, not on page load).
2. `POST /api/driver/plan {destination, origin?, vehicleType}` -> one primary + alternatives.
3. Viewing does nothing else. Pressing **Navigate** -> `POST /api/claims {zoneId, clientId, etaSeconds?}`.
4. Only if that returns 2xx does the browser open `https://www.google.com/maps/dir/?api=1&destination=<zone lat,lng>&travelmode=driving`. On failure nothing opens and an error is shown.
5. When the tab becomes visible again (once per Navigate): `GET /api/claims/:id` + `POST /api/driver/plan`; changes are offered, never applied automatically.
