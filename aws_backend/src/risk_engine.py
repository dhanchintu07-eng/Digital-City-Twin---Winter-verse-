"""
WINTER-AIR Non-Double-Counted Environmental Risk Engine (Python Lambda Module).
Matches the frontend/Node risk contract strictly (0-100 app-defined score, never an official standard).
"""

from typing import Any, Dict, Optional


def get_risk_band(score: Optional[int]) -> Dict[str, str]:
    if score is None:
        return {"category": "Insufficient data", "color": "#94A3B8"}
    if score >= 75:
        return {"category": "Very High", "color": "#C94B45"}
    if score >= 50:
        return {"category": "High", "color": "#E6A23C"}
    if score >= 25:
        return {"category": "Moderate", "color": "#7CE0B0"}
    return {"category": "Low", "color": "#247C68"}


def compute_zone_risk(obs: Dict[str, Optional[float]]) -> Dict[str, Any]:
    pm25 = obs.get("pm25")
    pm10 = obs.get("pm10")
    temp_c = obs.get("tempC")
    humidity = obs.get("humidity")
    wind_kmh = obs.get("windKmh")

    core = [pm25, pm10, temp_c, humidity, wind_kmh]
    present = sum(1 for v in core if v is not None)
    completeness_pct = round((present / len(core)) * 100)

    if any(v is None for v in core):
        return {
            "score": None,
            "category": "Insufficient data",
            "color": "#94A3B8",
            "completenessPct": completeness_pct,
            "confidence": "Insufficient",
            "topDriver": "Missing sensor readings",
            "explanation": "Insufficient data: required particulate or weather readings are unavailable.",
            "isOfficialStandard": False,
            "factors": [],
        }

    # Non-double-counted components: PM2.5 + excess coarse dust (PM10 - PM2.5) + wind + inversion
    fine_pts = round(min(58.0, max(0.0, (pm25 / 72.0) * 58.0)), 1)
    coarse_excess = max(0.0, pm10 - pm25)
    coarse_pts = round(min(14.0, (coarse_excess / 70.0) * 14.0), 1)
    wind_pts = round(min(18.0, max(0.0, ((16.0 - wind_kmh) / 10.0) * 18.0)), 1)
    if temp_c <= 18.5 and humidity >= 70:
        inversion_pts = round(min(10.0, ((19.5 - temp_c) * 1.8) + ((humidity - 68.0) * 0.22)), 1)
    else:
        inversion_pts = 2.0

    score = round(min(100.0, max(0.0, fine_pts + coarse_pts + wind_pts + inversion_pts)))
    band = get_risk_band(score)

    if fine_pts >= 42 and wind_pts >= 11:
        driver = "High PM2.5 + Calm Air"
        explanation = "Elevated fine particulates combined with calm air keep street-level haze lingering."
    elif coarse_pts >= 9.5:
        driver = "PM2.5 + Coarse Corridor Dust"
        explanation = "Both fine combustion particles and coarse roadside dust elevate local risk."
    elif score < 45:
        driver = "Open Airflow Dispersion"
        explanation = "Steady airflow helps dilute emissions despite cool morning humidity."
    else:
        driver = "PM2.5 + Light Breeze"
        explanation = "Cool winter air and mild wind slow down natural particle clearing."

    return {
        "score": score,
        "category": band["category"],
        "color": band["color"],
        "completenessPct": completeness_pct,
        "confidence": "High" if completeness_pct == 100 else "Moderate",
        "topDriver": driver,
        "explanation": explanation,
        "isOfficialStandard": False,
        "factors": [
            {"label": "Fine Particles (PM2.5)", "points": fine_pts, "maxPoints": 58},
            {"label": "Coarse Dust Excess (PM10 - PM2.5)", "points": coarse_pts, "maxPoints": 14},
            {"label": "Low Wind Trapping", "points": wind_pts, "maxPoints": 18},
            {"label": "Cool-Mist Retention", "points": inversion_pts, "maxPoints": 10},
        ],
    }
