# WINTER-AIR REST API Documentation

Base URL (local full-stack server): `http://localhost:3000/api/environment`  
Base URL (AWS API Gateway): `https://<api-id>.execute-api.<region>.amazonaws.com/api/environment`

Every endpoint attaches **data provenance**, **timestamp**, **classification** (`"actual"` or `"simulated"`), and **`zoneId`** identifiers.

---

## Endpoints

### 1. `GET /api/environment/health`
Verifies pipeline health, supported architecture components, and zone count.

### 2. `GET /api/environment`
Returns the full Bengaluru command-centre payload: provenance, city summary, all 5 normalized zones (with risk breakdowns), active alerts, and thresholds.
- **Query Params**:
  - `mode`: `demo` (default) | `live` (fetches Open-Meteo Weather & Air Quality API with 10m cache and transparent fallback)
  - `simEnabled`: `true` | `false`
  - `simAqiDelta`: integer (non-destructive scenario overlay)
  - `simWindKmh`: number (optional simulated wind speed override)

### 3. `GET /api/environment/zones`
Returns provenance, city summary, and normalized objects for `BLR-001` through `BLR-005`.

### 4. `GET /api/environment/zones/{zoneId}`
Returns detailed telemetry, observations, forecast, risk factor breakdown, and zone-filtered alerts for a single zone (e.g., `BLR-002`). Returns HTTP `404` for unknown IDs.

### 5. `GET /api/environment/history`
Returns time-series data for historical charts.
- **Query Params**:
  - `zoneId`: `BLR-001`..`BLR-005`
  - `range`: `24h` | `7d` | `30d`
- Includes `"isSimulatedHistoricalDataset": true | false` so clients never confuse sample curves with live measurements.

### 6. `GET /api/environment/alerts`
Returns rule-generated environmental advisories sorted by acknowledgement and severity (`critical`, `warning`, `info`).
- **Query Params**:
  - `severity`: `all` | `critical` | `warning` | `info` | `acknowledged`

### 7. `POST /api/environment/alerts/{alertId}/acknowledge`
Persists alert acknowledgement and returns `{ alertId, acknowledged: true, timestamp }`.

### 8. `GET /api/environment/heatmap`
Returns a WGS84 GeoJSON `FeatureCollection` styled for the requested environmental layer (`aqi`, `pm25`, `pm10`, `temp`, `humidity`, `risk`).

### 9. `GET /api/environment/winter-twin`
Returns the complete **WINTER-TWIN** integration contract (`winter-twin-v1.0`) combining provenance, simulation overlay metadata, normalized zone observations, risk breakdown, alerts, and GeoJSON heatmap.
