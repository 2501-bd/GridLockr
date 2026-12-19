# GridLockr

### Don't just find parking. Distribute it intelligently.

**GridLockr** is an intelligent parking discovery and recommendation platform designed to help drivers find suitable parking alternatives in overlooked side lanes and off-street spaces around congested urban areas.

By combining location-based search, parking-zone evaluation, recommendation ranking and simulated demand tracking, GridLockr demonstrates how underutilised parking spaces can be made more discoverable and parking demand better distributed.

---

## The Problem

Busy commercial areas often experience congestion caused by vehicles searching for parking or occupying roadside space along already crowded roads. Meanwhile, potentially usable parking spaces in nearby side lanes and off-street locations may remain overlooked because drivers lack information about them.

GridLockr addresses this gap by helping drivers discover and compare suitable parking alternatives near their destinations.

## What GridLockr Does

GridLockr provides two connected interfaces:

### 1. Driver View (`/driver`)

A mobile-friendly interface designed for drivers.

- Search destinations using OpenStreetMap-based geocoding.
- Select a vehicle type: car or two-wheeler.
- Discover nearby parking recommendations.
- View parking locations on an interactive map.
- Compare driving distance, estimated walking distance and availability.
- Navigate to a recommended parking location through Google Maps.
- Register simulated soft claims when heading towards a parking zone.

### 2. Dashboard (`/dashboard`)

A detailed interface for exploring the recommendation system and monitoring parking demand.

- Interactive map displaying parking zones and their status.
- Destination selection and vehicle-based recommendations.
- Configurable arrival time and walking radius.
- Ranked parking recommendations with explainable scoring factors.
- Individual parking-zone details, restrictions and estimated availability.
- Soft-claim monitoring and demand distribution.
- Backend and system status information.

---

## How It Works

1. **Destination selection:** The driver searches for a destination or selects a demo location.
2. **Parking discovery:** GridLockr identifies parking zones within the selected search radius.
3. **Eligibility filtering:** Zones are evaluated against parking restrictions and vehicle compatibility.
4. **Recommendation ranking:** Eligible zones are ranked using a transparent rule-based scoring system considering proximity, walking distance and estimated availability.
5. **Demand adjustment:** When a driver proceeds towards a recommended zone, a simulated soft claim is registered in the backend. Pending claims influence subsequent availability estimates.
6. **Navigation:** The driver can proceed to the selected parking location using Google Maps.

The recommendation engine also explains ranking factors, allowing users to understand why a parking zone is recommended or excluded.

---

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Backend | Node.js, Express.js |
| Mapping | Leaflet, React Leaflet |
| Map and location data | OpenStreetMap |
| Geocoding | OpenStreetMap Nominatim |
| Route estimation | OSRM |
| Data storage | Structured JSON datasets |
| Testing | Vitest, jsdom, Node.js test framework |
| Version control | Git, GitHub |

### Architecture

The frontend communicates with the Express backend through REST APIs.

The backend handles parking-zone retrieval, recommendation generation, geocoding, route estimation and soft-claim management.

Parking-zone information is maintained in structured JSON datasets, while the recommendation engine processes the data to generate ranked parking suggestions.

---

## Data and Prototype Status

GridLockr currently operates as a functional prototype using illustrative parking-zone data and simulated availability.

- The dataset contains 18 illustrative parking zones across the Sitabuldi, Dharampeth and Sadar pilot areas.
- Parking coordinates, legality, capacities and occupancy assumptions are not a verified inventory of actual parking sites.
- Availability estimates are simulated using an hour-of-day baseline adjusted by pending soft claims.
- Soft claims represent simulated driver-intent signals, not actual reservations.
- OpenStreetMap ingestion is available as a separate pipeline for identifying potential mapped parking candidates. These candidates remain unverified and are not automatically incorporated into the active application dataset.

**GridLockr does not currently provide live parking occupancy or verified real-world parking availability.**

---

## Running Locally

### Prerequisites

- Node.js 20 or newer
- npm
- Git

### 1. Clone the repository

```bash
git clone https://github.com/2501-bd/GridLockr.git
cd GridLockr
```

### 2. Start the backend

```bash
cd server
npm install
npm run dev
```

The backend runs at:

`http://localhost:5000`

### 3. Start the frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev
```

The frontend runs at:

`http://localhost:5173`

Open the application:

- Driver View: `http://localhost:5173/driver`
- Dashboard: `http://localhost:5173/dashboard`

### 4. Verify the backend

Open:

`http://localhost:5173/api/health`

Expected response:

```json
{
  "status": "ok",
  "service": "gridlockr-api"
}
```

---

## Environment Variables

The following backend environment variables are optional:

| Variable | Purpose |
|---|---|
| `PORT` | Backend port (default: 5000) |
| `OSRM_BASE_URL` | Routing service endpoint |
| `GEOCODE_CONTACT` | Contact email for Nominatim requests |

The default OSRM endpoint uses the public demonstration server, which has no availability guarantee or live traffic information.

---

## Testing

Run backend tests:

```bash
cd server
npm install
npm test
```

Run frontend tests:

```bash
cd client
npm install
npm test
```

Create a production frontend build:

```bash
npm run build
```

Automated tests cover core API functionality, recommendation behaviour, filtering, claims, routing and frontend components.

Real-world parking accuracy, live occupancy, and field-verified legality are outside the scope of the current prototype.

---

## Future Scope

GridLockr can be extended towards real-world deployment through:

- **Verified parking inventories:** Collaborating with local authorities, traffic police, businesses and residents to identify legally permissible parking locations.
- **Real-time occupancy:** Integrating parking sensors, camera-based detection where feasible, and crowdsourced driver updates.
- **Improved availability estimation:** Replacing illustrative occupancy assumptions with actual parking data.
- **Expanded coverage:** Extending the platform beyond the initial Nagpur pilot areas.
- **Smarter demand distribution:** Incorporating historical usage patterns and congestion-aware recommendation strategies.

---

## Project Documentation

Additional technical documentation:

- `ARCHITECTURE.md` – System architecture and design.
- `API_DOCUMENTATION.md` – Backend API reference.
- `FILE_GUIDE.md` – Project structure and file descriptions.
- `TROUBLESHOOTING.md` – Common issues and solutions.
- `MILESTONE1_REPORT.md` – Development and implementation report.

---

**Built by Team Echelon**

GitHub: [2501-bd/GridLockr](https://github.com/2501-bd/GridLockr)
