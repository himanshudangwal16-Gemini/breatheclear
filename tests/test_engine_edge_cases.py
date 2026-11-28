"""Edge-case coverage for the decision engine, impact calculator, TTL cache, providers and Gemini client."""

from __future__ import annotations

import time

import httpx
import pytest

from app.core.config import Settings, log_event
from app.main import create_app
from app.models.schemas import GeoLocation, HouseholdFlags, UserProfile
from app.services import llm as llm_module
from app.services.decision_engine import compute_risk_tier, run_decision_engine
from app.services.impact import calculate_impact_alternatives
from app.services.llm import GeminiRestClient, LlmAssistantService
from app.services.providers import PRESET_CITIES, AirQualityProviderService, TtlCache
from tests.test_api_and_providers import _mock_open_meteo_transport

LOC = GeoLocation(name="Kathmandu", country="Nepal", latitude=27.7172, longitude=85.324)


@pytest.mark.parametrize(
    ("aqi", "expected"),
    [(30, "low"), (80, "moderate"), (130, "elevated"), (180, "high"), (250, "severe"), (420, "severe")],
)
def test_risk_tier_bands_for_healthy_adults(aqi, expected):
    profile = UserProfile(household=HouseholdFlags(children=False))
    tier, reasons, vulnerable = compute_risk_tier(aqi, profile)
    assert tier == expected
    assert reasons and vulnerable == []


def test_risk_tier_lists_every_vulnerable_group_and_contextual_reasons():
    profile = UserProfile(
        household=HouseholdFlags(
            children=True, elderly=True, pregnant=True, asthmaCopd=True, cardiac=True, pets=True
        ),
        homeType="apartment_leaky",
        hasAirPurifier=False,
        cookingFuel="biomass_kerosene",
    )
    tier, reasons, vulnerable = compute_risk_tier(170, profile)
    assert tier in {"high", "severe"}
    assert len(vulnerable) == 6
    joined = " ".join(reasons)
    assert "Leaky windows" in joined and "biomass" in joined.lower()


def test_unavailable_aqi_is_cautious_but_never_invents_numbers():
    sensitive = UserProfile(household=HouseholdFlags(elderly=True))
    tier, reasons, _ = compute_risk_tier(None, sensitive)
    assert tier == "moderate" and "unavailable" in reasons[0].lower()


@pytest.mark.anyio
async def test_decision_engine_with_sparse_hourly_forecast_uses_safe_defaults():
    svc = AirQualityProviderService(
        Settings(), client=httpx.AsyncClient(transport=_mock_open_meteo_transport(fail=True))
    )
    snapshot = await svc.fetch_snapshot(LOC)
    decision = run_decision_engine(snapshot, UserProfile())
    assert decision["windows"][0]["bestAvgAqi"] is None
    assert decision["windows"][0]["status"] == "caution"


@pytest.mark.parametrize("mode", ["car_petrol", "car_diesel", "motorbike", "bus", "ev_car", "cycle", "walk", "wfh"])
@pytest.mark.parametrize("aqi", [None, 60, 220])
def test_impact_alternatives_are_well_formed_for_every_commute_mode(mode, aqi):
    profile = UserProfile(commuteMode=mode, commuteDistanceKm=6.0, workFromHomeDays=0)
    for alt in calculate_impact_alternatives(profile, aqi):
        assert alt["formula"] and alt["weeklyCo2SavedKg"] >= 0


def test_impact_includes_cooking_transition_and_low_aqi_cycle_shift():
    profile = UserProfile(commuteMode="car_petrol", commuteDistanceKm=5.0, cookingFuel="biomass_kerosene")
    ids = {a["id"] for a in calculate_impact_alternatives(profile, 40)}
    assert "shift_cooking_biomass_to_induction" in ids
    assert "shift_cycle" in ids


def test_ttl_cache_expiry_and_stale_reads(monkeypatch):
    cache = TtlCache()
    assert cache.get("missing") is None and cache.get_stale("missing") is None
    cache.set("k", {"v": 1}, ttl_seconds=60)
    assert cache.get("k")[0] == {"v": 1}
    real = time.monotonic
    monkeypatch.setattr(time, "monotonic", lambda: real() + 120)
    assert cache.get("k") is None
    assert cache.get_stale("k")[0] == {"v": 1}


