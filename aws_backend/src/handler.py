"""
WINTER-AIR Storage & API Lambda Router (DynamoDB + S3 with automatic local demo fallback).
"""

import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List

from collector import evaluate_alerts, fetch_open_meteo_for_zones, load_local_geojson
from risk_engine import compute_zone_risk

try:
    import boto3  # type: ignore
except ImportError:
    boto3 = None

DEMO_SAMPLES = {
    "BLR-001": {"aqi": 118, "pm25": 44, "pm10": 84, "tempC": 17.6, "humidity": 78, "windKmh": 11, "windDirDeg": 78},
    "BLR-002": {"aqi": 156, "pm25": 62, "pm10": 118, "tempC": 17.1, "humidity": 82, "windKmh": 8, "windDirDeg": 88},
    "BLR-003": {"aqi": 164, "pm25": 68, "pm10": 126, "tempC": 16.9, "humidity": 80, "windKmh": 7, "windDirDeg": 70},
    "BLR-004": {"aqi": 86, "pm25": 31, "pm10": 64, "tempC": 16.5, "humidity": 83, "windKmh": 15, "windDirDeg": 64},
    "BLR-005": {"aqi": 104, "pm25": 39, "pm10": 76, "tempC": 17.2, "humidity": 79, "windKmh": 12, "windDirDeg": 92},
}

_LOCAL_ACKS: List[str] = []


def _resp(status: int, body: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(body),
    }


def _build_zones(mode: str) -> Dict[str, Any]:
    geojson = load_local_geojson()
    metas = [f["properties"] for f in geojson["features"]]

    if mode == "live":
        live = fetch_open_meteo_for_zones(metas)
        if live:
            return {"zones": live, "classification": "actual", "isDemoData": False, "geojson": geojson}

    ts = datetime.now(timezone.utc).isoformat()
    zones = []
    for meta in metas:
        zid = meta["zoneId"]
        sample = DEMO_SAMPLES[zid]
        z = {
            "zoneId": zid,
            "name": meta["name"],
            **sample,
            "visibilityKm": None,
            "timestamp": ts,
            "source": "WINTER-AIR Demo Dataset (DEMO DATA)",
            "classification": "simulated",
        }
        z["risk"] = compute_zone_risk(z)
        zones.append(z)
    return {"zones": zones, "classification": "simulated", "isDemoData": True, "geojson": geojson}


def scheduled_ingest_handler(_event: Dict[str, Any], _context: Any) -> Dict[str, Any]:
    bundle = _build_zones("live")
    table_name = os.environ.get("OBSERVATIONS_TABLE")
    if boto3 and table_name:
        dynamodb = boto3.resource("dynamodb")
        table = dynamodb.Table(table_name)
        for z in bundle["zones"]:
            table.put_item(Item={"pk": z["zoneId"], "sk": z["timestamp"], "payload": json.dumps(z)})
    return {"status": "ingested", "count": len(bundle["zones"]), "classification": bundle["classification"]}


def lambda_handler(event: Dict[str, Any], _context: Any) -> Dict[str, Any]:
    path = event.get("rawPath") or event.get("path") or "/api/environment"
    method = (event.get("requestContext", {}).get("http", {}).get("method") or event.get("httpMethod") or "GET").upper()
    query = event.get("queryStringParameters") or {}
    mode = "live" if query.get("mode") == "live" else "demo"

    if path.endswith("/health"):
        return _resp(200, {"service": "WINTER-AIR Lambda", "status": "healthy", "timestamp": datetime.now(timezone.utc).isoformat()})

    if method == "POST" and "/acknowledge" in path:
        parts = path.strip("/").split("/")
        alert_id = parts[-2] if len(parts) >= 2 else ""
        if alert_id and alert_id not in _LOCAL_ACKS:
            _LOCAL_ACKS.append(alert_id)
        return _resp(200, {"alertId": alert_id, "acknowledged": True, "timestamp": datetime.now(timezone.utc).isoformat()})

    bundle = _build_zones(mode)
    alerts = evaluate_alerts(bundle["zones"], _LOCAL_ACKS)

    if path.endswith("/heatmap"):
        return _resp(200, bundle["geojson"])
    if path.endswith("/alerts"):
        return _resp(200, {"classification": bundle["classification"], "alerts": alerts})
    if "/zones/" in path:
        zid = path.rstrip("/").split("/")[-1].upper()
        match = next((z for z in bundle["zones"] if z["zoneId"] == zid), None)
        if not match:
            return _resp(404, {"error": "Zone not found", "zoneId": zid})
        return _resp(200, {"classification": bundle["classification"], "zone": match})
    if path.endswith("/zones"):
        return _resp(200, {"classification": bundle["classification"], "zones": bundle["zones"]})

    return _resp(
        200,
        {
            "system": "WINTERVERSE",
            "module": "WINTER-AIR",
            "isDemoData": bundle["isDemoData"],
            "classification": bundle["classification"],
            "zones": bundle["zones"],
            "alerts": alerts,
        },
    )
