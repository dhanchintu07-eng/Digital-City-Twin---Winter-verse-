# WINTER-TWIN Integration Guide (WINTERVERSE Subsystem P1)

`WINTER-AIR` operates as an independent urban environmental module that exposes standardized geospatial and telemetry contracts for the central **WINTERVERSE Digital Twin (`WINTER-TWIN`)**.

## Integration Principles

1. **Frontend-Independent Contract**: Central WINTER-TWIN consumes `/api/environment/winter-twin` or `/api/environment/heatmap` directly over HTTPS/JSON without any dependency on WINTER-AIR UI components.
2. **Consistent Spatial Reference**: All coordinates and GeoJSON polygons adhere strictly to **WGS84 (`EPSG:4326`)** using shared logical zone IDs (`BLR-001`..`BLR-005`).
3. **Strict Data Provenance**: Every observation carries `value`, `unit`, `timestamp`, `zoneId`, `source`, `status` (`valid | missing | stale`), and `classification` (`actual | simulated`).
4. **Non-Destructive Scenario Overlays**: Passing `simEnabled=true&simAqiDelta=...&simWindKmh=...` computes projected zone risk and alerts in a cloned layer without modifying stored baseline observations in Express cache or DynamoDB.
5. **Non-Official Risk Transparency**: The `risk` object includes `"isOfficialStandard": false`, `completenessPct`, `confidence`, and factor weights so WINTER-TWIN never misrepresents the app-defined composite score as a statutory index.
