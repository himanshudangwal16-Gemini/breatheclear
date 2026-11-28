"""Pure-Python AQI breakpoint conversions (US EPA 2024, India CPCB NAQI, EU EAQI, WHO 2021)."""

from __future__ import annotations

import math
from typing import Any

US_PM25_BREAKPOINTS = [
    (0.0, 9.0, 0, 50),
    (9.1, 35.4, 51, 100),
    (35.5, 55.4, 101, 150),
    (55.5, 125.4, 151, 200),
    (125.5, 225.4, 201, 300),
    (225.5, 325.4, 301, 400),
    (325.5, 500.4, 401, 500),
]

US_PM10_BREAKPOINTS = [
    (0.0, 54.0, 0, 50),
    (55.0, 154.0, 51, 100),
    (155.0, 254.0, 101, 150),
    (255.0, 354.0, 151, 200),
    (355.0, 424.0, 201, 300),
    (425.0, 504.0, 301, 400),
    (505.0, 604.0, 401, 500),
]

INDIA_PM25_BREAKPOINTS = [
    (0.0, 30.0, 0, 50),
    (31.0, 60.0, 51, 100),
    (61.0, 90.0, 101, 200),
    (91.0, 120.0, 201, 300),
    (121.0, 250.0, 301, 400),
    (251.0, 500.0, 401, 500),
]

INDIA_PM10_BREAKPOINTS = [
    (0.0, 50.0, 0, 50),
    (51.0, 100.0, 51, 100),
    (101.0, 250.0, 101, 200),
    (251.0, 350.0, 201, 300),
    (351.0, 430.0, 301, 400),
    (431.0, 600.0, 401, 500),
]

INDIA_NO2_BREAKPOINTS = [
    (0.0, 40.0, 0, 50),
    (41.0, 80.0, 51, 100),
    (81.0, 180.0, 101, 200),
    (181.0, 280.0, 201, 300),
    (281.0, 400.0, 301, 400),
    (401.0, 600.0, 401, 500),
]

WHO_2021_GUIDELINES: dict[str, float] = {
    "pm2_5": 15.0,
    "pm10": 45.0,
    "no2": 25.0,
    "o3": 100.0,
    "so2": 40.0,
    "co": 4000.0,
}


def _interpolate(conc: float | None, bps: list[tuple[float, float, int, int]]) -> int | None:
    if conc is None or math.isnan(conc) or conc < 0:
        return None
    truncated = math.floor(conc * 10) / 10.0
    for c_low, c_high, i_low, i_high in bps:
        if truncated <= c_high:
            c = max(truncated, c_low)
            return round(((i_high - i_low) / (c_high - c_low)) * (c - c_low) + i_low)
    c_low, c_high, i_low, i_high = bps[-1]
    extra = ((i_high - i_low) / (c_high - c_low)) * (truncated - c_high)
    return min(999, round(i_high + extra))


def compute_us_pm25_aqi(pm25: float | None) -> int | None:
    return _interpolate(pm25, US_PM25_BREAKPOINTS)


def compute_us_pm10_aqi(pm10: float | None) -> int | None:
    return _interpolate(pm10, US_PM10_BREAKPOINTS)


def compute_india_naqi(pm2_5: float | None, pm10: float | None, no2: float | None) -> int | None:
    subs = [
        v
        for v in (
            _interpolate(pm2_5, INDIA_PM25_BREAKPOINTS),
            _interpolate(pm10, INDIA_PM10_BREAKPOINTS),
            _interpolate(no2, INDIA_NO2_BREAKPOINTS),
        )
        if v is not None
    ]
    return max(subs) if subs else None


def compute_eu_aqi_from_pm25(pm25: float | None) -> int | None:
    if pm25 is None or math.isnan(pm25) or pm25 < 0:
        return None
    if pm25 <= 10:
        return round((pm25 / 10.0) * 20)
    if pm25 <= 20:
        return round(20 + ((pm25 - 10.0) / 10.0) * 20)
    if pm25 <= 25:
        return round(40 + ((pm25 - 20.0) / 5.0) * 20)
    if pm25 <= 50:
        return round(60 + ((pm25 - 25.0) / 25.0) * 20)
    if pm25 <= 75:
        return round(80 + ((pm25 - 50.0) / 25.0) * 20)
    return min(200, round(100 + ((pm25 - 75.0) / 25.0) * 20))


