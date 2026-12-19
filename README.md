# WINTER-AIR — Bengaluru Environmental Intelligence & Winter Risk System

**WINTER-AIR** is the P1 independent environmental intelligence subsystem of the **WINTERVERSE Digital City Twin**, engineered for Bengaluru, Karnataka across five application-defined logical monitoring zones (`BLR-001` through `BLR-005`).

## Core Capabilities

1. **Environmental Command Centre (`Overview`)**: Plain-English summary, 4 primary KPIs (AQI, PM2.5, Temperature, Humidity) with historical deltas and educational tooltips, interactive Bengaluru map, non-double-counted Risk Gauge, 5-zone comparison, and active alerts.
2. **Interactive Bengaluru Digital Map**: Powered by Google Maps JS API (`@vis.gl/react-google-maps` + GeoJSON Data Layer + `AdvancedMarker`) with automatic/manual **Offline Structural Vector SVG** fallback, 6 parameter layers (`Air Quality`, `PM2.5`, `PM10`, `Temperature`, `Humidity`, `Environmental Risk`), zoom/pan/reset, and globe context.
3. **Weather & Atmospheric Intelligence**: Dynamic CSS/SVG atmospheric storytelling (clouds, mist/fog, rain, storm lightning, clear sunlight, wind flow) with reduced-motion accessibility controls, hourly progression chart (Recharts), and 5-day forecast.
4. **Pollution & Risk Intelligence**: Explicit separation of weather and pollution telemetry, hotspot ranking, and a documented **non-double-counted** 0–100 Risk Engine (`PM2.5 + Coarse Dust Excess (PM10 - PM2.5) + Wind Trapping + Cool-Mist Inversion`) with completeness and confidence indicators.
5. **Historical Analytics & Deterministic Alerts**: Recharts trajectories (`24h`, `7d`, `30d`) distinguishing actual live measurements from simulated demo series, plus configurable rule-based alert thresholds (`Information`, `Warning`, `Critical`).
6. **Dual Runtime (Local Full-Stack + AWS Serverless Python)**: Runs completely locally without AWS credentials or internet access (`DEMO DATA`), fetches real Bengaluru Open-Meteo data when online, and ships with a complete AWS SAM deployment package.

---

## Logical Monitoring Zones (WGS84)

> **Note**: `BLR-001`–`BLR-005` are application-defined logical zones for WINTER-AIR, not official municipal ward or BBMP administrative boundaries.

- `BLR-001`: **Central Bengaluru** (`12.976, 77.592`) — Majestic · MG Road · Cubbon Canopy
- `BLR-002`: **East Bengaluru** (`12.985, 77.716`) — Whitefield · KR Puram · Marathahalli
- `BLR-003`: **West Bengaluru** (`13.004, 77.522`) — Peenya Industrial · Rajajinagar · Yeshwanthpur
- `BLR-004`: **North Bengaluru** (`13.068, 77.596`) — Hebbal · Yelahanka · Jakkur Lake Belt
- `BLR-005`: **South Bengaluru** (`12.906, 77.596`) — Jayanagar · BTM · Electronic City

---

## Local Installation & Running

### Prerequisites
- Node.js `>= 20` (tested on Node 22)
- Optional: `VITE_GOOGLE_MAPS_API_KEY` in environment secrets for Google Maps tile rendering (falls back automatically to offline vector SVG without any key).

### Commands
```bash
npm install
npm run dev      # Starts Express API + Vite dev server on http://localhost:3000
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Builds production frontend bundle into dist/
npm start        # Runs server.ts directly
```

---

## AWS Serverless Deployment (`aws_backend/`)

Deploy the Python 3.12 Lambda, Amazon API Gateway, DynamoDB (`WinterAirObservations`, `WinterAirAlerts`), S3 geospatial bucket, and CloudWatch logging stack with AWS SAM:

```bash
cd aws_backend
sam build
sam deploy --guided
```

---

## Demonstration Workflow

1. **10-Second City Assessment (`Overview`)**: Inspect Bengaluru's summary, city average AQI/Temp, and select any zone from the 5-Zone Comparison table or Bengaluru Map.
2. **Switch Map Layers**: Toggle between `Air Quality`, `PM2.5`, `PM10`, `Temperature`, `Humidity`, and `Env Risk` to watch the GeoJSON heatmap and legend update immediately.
3. **Switch Live vs Demo Data**: Toggle `Live Open-Meteo` in the top bar to fetch live weather and air-quality feeds from Open-Meteo, or stay on clearly labelled `DEMO DATA` offline.
4. **Verify Missing-Data Safety**: In `Settings`, turn on **Missing-Sensor Safety Test** to verify the UI safely displays `Insufficient data` instead of inventing scores or visibility figures.
5. **Run Non-Destructive WINTER-TWIN Scenario**: In `Settings`, adjust the AQI shift or wind override sliders and inspect/download the **WINTER-TWIN JSON** payload.
