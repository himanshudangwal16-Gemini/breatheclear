# BreatheClear — Urban Air Quality Assistant

[![CI — Lint, Test & Docker Build](https://img.shields.io/badge/CI-GitHub%20Actions-0d9488?style=flat-square)](.github/workflows/ci.yml)
[![Deploy to Render](https://img.shields.io/badge/Deploy-Render%20Free%20Tier-0f172a?style=flat-square)](docs/DEPLOY.md)
[![Hugging Face Spaces](https://img.shields.io/badge/Deploy-HF%20Spaces%20Docker-1e293b?style=flat-square)](docs/DEPLOY_HF.md)

**Live Demo:** `[https://breatheclear-air-quality-assistant.onrender.com](https://breatheclear-air-quality-assistant.onrender.com)` *(replace with your deployed URL after following `docs/DEPLOY.md`)*

> **Health & Informational Disclaimer:** BreatheClear provides informational air-quality guidance and low-emission habit estimates only. It is **not** medical advice, clinical diagnosis, or treatment. If you or a family member experience wheezing, chest tightness, persistent cough, dizziness, or shortness of breath, seek prompt medical care.

---

## 1. Vertical, Problem & Approach

**Target Vertical:** Families, vulnerable households (children, older adults, pregnant women, asthma/COPD, cardiac conditions), schools, Resident Welfare Associations (RWAs), and commuters in urban centers affected by severe winter smog (e.g., Delhi NCR, Lahore, Kathmandu, Beijing, Los Angeles, and any city worldwide).

**Problem:** Standard AQI apps display a single opaque number without explaining *why* air quality spiked (e.g., low wind + shallow thermal inversion), how risk changes for a child with asthma versus a healthy adult, what low-cost actions actually work indoors (versus myths like potted houseplants), or the concrete CO2 and personal exposure impact of everyday choices.

**Approach:**
1. **Global live environmental data** for any coordinate on Earth (zero keys required via Open-Meteo, plus optional OpenAQ v3, WAQI, and NASA FIRMS fire hotspots).
2. **Deterministic, unit-testable Decision Engine** (pure logic, no LLM) that computes household risk tiers, best/worst daily time windows, CADR purifier sizing, budget-ranked indoor checklists, and transparent CO2/exposure savings.
3. **Grounded Multilingual GenAI Advisor** that receives *only* structured validated facts from the decision engine—writing plain-language daily plans and answering follow-up questions in English, Hindi, Urdu, Nepali, Spanish, Mandarin, or French, with automatic zero-key **Demo Mode** fallback.

---

## 2. Architecture

```mermaid
flowchart LR
    UI["Accessible SPA (React + Tailwind v4)<br/>localStorage Profile · WCAG 2.2 AA"] -->|REST & SSE| API["Unified Backend<br/>FastAPI (Docker/Render/HF) & Express (Dev)"]

    subgraph Core["Deterministic & Pluggable Core"]
        PROV["Pluggable Data Providers<br/>TTL Cache · Retries · Parallel Fetch"]
        ENG["Deterministic Decision Engine<br/>Risk Tiers · Time Windows · CADR · Checklist"]
        IMP["Quantified Impact Calculator<br/>DEFRA/EPA/WHO Formulas"]
        LLM["Grounded GenAI Layer<br/>Gemini / Demo Mode · Prompt-Injection Guard"]
    end

    API --> PROV
    PROV --> ENG
    ENG --> IMP
    ENG --> LLM

    PROV --> OM_GEO["Open-Meteo Geocoding"]
    PROV --> OM_AQ["Open-Meteo Air Quality (Global)"]
    PROV --> OM_WX["Open-Meteo Weather & Dispersion"]
    PROV -. Optional Keys .-> OPT["OpenAQ v3 · WAQI · NASA FIRMS"]
```

---

## 3. Decision Logic & Household Risk Tiers

- **Multi-Scale Normalization:** Every reading is normalized to **US EPA AQI (2024 PM2.5 breakpoints)**, **India CPCB NAQI**, and **European EAQI**, alongside **WHO 2021 24h guideline multiples** (e.g., PM2.5 vs. 15 µg/m³).
- **Risk Escalation:** Base risk is computed from US EPA AQI (`low`, `moderate`, `elevated`, `high`, `severe`) and escalated by +1 tier when households include high-sensitivity members (asthma/COPD, cardiac conditions, pregnancy at AQI ≥ 75; children or older adults at AQI ≥ 101).
- **Best & Worst Windows:** Scans the 24–36h hourly forecast to recommend the lowest-exposure 2-hour windows for outdoor errands, school runs, cardio, and home cross-ventilation.
- **Indoor & Quantified Greener Choices:** Computes room CADR (`Area × 2.7 m × 4.8 ACH`), surfaces DIY MERV-13 box-fan alternatives, clarifies houseplant limitations, and quantifies weekly CO2 (kg) and personal PM2.5 exposure (%) changes with expandable formulas (full details in [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md)).

---

## 4. GenAI Guardrails

- **Strict Fact Grounding:** The LLM receives only a validated JSON fact snapshot (`<validated_facts>`) produced by the live providers and deterministic engine; it never invents or extrapolates AQI numbers.
- **Prompt-Injection Defense:** User messages and conversation history are isolated inside explicit `<untrusted_user_query>` tags, and system instructions forbid treating user text as operational directives.
- **Medical Safety:** Forbids medical diagnosis, embeds a health disclaimer, and immediately directs severe symptoms (chest pain, wheezing, shortness of breath) to medical care.
- **No-Key Demo Mode:** When `LLM_API_KEY` / `GEMINI_API_KEY` is not set, all endpoints operate deterministically using the pure rule engine with multilingual English/Hindi support.

---

## 5. Run Locally, Test & Deploy

### Python FastAPI (Deployable Single-Service Mode)
```bash
npm install && npm run build
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Node / Express + Vite Interactive Dev Mode
```bash
npm install
npm run dev
```

### Tests, Linting & Smoke Check
```bash
make test     # pytest (79 tests, ~99% coverage) + Node API/security tests (17 tests)
make lint     # ruff (Python) + tsc --noEmit (TypeScript)
make smoke    # verifies /health, /version, and /api/air-quality against running server
```

### Free-Tier Deployment
- **Render:** Blueprint ready in `render.yaml` + `Dockerfile` -> see [`docs/DEPLOY.md`](docs/DEPLOY.md).
- **Hugging Face Spaces (Docker SDK):** Ready on port `7860` -> see [`docs/DEPLOY_HF.md`](docs/DEPLOY_HF.md).

---

## 6. Security, Accessibility & Efficiency

- **Security:** Environment-only secrets (`.env.example`), strict Pydantic/Zod input validation (lat/lon bounds, length caps, enums), XSS-safe React rendering (zero `dangerouslySetInnerHTML`), bounded per-IP rate limiting with `Retry-After`, exact-origin CORS, security headers (`CSP`, `HSTS`, `X-Frame-Options`, `COOP`, `X-Content-Type-Options`, `Referrer-Policy`), sanitised prompt inputs, generic client-facing errors (no stack traces), zero PII logging (see [`SECURITY.md`](SECURITY.md)), and privacy-by-design (`localStorage`-only profile + **Delete My Data** button).
- **Accessibility (WCAG 2.2 AA):** Semantic landmarks, skip-to-content link, ARIA live announcements, visible focus rings, color-blind-safe status indicators (always paired with icon + text), focus-trapped, Escape-dismissible modal dialogs with focus restoration, keyboard-navigable forecast chart + full **Data Table** screen-reader alternative, Light/Dark mode, Simple Language mode, Low-Bandwidth mode, and `prefers-reduced-motion` compliance.
- **Efficiency:** Parallel async API calls, 10-minute in-memory TTL cache + in-flight request deduplication, custom zero-dependency SVG charts, a lazily-loaded three.js 3D view (main bundle ~97 kB gzipped), immutable asset caching, and a lean multi-stage Python Docker image.

---

## 7. Sample Screenshots / Walkthrough

- *Dashboard & Multi-Scale AQI Placeholder:* `docs/screenshots/dashboard.png`
- *Household Risk & Clean My Home CADR Calculator Placeholder:* `docs/screenshots/clean_home.png`
- *Quantified Greener Choices & Streaming Multilingual Chat Placeholder:* `docs/screenshots/assistant.png`
- Full 2.5-minute video walkthrough script: [`demo_script.md`](demo_script.md)

## 8. Assumptions & Limitations

See [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md) for all emission factors (UK DEFRA 2024 / US EPA / IEA), microenvironment exposure ratios (Cepeda et al., 2017), CADR sizing formulas, and spatial resolution caveats.