@pytest.mark.anyio
async def test_geocode_blank_cached_and_failure_paths():
    ok = AirQualityProviderService(Settings(), client=httpx.AsyncClient(transport=_mock_open_meteo_transport()))
    assert await ok.geocode("   ") == PRESET_CITIES
    first = await ok.geocode("Kathmandu")
    assert first == await ok.geocode("kathmandu")  # served from cache

    down = AirQualityProviderService(
        Settings(), client=httpx.AsyncClient(transport=_mock_open_meteo_transport(fail=True))
    )
    fallback = await down.geocode("lahore")
    assert [c["name"] for c in fallback] == ["Lahore"]


@pytest.mark.anyio
async def test_stale_cache_is_served_when_live_providers_fail():
    svc = AirQualityProviderService(Settings(), client=httpx.AsyncClient(transport=_mock_open_meteo_transport()))
    live = await svc.fetch_snapshot(LOC)
    assert live["provenance"]["isFallback"] is False

    svc._aq_cache._store = {  # expire the entry but keep it available as stale data
        k: (v, stored, 0.0) for k, (v, stored, _) in svc._aq_cache._store.items()
    }
    svc._injected_client = httpx.AsyncClient(transport=_mock_open_meteo_transport(fail=True))
    stale = await svc.fetch_snapshot(LOC)
    assert stale["provenance"]["isFallback"] is True and stale["provenance"]["isCached"] is True
    assert stale["current"]["usAqi"] == live["current"]["usAqi"]


@pytest.mark.parametrize(
    ("args", "risk"),
    [
        ((None, None, None, None, None), "unknown"),
        ((20.0, 50.0, 12.0, 800.0, 2.0), "low"),  # rain washout
        ((10.0, 80.0, 3.0, 200.0, 0.0), "high"),  # trapped
        ((20.0, 50.0, 10.0, 1500.0, 0.0), "moderate"),
        ((25.0, 40.0, 25.0, 1800.0, 0.0), "low"),  # well mixed
    ],
)
def test_dispersion_evaluation_branches(args, risk):
    level, summary = AirQualityProviderService._evaluate_dispersion(*args)
    assert level == risk and summary


def test_format_hour_handles_midnight_noon_and_plain_strings():
    fmt = AirQualityProviderService._format_hour
    assert fmt("2026-11-28T00:00") == "12 AM"
    assert fmt("2026-11-28T12:00") == "12 PM"
    assert fmt("2026-11-28T17:00") == "5 PM"
    assert fmt("not-iso") == "not-iso"


@pytest.mark.anyio
async def test_gemini_rest_client_sends_key_in_header_and_parses_response(monkeypatch):
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["key"] = request.headers.get("x-goog-api-key", "")
        seen["url"] = str(request.url)
        body = {"candidates": [{"content": {"parts": [{"text": "  hello  "}]}}]}
        return httpx.Response(200, json=body)

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        llm_module.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw)
    )
    text = await GeminiRestClient(api_key="test-key").generate("sys", "user")
    assert text == "hello"
    assert seen["key"] == "test-key" and "key=" not in seen["url"]  # never leak the key in the URL


def test_llm_service_selects_gemini_client_only_with_key():
    assert LlmAssistantService(Settings(llm_provider="demo", llm_api_key="k"))._get_client() is None
    assert LlmAssistantService(Settings(llm_provider="gemini", llm_api_key=""))._get_client() is None
    assert isinstance(LlmAssistantService(Settings(llm_provider="gemini", llm_api_key="k"))._get_client(), GeminiRestClient)


def test_log_event_is_structured_json(caplog):
    with caplog.at_level("INFO", logger="breatheclear"):
        log_event("unit_test_event", flag=True)
    assert "unit_test_event" in caplog.text


def test_create_app_uses_default_services():
    assert create_app(settings=Settings(llm_provider="demo", llm_api_key="")).title
