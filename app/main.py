"""Production FastAPI entrypoint serving both REST/SSE APIs and the static SPA on one URL."""

from __future__ import annotations

import asyncio
import json
import time
from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import Settings, get_settings, log_event
from app.models.schemas import (
    AssessmentRequest,
    ChatRequest,
    CompareRequest,
    GeoLocation,
    PlanRequest,
    UserProfile,
)
from app.services.decision_engine import run_decision_engine
from app.services.llm import LlmAssistantService
from app.services.providers import PRESET_CITIES, AirQualityProviderService

_rate_buckets: dict[str, tuple[int, float]] = {}
_RATE_WINDOW_SECONDS = 60.0
_MAX_RATE_BUCKETS = 10_000
_last_sweep = 0.0

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';"
)
# Swagger UI loads its assets from a CDN, so interactive docs get no CSP (they hold no user data).
_CSP_EXEMPT_PATHS = ("/api/docs", "/api/openapi.json")


def _sweep_rate_buckets(now: float) -> None:
    """Drop expired buckets so the in-memory limiter can never grow without bound."""
    global _last_sweep
    if now - _last_sweep < _RATE_WINDOW_SECONDS and len(_rate_buckets) < _MAX_RATE_BUCKETS:
        return
    _last_sweep = now
    for key in [k for k, (_, reset_at) in _rate_buckets.items() if now > reset_at]:
        del _rate_buckets[key]
    if len(_rate_buckets) >= _MAX_RATE_BUCKETS:
        _rate_buckets.clear()


def create_app(
    provider_service: AirQualityProviderService | None = None,
    llm_service: LlmAssistantService | None = None,
    settings: Settings | None = None,
) -> FastAPI:
    cfg = settings or get_settings()
    providers = provider_service or AirQualityProviderService(cfg)
    llm = llm_service or LlmAssistantService(cfg)

    app = FastAPI(title=cfg.app_name, version=cfg.version, docs_url="/api/docs")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.middleware("http")
    async def security_and_rate_limit(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            client_key = request.client.host if request.client else "local"
            now = time.monotonic()
            _sweep_rate_buckets(now)
            count, reset_at = _rate_buckets.get(client_key, (0, now + _RATE_WINDOW_SECONDS))
            if now > reset_at:
                count, reset_at = 0, now + _RATE_WINDOW_SECONDS
            count += 1
            _rate_buckets[client_key] = (count, reset_at)
            if count > cfg.rate_limit_per_min:
                retry_after = str(max(1, int(reset_at - now) + 1))
                return JSONResponse(
                    status_code=429,
                    content={"error": "Rate limit exceeded. Try again in a minute."},
                    headers={"Retry-After": retry_after},
                )

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        if request.url.path.startswith("/api/") and not request.url.path.startswith(_CSP_EXEMPT_PATHS):
            response.headers["Cache-Control"] = "no-store"
        if not request.url.path.startswith(_CSP_EXEMPT_PATHS):
            response.headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
        return response

    def get_providers() -> AirQualityProviderService:
        return providers

    def get_llm() -> LlmAssistantService:
        return llm

    @app.get("/health")
    async def health():
        return {
            "status": "ok",
            "service": "breatheclear-air-quality-assistant",
            "llmMode": "gemini" if cfg.llm_api_key and cfg.llm_provider != "demo" else "demo",
            "timestamp": datetime.now(UTC).isoformat(),
        }

    @app.get("/version")
    async def version():
        return {"name": cfg.app_name, "version": cfg.version, "runtime": "python-fastapi"}

    @app.get("/api/geocode")
    async def geocode(q: str = Query(default="", max_length=100), svc: AirQualityProviderService = Depends(get_providers)):
        results = await svc.geocode(q)
        return {"results": results}

    @app.get("/api/air-quality")
    async def get_air_quality(
        city: str | None = Query(default=None, max_length=100),
        lat: float | None = Query(default=None, ge=-90.0, le=90.0),
        lon: float | None = Query(default=None, ge=-180.0, le=180.0),
        svc: AirQualityProviderService = Depends(get_providers),
    ):
        if lat is not None and lon is not None:
            loc = GeoLocation(name=f"{lat:.2f}, {lon:.2f}", country="", latitude=lat, longitude=lon)
        elif city:
            matches = await svc.geocode(city)
            loc = GeoLocation(**(matches[0] if matches else PRESET_CITIES[0]))
        else:
            loc = GeoLocation(**PRESET_CITIES[0])
        snapshot = await svc.fetch_snapshot(loc)
        decision = run_decision_engine(snapshot, UserProfile())
        log_event("air_quality_get", fallback=snapshot["provenance"]["isFallback"])
        return {"snapshot": snapshot, "decision": decision}

    @app.post("/api/assessment")
    async def assessment(body: AssessmentRequest, svc: AirQualityProviderService = Depends(get_providers)):
        snapshot = await svc.fetch_snapshot(body.location)
        decision = run_decision_engine(snapshot, body.profile)
        return {"snapshot": snapshot, "decision": decision}

    @app.post("/api/compare")
    async def compare(body: CompareRequest, svc: AirQualityProviderService = Depends(get_providers)):
        snapshots = await asyncio.gather(*(svc.fetch_snapshot(loc) for loc in body.locations))
        return {"snapshots": list(snapshots)}

    @app.post("/api/plan")
    async def daily_plan(
        body: PlanRequest,
        svc: AirQualityProviderService = Depends(get_providers),
        assistant: LlmAssistantService = Depends(get_llm),
    ):
        snapshot = await svc.fetch_snapshot(body.location)
        decision = run_decision_engine(snapshot, body.profile)
        lang = body.language or body.profile.language
        return await assistant.generate_daily_plan(snapshot, decision, body.profile, lang)

    @app.post("/api/chat")
    async def chat(
        body: ChatRequest,
        svc: AirQualityProviderService = Depends(get_providers),
        assistant: LlmAssistantService = Depends(get_llm),
    ):
        snapshot = await svc.fetch_snapshot(body.location)
        decision = run_decision_engine(snapshot, body.profile)
        lang = body.language or body.profile.language

        async def event_stream() -> AsyncGenerator[str, None]:
            try:
                text, mode = await assistant.answer_question(body.question, snapshot, decision, lang)
                words = text.split(" ")
                for i in range(0, len(words), 6):
                    chunk = " ".join(words[i : i + 6]) + (" " if i + 6 < len(words) else "")
                    yield f"data: {json.dumps({'type': 'chunk', 'text': chunk})}\n\n"
                yield f"data: {json.dumps({'type': 'done', 'mode': mode, 'model': 'gemini-2.5-flash' if mode == 'gemini' else 'deterministic-engine'})}\n\n"
            except Exception:  # noqa: BLE001 - never leak internal error details to clients
                log_event("chat_stream_error")
                message = "The assistant is temporarily unavailable. Please try again."
                yield f"data: {json.dumps({'type': 'error', 'error': message})}\n\n"

        return StreamingResponse(event_stream(), media_type="text/event-stream")

    # Serve compiled static SPA (dist/) from the same FastAPI service & URL
    dist_dir = Path(__file__).resolve().parent.parent / "dist"
    if dist_dir.exists():
        assets_dir = dist_dir / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        @app.get("/{full_path:path}")
        async def serve_spa(full_path: str):
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="API endpoint not found")
            index_file = dist_dir / "index.html"
            if index_file.exists():
                return FileResponse(index_file)
            return JSONResponse({"message": "Frontend not built yet. Run npm run build."})

    return app


app = create_app()
