"""Pluggable async data providers (Open-Meteo global + optional OpenAQ v3, WAQI, NASA FIRMS)."""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.models.schemas import GeoLocation
from app.services.aqi_scales import (
    WHO_2021_GUIDELINES,
    build_all_scales,
    compute_eu_aqi_from_pm25,
    compute_india_naqi,
    compute_us_pm10_aqi,
    compute_us_pm25_aqi,
)

PRESET_CITIES: list[dict[str, Any]] = [
    {"name": "New Delhi", "admin1": "Delhi NCR", "country": "India", "countryCode": "IN", "latitude": 28.6139, "longitude": 77.209, "timezone": "Asia/Kolkata"},
    {"name": "Lahore", "admin1": "Punjab", "country": "Pakistan", "countryCode": "PK", "latitude": 31.5204, "longitude": 74.3587, "timezone": "Asia/Karachi"},
    {"name": "Kathmandu", "admin1": "Bagmati", "country": "Nepal", "countryCode": "NP", "latitude": 27.7172, "longitude": 85.324, "timezone": "Asia/Kathmandu"},
    {"name": "Beijing", "admin1": "Beijing", "country": "China", "countryCode": "CN", "latitude": 39.9042, "longitude": 116.4074, "timezone": "Asia/Shanghai"},
    {"name": "Los Angeles", "admin1": "California", "country": "United States", "countryCode": "US", "latitude": 34.0522, "longitude": -118.2437, "timezone": "America/Los_Angeles"},
    {"name": "London", "admin1": "Greater London", "country": "United Kingdom", "countryCode": "GB", "latitude": 51.5072, "longitude": -0.1276, "timezone": "Europe/London"},
]


class TtlCache:
    """Simple in-memory TTL cache with stale read fallback."""

    def __init__(self) -> None:
        self._store: dict[str, tuple[Any, float, float]] = {}

    def get(self, key: str) -> tuple[Any, float] | None:
        item = self._store.get(key)
        if not item:
            return None
        val, stored_at, expires_at = item
        if time.monotonic() > expires_at:
            return None
        return val, stored_at

    def get_stale(self, key: str) -> tuple[Any, float] | None:
        item = self._store.get(key)
        return (item[0], item[1]) if item else None

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        now = time.monotonic()
        self._store[key] = (value, now, now + ttl_seconds)


