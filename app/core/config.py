"""Application configuration and structured PII-free logging."""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from datetime import datetime, timezone


@dataclass(frozen=True)
class Settings:
    """Environment-only application configuration (zero secrets in code)."""

    app_name: str = "BreatheClear — Urban Air Quality Assistant"
    version: str = "1.0.0"
    port: int = int(os.getenv("PORT", "8000"))
    llm_provider: str = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    llm_api_key: str = (os.getenv("LLM_API_KEY") or os.getenv("GEMINI_API_KEY") or "").strip()
    openaq_api_key: str = os.getenv("OPENAQ_API_KEY", "").strip()
    waqi_token: str = os.getenv("WAQI_TOKEN", "").strip()
    firms_key: str = os.getenv("FIRMS_KEY", "").strip()
    allowed_origins: tuple[str, ...] = tuple(
        o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:8000,http://localhost:3000").split(",") if o.strip()
    )
    rate_limit_per_min: int = int(os.getenv("RATE_LIMIT", "60/minute").split("/")[0] or "60")
    aqi_cache_ttl_seconds: int = 600
    http_timeout_seconds: float = 8.5


def get_settings() -> Settings:
    """Return current environment-backed settings."""
    return Settings()


def log_event(event: str, **fields: object) -> None:
    """Emit structured JSON log entries without PII."""
    payload = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "level": "info",
        "event": event,
        **fields,
    }
    logging.getLogger("breatheclear").info(json.dumps(payload))
