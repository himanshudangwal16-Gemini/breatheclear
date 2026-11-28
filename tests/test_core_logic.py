"""Unit tests for AQI scale conversions, decision engine, impact calculator, and input validation."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.models.schemas import GeoLocation, HouseholdFlags, UserProfile
from app.services.aqi_scales import (
    compute_eu_aqi_from_pm25,
    compute_india_naqi,
    compute_us_pm10_aqi,
    compute_us_pm25_aqi,
    rate_eu_eaqi,
    rate_india_naqi,
    rate_us_epa,
)
from app.services.decision_engine import compute_cadr, compute_risk_tier, run_decision_engine
from app.services.impact import calculate_impact_alternatives


def test_us_pm25_and_pm10_aqi_breakpoints():
    assert compute_us_pm25_aqi(0.0) == 0
    assert compute_us_pm25_aqi(9.0) == 50
    assert compute_us_pm25_aqi(35.4) == 100
    assert compute_us_pm25_aqi(55.4) == 150
    assert compute_us_pm25_aqi(150.0) > 200
    assert compute_us_pm25_aqi(None) is None
    assert compute_us_pm25_aqi(-5.0) is None
    assert compute_us_pm10_aqi(54.0) == 50


def test_india_naqi_and_eu_eaqi_scales():
    assert compute_india_naqi(30.0, 50.0, 40.0) == 50
    assert compute_india_naqi(120.0, 100.0, 50.0) == 300
    assert compute_india_naqi(None, None, None) is None
    assert compute_eu_aqi_from_pm25(10.0) == 20
    assert compute_eu_aqi_from_pm25(50.0) == 80
    assert rate_us_epa(42)["category"] == "Good"
    assert rate_us_epa(175)["category"] == "Unhealthy"
    assert rate_india_naqi(350)["category"] == "Very Poor"
    assert rate_india_naqi(450)["category"] == "Severe"
    assert rate_eu_eaqi(15)["category"] == "Good"
    assert rate_eu_eaqi(110)["category"] == "Extremely Poor"


def test_risk_tier_escalates_for_child_with_asthma():
    healthy_adult = UserProfile(household=HouseholdFlags(children=False))
    child_asthma = UserProfile(household=HouseholdFlags(children=True, asthmaCopd=True))

    adult_tier, _, _ = compute_risk_tier(140, healthy_adult)
    child_tier, reasons, groups = compute_risk_tier(140, child_asthma)

    assert adult_tier == "elevated"
    assert child_tier == "high"
    assert "Asthma / COPD" in groups
    assert any("escalated" in r.lower() for r in reasons)


def test_risk_tier_handles_missing_live_aqi_honestly():
    profile = UserProfile(household=HouseholdFlags(children=True))
    tier, reasons, _ = compute_risk_tier(None, profile)
    assert tier == "moderate"
    assert any("unavailable" in r.lower() for r in reasons)


def test_cadr_calculation_and_clamping():
    cadr = compute_cadr(20)
    assert cadr["recommendedCadrM3h"] == round(20 * 2.7 * 4.8)
    assert "4.8 ACH" in cadr["formula"]
    assert compute_cadr(1)["roomAreaSqm"] == 6


def test_impact_calculator_transparent_formulas():
    profile = UserProfile(commuteMode="car_petrol", commuteDistanceKm=15, workFromHomeDays=0, cookingFuel="lpg_gas")
    alts = calculate_impact_alternatives(profile, current_us_aqi=180)
    metro = next(a for a in alts if a["id"] == "shift_metro")
    # (170 - 35) g/km * 30 km/day * 5 days / 1000 = 20.25 -> 20.2 or 20.3 kg
    assert 20.0 <= metro["weeklyCo2SavedKg"] <= 20.5
    assert metro["personalPm25ExposureChangePct"] > 30
    assert "CO2 saved" in metro["formula"]
    assert len(metro["assumptions"]) >= 2
    # High AQI (180) must NOT recommend unmasked cycling
    assert all(a["id"] != "shift_cycle" for a in alts)


def test_pydantic_input_validation_bounds():
    with pytest.raises(ValidationError):
        GeoLocation(name="Invalid", country="X", latitude=95.0, longitude=0.0)
    with pytest.raises(ValidationError):
        GeoLocation(name="Invalid", country="X", latitude=0.0, longitude=200.0)
    with pytest.raises(ValidationError):
        UserProfile(commuteDistanceKm=-5)
    with pytest.raises(ValidationError):
        UserProfile(workFromHomeDays=8)


def test_decision_engine_end_to_end_outputs():
    snapshot = {
        "location": {"name": "New Delhi", "country": "India", "latitude": 28.61, "longitude": 77.21, "timezone": "Asia/Kolkata"},
        "current": {
            "usAqi": 220,
            "euAqi": 120,
            "indiaNaqi": 340,
            "dominantPollutant": "PM2.5",
            "pollutants": [{"key": "pm2_5", "label": "PM2.5", "value": 150.0, "unit": "µg/m³", "who2021Guideline": 15.0, "whoRatio": 10.0}],
            "scales": {"us_epa": rate_us_epa(220), "india_naqi": rate_india_naqi(340), "eu_eaqi": rate_eu_eaqi(120)},
        },
        "weather": {"dispersionSummary": "Light wind trapping smog near ground level."},
        "hourly": [
            {"time": f"2026-11-28T{h:02d}:00", "hourLabel": f"{12 if h % 12 == 0 else h % 12} {'PM' if h >= 12 else 'AM'}", "usAqi": 240 if h < 11 else 165}
            for h in range(24)
        ],
        "provenance": {"sources": ["Open-Meteo Air Quality"], "fetchedAtIso": "2026-11-28T08:00:00Z", "isFallback": False},
    }
    decision = run_decision_engine(snapshot, UserProfile())
    assert decision["riskTier"] == "severe"
    assert decision["maskGuidance"]["required"] is True
    assert len(decision["windows"]) == 4
    assert len(decision["indoorChecklist"]) >= 5
    assert "New Delhi" in decision["shareableFamilyAlert"]
    assert "not medical advice" in decision["healthDisclaimer"].lower()
