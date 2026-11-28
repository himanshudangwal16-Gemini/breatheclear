# Deploying BreatheClear to Hugging Face Spaces (Docker SDK)

Hugging Face Spaces supports free-tier Docker containers listening on port `7860` via the `PORT` environment variable.

## 1. Space README Front-Matter

When creating a Hugging Face Space (`SDK: Docker`), prepend the following YAML header to the Space's `README.md`:

```yaml
---
title: BreatheClear Urban Air Quality Assistant
emoji: 🌬️
colorFrom: teal
colorTo: slate
sdk: docker
app_port: 7860
pinned: false
license: apache-2.0
---
```

## 2. Environment Variables (Settings -> Variables and Secrets)

| Variable | Required? | Default / Example |
| --- | --- | --- |
| `PORT` | Yes (HF default) | `7860` |
| `LLM_PROVIDER` | No | `demo` (or `gemini`) |
| `LLM_API_KEY` | No (Secret) | Leave unset for Demo Mode |
| `ALLOWED_ORIGINS` | Recommended | `https://<user>-<space>.hf.space` |
| `OPENAQ_API_KEY` | No (Secret) | Optional OpenAQ v3 station data |
| `WAQI_TOKEN` | No (Secret) | Optional WAQI ground monitor |
| `FIRMS_KEY` | No (Secret) | Optional NASA FIRMS fire hotspots |

## 3. Verify Deployment

```bash
python3 scripts/smoke_test.py --url https://<user>-<space>.hf.space --city Lahore
```
