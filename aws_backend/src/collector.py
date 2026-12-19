"""
WINTER-AIR Deterministic Rule-Based Alert Generator & Data Collector (Python AWS Lambda).
"""

import json
import os
import urllib.request
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from risk_engine import compute_zone_risk

DEFAULT_THRESHOLDS = {
    "aqiWarn": 100,
    "aqiCrit": 150,
    "pm25Warn": 40,
    "pm25Crit": 60,
    "rhInfo": 79,
    "windCalmInfo": 9,
}


def load_local_geojson() -> Dict[str, Any]:
    geo_path = os.path.join(os.path.dirname(__file__), "..", "data", "bengaluru_zones.geojson")
    with open(geo_path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def fetch_open_meteo_for_zones(zones_meta: List[Dict[str, Any]]) -> Optional[List[Dict[str, Any]]]:
    try:
        lats = ",".join(f"{z['centroidLat']:.4f}" for z in zones_meta)
        lons = ",".join(f"{z['centroidLon']:.4f}" for z in zones_meta)
        wx_url = (
            f"https://api.open-meteo.com/v1/forecast?latitude={lats}&longitude={lons}"
            "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation,visibility"
            "&timezone=Asia%2FKolkata"
        )
        aq_url = (
            f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lats}&longitude={lons}"
            "&current=us_aqi,pm2_5,pm10&timezone=Asia%2FKolkata"
        )

        with urllib.request.urlopen(wx_url, timeout=6) as wx_resp:
            wx_raw = json.loads(wx_resp.read().decode("utf-8"))
        with urllib.request.urlopen(aq_url, timeout=6) as aq_resp:
            aq_raw = json.loads(aq_resp.read().decode("utf-8"))

        wx_list = wx_raw if isinstance(wx_raw, list) else [wx_raw]
        aq_list = aq_raw if isinstance(aq_raw, list) else [aq_raw]
        now_iso = datetime.now(timezone.utc).isoformat()

        results = []
        for idx, meta in enumerate(zones_meta):
            cur_wx = wx_list[idx].get("current", {})
            cur_aq = aq_list[idx].get("current", {})
            vis_m = cur_wx.get("visibility")
            obs = {
                "zoneId": meta["zoneId"],
                "name": meta["name"],
                "aqi": cur_aq.get("us_aqi"),
                "pm25": cur_aq.get("pm2_5"),
                "pm10": cur_aq.get("pm10"),
                "tempC": cur_wx.get("temperature_2m"),
                "humidity": cur_wx.get("relative_humidity_2m"),
                "windKmh": cur_wx.get("wind_speed_10m"),
                "windDirDeg": cur_wx.get("wind_direction_10m"),
                "visibilityKm": round(vis_m / 1000.0, 1) if vis_m is not None else None,
                "timestamp": now_iso,
                "source": "Open-Meteo Weather & Air Quality API",
                "classification": "actual",
            }
            obs["risk"] = compute_zone_risk(obs)
            results.append(obs)
        return results
    except Exception:
        return None


def evaluate_alerts(zones: List[Dict[str, Any]], acknowledged_ids: List[str]) -> List[Dict[str, Any]]:
    alerts: List[Dict[str, Any]] = []
    ack_set = set(acknowledged_ids)
    t = DEFAULT_THRESHOLDS

    for z in zones:
        zid = z["zoneId"]
        zname = z["name"]
        ts = z.get("timestamp") or datetime.now(timezone.utc).isoformat()
        aqi = z.get("aqi")
        pm25 = z.get("pm25")

        if aqi is None or pm25 is None:
            aid = f"ALT-{zid}-missing"
            alerts.append({
                "id": aid,
                "zoneId": zid,
                "zoneName": zname,
                "category": "Data Source Status",
                "severity": "info",
                "issue": "Sensor Measurements Unavailable",
                "explanation": f"{zname} is missing particulate or AQI values.",
                "timestamp": ts,
                "acknowledged": aid in ack_set,
                "classification": z.get("classification", "simulated"),
            })
            continue

        if aqi >= t["aqiCrit"] or pm25 >= t["pm25Crit"]:
            aid = f"ALT-{zid}-crit"
            alerts.append({
                "id": aid,
                "zoneId": zid,
                "zoneName": zname,
                "category": "Elevated Particulate Matter" if pm25 >= t["pm25Crit"] else "High AQI",
                "severity": "critical",
                "issue": "Critical Fine Particle & AQI Level",
                "explanation": f"AQI {aqi} (PM2.5 {pm25} µg/m³) exceeds critical threshold ({t['aqiCrit']}).",
                "timestamp": ts,
                "acknowledged": aid in ack_set,
                "classification": z.get("classification", "simulated"),
            })
        elif aqi >= t["aqiWarn"] or pm25 >= t["pm25Warn"]:
            aid = f"ALT-{zid}-warn"
            alerts.append({
                "id": aid,
                "zoneId": zid,
                "zoneName": zname,
                "category": "High AQI",
                "severity": "warning",
                "issue": "Elevated Urban AQI Window",
                "explanation": f"AQI {aqi} crosses warning threshold ({t['aqiWarn']}).",
                "timestamp": ts,
                "acknowledged": aid in ack_set,
                "classification": z.get("classification", "simulated"),
            })

    return alerts