def rate_us_epa(aqi: int | None) -> dict[str, Any]:
    if aqi is None:
        return {"scale": "us_epa", "scaleLabel": "US EPA AQI", "value": None, "category": "Unavailable", "severityIndex": 1, "iconName": "info", "colorToken": "fair"}
    tiers = [
        (50, "Good", 1, "check-circle", "good"),
        (100, "Moderate", 2, "info", "fair"),
        (150, "Unhealthy for Sensitive Groups", 3, "alert-circle", "moderate"),
        (200, "Unhealthy", 4, "alert-triangle", "poor"),
        (300, "Very Unhealthy", 5, "shield-alert", "very_poor"),
    ]
    for limit, cat, sev, icon, token in tiers:
        if aqi <= limit:
            return {"scale": "us_epa", "scaleLabel": "US EPA AQI", "value": aqi, "category": cat, "severityIndex": sev, "iconName": icon, "colorToken": token}
    return {"scale": "us_epa", "scaleLabel": "US EPA AQI", "value": aqi, "category": "Hazardous", "severityIndex": 6, "iconName": "octagon-alert", "colorToken": "severe"}


def rate_india_naqi(aqi: int | None) -> dict[str, Any]:
    if aqi is None:
        return {"scale": "india_naqi", "scaleLabel": "India NAQI (CPCB)", "value": None, "category": "Unavailable", "severityIndex": 1, "iconName": "info", "colorToken": "fair"}
    tiers = [
        (50, "Good", 1, "check-circle", "good"),
        (100, "Satisfactory", 2, "info", "fair"),
        (200, "Moderate", 3, "alert-circle", "moderate"),
        (300, "Poor", 4, "alert-triangle", "poor"),
        (400, "Very Poor", 5, "shield-alert", "very_poor"),
    ]
    for limit, cat, sev, icon, token in tiers:
        if aqi <= limit:
            return {"scale": "india_naqi", "scaleLabel": "India NAQI (CPCB)", "value": aqi, "category": cat, "severityIndex": sev, "iconName": icon, "colorToken": token}
    return {"scale": "india_naqi", "scaleLabel": "India NAQI (CPCB)", "value": aqi, "category": "Severe", "severityIndex": 6, "iconName": "octagon-alert", "colorToken": "severe"}


def rate_eu_eaqi(aqi: int | None) -> dict[str, Any]:
    if aqi is None:
        return {"scale": "eu_eaqi", "scaleLabel": "European EAQI", "value": None, "category": "Unavailable", "severityIndex": 1, "iconName": "info", "colorToken": "fair"}
    tiers = [
        (20, "Good", 1, "check-circle", "good"),
        (40, "Fair", 2, "info", "fair"),
        (60, "Moderate", 3, "alert-circle", "moderate"),
        (80, "Poor", 4, "alert-triangle", "poor"),
        (100, "Very Poor", 5, "shield-alert", "very_poor"),
    ]
    for limit, cat, sev, icon, token in tiers:
        if aqi <= limit:
            return {"scale": "eu_eaqi", "scaleLabel": "European EAQI", "value": aqi, "category": cat, "severityIndex": sev, "iconName": icon, "colorToken": token}
    return {"scale": "eu_eaqi", "scaleLabel": "European EAQI", "value": aqi, "category": "Extremely Poor", "severityIndex": 6, "iconName": "octagon-alert", "colorToken": "severe"}


def build_all_scales(us_aqi: int | None, india_naqi: int | None, eu_aqi: int | None) -> dict[str, dict[str, Any]]:
    return {
        "us_epa": rate_us_epa(us_aqi),
        "india_naqi": rate_india_naqi(india_naqi),
        "eu_eaqi": rate_eu_eaqi(eu_aqi),
    }