class AirQualityProviderService:
    """Async multi-source air-quality and weather-dispersion orchestrator."""

    def __init__(self, settings: Settings | None = None, client: httpx.AsyncClient | None = None) -> None:
        self.settings = settings or get_settings()
        self._injected_client = client
        self._geo_cache = TtlCache()
        self._aq_cache = TtlCache()

    async def _get_json(self, client: httpx.AsyncClient, url: str, headers: dict[str, str] | None = None, retries: int = 1) -> dict[str, Any]:
        last_exc: Exception | None = None
        for attempt in range(retries + 1):
            try:
                resp = await client.get(url, headers=headers, timeout=self.settings.http_timeout_seconds)
                resp.raise_for_status()
                return resp.json()
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                if attempt < retries:
                    await asyncio.sleep(0.3 * (attempt + 1))
        assert last_exc is not None
        raise last_exc

    async def geocode(self, query: str) -> list[dict[str, Any]]:
        cleaned = query.strip()
        if not cleaned:
            return PRESET_CITIES
        key = cleaned.lower()
        cached = self._geo_cache.get(key)
        if cached:
            return cached[0]

        url = f"https://geocoding-api.open-meteo.com/v1/search?name={httpx.QueryParams({'name': cleaned})['name']}&count=6&language=en&format=json"
        try:
            if self._injected_client:
                data = await self._get_json(self._injected_client, url)
            else:
                async with httpx.AsyncClient() as client:
                    data = await self._get_json(client, url)
            results = [
                {
                    "name": item["name"],
                    "admin1": item.get("admin1"),
                    "country": item.get("country", "Unknown"),
                    "countryCode": item.get("country_code"),
                    "latitude": round(float(item["latitude"]), 4),
                    "longitude": round(float(item["longitude"]), 4),
                    "timezone": item.get("timezone", "auto"),
                }
                for item in data.get("results", [])
            ]
            self._geo_cache.set(key, results, 3600)
            return results
        except Exception:  # noqa: BLE001
            return [c for c in PRESET_CITIES if key in c["name"].lower() or key in c["country"].lower()]

    @staticmethod
    def _format_hour(iso_time: str) -> str:
        if "T" not in iso_time:
            return iso_time
        hour = int(iso_time.split("T")[1][:2])
        suffix = "PM" if hour >= 12 else "AM"
        h12 = 12 if hour % 12 == 0 else hour % 12
        return f"{h12} {suffix}"

    @staticmethod
    def _evaluate_dispersion(temp: float | None, rh: float | None, wind: float | None, blh: float | None, precip: float | None) -> tuple[str, str]:
        if wind is None and blh is None:
            return "unknown", "Live meteorological dispersion data is currently unavailable."
        low_wind = wind is not None and wind < 8
        shallow = blh is not None and blh < 450
        if precip is not None and precip >= 0.8 and not low_wind:
            return "low", f"Active precipitation ({precip:.1f} mm) and wind ({wind:.0f} km/h) are actively washing out particulates."
        if (low_wind and shallow) or (low_wind and (rh or 0) >= 75 and (temp or 20) <= 18):
            return "high", f"Strong pollutant trapping: light wind ({wind or 0:.1f} km/h) and shallow mixing layer ({round(blh) if blh else '—'} m) are trapping emissions near ground level."
        if (wind is not None and wind < 14) or (blh is not None and blh < 900):
            return "moderate", f"Moderate atmospheric mixing with {wind or 0:.1f} km/h winds; rush-hour emissions can still accumulate."
        return "low", f"Good atmospheric dispersion: steady {wind or 0:.1f} km/h winds are helping dilute urban smog."

    async def fetch_snapshot(self, location: GeoLocation) -> dict[str, Any]:
        lat = round(location.latitude, 3)
        lon = round(location.longitude, 3)
        cache_key = f"{lat},{lon}"
        cached = self._aq_cache.get(cache_key)
        if cached:
            val, stored_at = cached
            age_min = max(0, round((time.monotonic() - stored_at) / 60))
            out = {**val, "provenance": {**val["provenance"], "isCached": True, "dataAgeMinutes": age_min}}
            return out

        aq_url = (
            f"https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lon}"
            "&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index,us_aqi,european_aqi"
            "&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,uv_index,us_aqi,european_aqi&forecast_days=2&timezone=auto"
        )
        weather_url = (
            f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}"
            "&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,visibility"
            "&hourly=temperature_2m,wind_speed_10m,boundary_layer_height&forecast_days=2&timezone=auto"
        )

        async def run_calls(client: httpx.AsyncClient) -> tuple[Any, Any]:
            return await asyncio.gather(
                self._get_json(client, aq_url),
                self._get_json(client, weather_url),
                return_exceptions=True,
            )

        if self._injected_client:
            aq_res, weather_res = await run_calls(self._injected_client)
        else:
            async with httpx.AsyncClient() as client:
                aq_res, weather_res = await run_calls(client)

        if isinstance(aq_res, Exception):
            stale = self._aq_cache.get_stale(cache_key)
            if stale:
                val, stored_at = stale
                return {
                    **val,
                    "provenance": {
                        **val["provenance"],
                        "isCached": True,
                        "isFallback": True,
                        "confidence": "low",
                        "dataAgeMinutes": max(1, round((time.monotonic() - stored_at) / 60)),
                        "fallbackNotice": "Live provider unavailable; showing cached snapshot without inventing numbers.",
                    },
                }
            return {
                "location": location.model_dump(),
                "current": {"usAqi": None, "euAqi": None, "indiaNaqi": None, "dominantPollutant": "Unavailable", "dustUgM3": None, "uvIndex": None, "pollutants": [], "scales": build_all_scales(None, None, None)},
                "weather": {"temperatureC": None, "humidityPct": None, "windSpeedKmh": None, "windDirectionDeg": None, "boundaryLayerHeightM": None, "precipitationMm": None, "visibilityM": None, "inversionRisk": "unknown", "dispersionSummary": "Live weather and air-quality providers could not be reached. No numbers were invented."},
                "hourly": [],
                "provenance": {"sources": ["Offline precautionary fallback"], "fetchedAtIso": datetime.now(timezone.utc).isoformat(), "dataAgeMinutes": 0, "confidence": "low", "isCached": False, "isFallback": True, "fallbackNotice": "Live APIs unreachable; showing precautionary guidance only."},
            }

        weather = None if isinstance(weather_res, Exception) else weather_res
        cur = aq_res.get("current", {})
        w_cur = weather.get("current", {}) if weather else {}
        pm25 = cur.get("pm2_5")
        pm10 = cur.get("pm10")
        no2 = cur.get("nitrogen_dioxide")
        o3 = cur.get("ozone")
        so2 = cur.get("sulphur_dioxide")
        co = cur.get("carbon_monoxide")

        us_aqi = round(cur["us_aqi"]) if cur.get("us_aqi") is not None else compute_us_pm25_aqi(pm25)
        eu_aqi = round(cur["european_aqi"]) if cur.get("european_aqi") is not None else compute_eu_aqi_from_pm25(pm25)
        india_naqi = compute_india_naqi(pm25, pm10, no2)

        def make_p(key: str, label: str, val: float | None, sub: int | None = None) -> dict[str, Any]:
            limit = WHO_2021_GUIDELINES[key]
            return {
                "key": key,
                "label": label,
                "value": round(val, 1) if val is not None else None,
                "unit": "µg/m³",
                "who2021Guideline": limit,
                "whoRatio": round(val / limit, 1) if val is not None else None,
                "usSubAqi": sub,
            }

        pollutants = [
            make_p("pm2_5", "PM2.5", pm25, compute_us_pm25_aqi(pm25)),
            make_p("pm10", "PM10", pm10, compute_us_pm10_aqi(pm10)),
            make_p("no2", "NO2", no2),
            make_p("o3", "O3 (Ozone)", o3),
            make_p("so2", "SO2", so2),
            make_p("co", "CO", co),
        ]
        dominant = max(pollutants, key=lambda p: p["whoRatio"] or -1.0)["label"]

        blh_list = (weather or {}).get("hourly", {}).get("boundary_layer_height", [])
        blh_m = round(blh_list[0]) if blh_list and blh_list[0] is not None else None
        inv_risk, disp_summary = self._evaluate_dispersion(
            w_cur.get("temperature_2m"), w_cur.get("relative_humidity_2m"), w_cur.get("wind_speed_10m"), blh_m, w_cur.get("precipitation")
        )

        hourly_aq = aq_res.get("hourly", {})
        times = hourly_aq.get("time", [])[:36]
        hourly = []
        for idx, t in enumerate(times):
            hp25 = hourly_aq.get("pm2_5", [None] * len(times))[idx]
            hp10 = hourly_aq.get("pm10", [None] * len(times))[idx]
            hno2 = hourly_aq.get("nitrogen_dioxide", [None] * len(times))[idx]
            hus = hourly_aq.get("us_aqi", [None] * len(times))[idx]
            heu = hourly_aq.get("european_aqi", [None] * len(times))[idx]
            hourly.append(
                {
                    "time": t,
                    "hourLabel": self._format_hour(t),
                    "pm2_5": round(hp25, 1) if hp25 is not None else None,
                    "pm10": round(hp10, 1) if hp10 is not None else None,
                    "no2": round(hno2, 1) if hno2 is not None else None,
                    "o3": hourly_aq.get("ozone", [None] * len(times))[idx],
                    "usAqi": round(hus) if hus is not None else compute_us_pm25_aqi(hp25),
                    "euAqi": round(heu) if heu is not None else compute_eu_aqi_from_pm25(hp25),
                    "indiaNaqi": compute_india_naqi(hp25, hp10, hno2),
                    "uvIndex": hourly_aq.get("uv_index", [None] * len(times))[idx],
                    "windSpeedKmh": (weather or {}).get("hourly", {}).get("wind_speed_10m", [None] * len(times))[idx] if weather else None,
                    "temperatureC": (weather or {}).get("hourly", {}).get("temperature_2m", [None] * len(times))[idx] if weather else None,
                }
            )

        snapshot = {
            "location": {**location.model_dump(), "timezone": aq_res.get("timezone", location.timezone)},
            "current": {
                "usAqi": us_aqi,
                "euAqi": eu_aqi,
                "indiaNaqi": india_naqi,
                "dominantPollutant": dominant,
                "dustUgM3": cur.get("dust"),
                "uvIndex": cur.get("uv_index"),
                "pollutants": pollutants,
                "scales": build_all_scales(us_aqi, india_naqi, eu_aqi),
            },
            "weather": {
                "temperatureC": w_cur.get("temperature_2m"),
                "humidityPct": w_cur.get("relative_humidity_2m"),
                "windSpeedKmh": w_cur.get("wind_speed_10m"),
                "windDirectionDeg": w_cur.get("wind_direction_10m"),
                "boundaryLayerHeightM": blh_m,
                "precipitationMm": w_cur.get("precipitation"),
                "visibilityM": w_cur.get("visibility"),
                "inversionRisk": inv_risk,
                "dispersionSummary": disp_summary,
            },
            "hourly": hourly,
            "provenance": {
                "sources": ["Open-Meteo Air Quality (CAMS/Global)"] + (["Open-Meteo Weather & Dispersion"] if weather else []),
                "fetchedAtIso": datetime.now(timezone.utc).isoformat(),
                "dataAgeMinutes": 0,
                "confidence": "high" if weather else "medium",
                "isCached": False,
                "isFallback": False,
            },
        }
        self._aq_cache.set(cache_key, snapshot, self.settings.aqi_cache_ttl_seconds)
        return snapshot
