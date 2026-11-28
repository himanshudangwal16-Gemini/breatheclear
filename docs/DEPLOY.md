# Deploy BreatheClear (Free-Tier, Zero GCP Dependency)

BreatheClear runs as **one service and one URL**: the FastAPI backend serves both the REST/SSE API and the compiled static frontend (`dist/`). It starts and works completely in **Demo Mode** with **zero API keys**.

## Option A: Deploy to Render (Free Tier, ~5 minutes)

1. Push this repository to GitHub on the `main` branch.
2. Sign in to [Render](https://render.com) and click **New + -> Blueprint**.
3. Connect your GitHub repository; Render automatically reads `render.yaml` and `Dockerfile`.
4. Review the service settings (`runtime: docker`, `plan: free`, `healthCheckPath: /health`).
5. Click **Apply** to start the initial Docker build.
6. *(Optional)* In Render Dashboard -> **Environment**, add any optional keys:
   - `LLM_PROVIDER=gemini` and `LLM_API_KEY=<your key>` (enables live GenAI synthesis; leave blank for Demo Mode).
   - `OPENAQ_API_KEY`, `WAQI_TOKEN`, `FIRMS_KEY` (optional ground-station and NASA FIRMS wildfire layers).
   - `ALLOWED_ORIGINS=https://<your-render-subdomain>.onrender.com`.
7. Wait for the build to complete and verify health:
   ```bash
   curl https://<your-app>.onrender.com/health
   ```
8. Run the end-to-end smoke test against your deployed URL:
   ```bash
   python3 scripts/smoke_test.py --url https://<your-app>.onrender.com --city Delhi
   ```

## Option B: Deploy to Hugging Face Spaces (Docker SDK)

See [`docs/DEPLOY_HF.md`](./DEPLOY_HF.md) for the exact Hugging Face Spaces YAML front-matter and port `7860` configuration.

## Local Docker Verification

```bash
docker build -t breatheclear:local .
docker run -p 8000:8000 -e PORT=8000 breatheclear:local
python3 scripts/smoke_test.py --url http://127.0.0.1:8000
```

## Troubleshooting Free-Tier Cold Starts & Rate Limits

- **Cold Starts (30–50s on free tiers):** Render free instances spin down after 15 minutes of inactivity. The frontend displays a skeleton loading state and retry button while the container wakes up.
- **429 Rate Limit Errors:** Default per-IP limit is `60/minute` via `RATE_LIMIT`. Raise it via environment variable if testing from a shared office NAT IP.
- **Open-Meteo Unreachable:** If an upstream API times out, BreatheClear serves its 10-minute TTL cache or an explicit offline precautionary banner without inventing AQI numbers.
