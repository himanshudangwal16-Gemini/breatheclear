#!/usr/bin/env python3
"""Deployment smoke test: verifies /health, /version, and /api/air-quality for a sample city."""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request


def fetch_json(url: str, timeout: float = 20.0) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "BreatheClear-SmokeTest/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Expected HTTP 200 from {url}, got {resp.status}")
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Smoke-test a deployed BreatheClear URL.")
    parser.add_argument("--url", default="http://127.0.0.1:8000", help="Base URL of the deployed service")
    parser.add_argument("--city", default="Delhi", help="Sample city to query")
    args = parser.parse_args()
    base = args.url.rstrip("/")

    checks = [
        ("Health check (/health)", f"{base}/health", lambda d: d.get("status") == "ok"),
        ("Version check (/version)", f"{base}/version", lambda d: bool(d.get("version"))),
        (
            f"Air quality endpoint (/api/air-quality?city={args.city})",
            f"{base}/api/air-quality?city={args.city}",
            lambda d: "snapshot" in d and "decision" in d and "provenance" in d["snapshot"],
        ),
    ]

    passed = True
    for label, endpoint, validator in checks:
        try:
            payload = fetch_json(endpoint)
            if validator(payload):
                print(f"[PASS] {label}")
            else:
                print(f"[FAIL] {label} — unexpected payload keys: {list(payload.keys())}")
                passed = False
        except (urllib.error.URLError, TimeoutError, RuntimeError, json.JSONDecodeError) as exc:
            print(f"[FAIL] {label} — {exc}")
            passed = False

    if passed:
        print("All smoke tests PASSED.")
        return 0
    print("One or more smoke tests FAILED.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
