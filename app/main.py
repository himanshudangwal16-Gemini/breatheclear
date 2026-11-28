"""Production FastAPI entrypoint serving both REST/SSE APIs and the static SPA on one URL."""

from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncGenerator

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import Settings, get_settings, log_event
from app.models.schemas import AssessmentRequest, ChatRequest, CompareRequest, GeoLocation, PlanRequest, UserProfile
from app.services.decision_engine import run_decision_engine
from app.services.llm import LlmAssistantService
from app.services.providers import PRESET_CITIES, AirQualityProviderService

_rate_buckets: dict[str, tuple[int, float]] = {}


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
            count, reset_at = _rate_buckets.get(client_key, (0, now + 60.0))
            if now > reset_at:
                count, reset_at = 0, now + 60.0
            count += 1
            _rate_buckets[client_key] = (count, reset_at)
            if count > cfg.rate_limit_per_min:
                return JSONResponse(status_code=429, content={"error": "Rate limit exceeded. Try again in a minute."})

        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self';"
        )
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
            "timestamp": datetime.now(timezone.utc).isoformat(),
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
            except Exception as exc:  # noqa: BLE001
                yield f"data: {json.dumps({'type': 'error', 'error': str(exc)})}\n\n"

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
