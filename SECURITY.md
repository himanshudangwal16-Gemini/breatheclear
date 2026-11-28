# Security Policy

## Reporting a vulnerability
Please open a private security advisory on GitHub (Security -> Advisories -> Report a vulnerability) instead of a public issue.
We aim to acknowledge reports within 72 hours.

## Security design summary
- **No secrets in code:** all keys are read from environment variables (see `.env.example`); `.env*` is git-ignored.
- **Strict input validation:** Pydantic v2 (FastAPI) and Zod (Express) enforce enums, numeric bounds and length caps; request bodies are capped at 64 kB.
- **Prompt-injection defence:** user text is stripped of control characters and delimiter tags, then isolated in `<untrusted_user_query>`; the model only sees validated facts.
- **No information leakage:** provider and internal errors are logged without PII and returned to clients as generic messages; the LLM layer degrades to deterministic Demo Mode.
- **Abuse protection:** per-IP fixed-window rate limiting with `Retry-After`, bounded in-memory buckets and bounded LLM response cache.
- **Browser hardening:** CSP (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, `no-store` on API responses.
- **Strict CORS:** exact-origin allow-list (hostname-parsed, no substring matching).
- **Privacy:** no accounts, no server-side profile storage, no PII in logs; the profile lives only in the browser and can be erased with **Delete My Data**.
