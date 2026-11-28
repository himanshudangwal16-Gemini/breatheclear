import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { DEFAULT_PROFILE, type GeoLocation, type UserProfile } from './src/types/airQuality.ts';
import { runDecisionEngine } from './server/services/decisionEngine.ts';
import { generateDailyPlanAi, streamGeminiChatbotReply } from './server/services/llmService.ts';
import {
  PRESET_CITIES,
  fetchAirQualitySnapshot,
  geocodeLocation,
} from './server/services/providers.ts';

const __filename = import.meta.url ? fileURLToPath(import.meta.url) : '';
const __dirname = __filename ? path.dirname(__filename) : process.cwd();
const APP_VERSION = '1.0.0';
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Structured JSON logger without PII (never logs IP addresses, coordinates beyond rounded buckets, or user queries)
function logInfo(event: string, meta: Record<string, string | number | boolean> = {}): void {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'info',
      event,
      ...meta,
    }),
  );
}

// Zod validation schemas
const ProfileSchema = z
  .object({
    household: z.object({
      children: z.boolean(),
      elderly: z.boolean(),
      pregnant: z.boolean(),
      asthmaCopd: z.boolean(),
      cardiac: z.boolean(),
      pets: z.boolean(),
    }),
    commuteMode: z.enum([
      'car_petrol',
      'car_diesel',
      'motorbike',
      'bus',
      'metro_rail',
      'carpool',
      'ev_car',
      'cycle',
      'walk',
      'wfh',
    ]),
    commuteDistanceKm: z.number().min(0).max(200),
    workFromHomeDays: z.number().int().min(0).max(5),
    homeType: z.enum(['apartment_sealed', 'apartment_leaky', 'independent_house']),
    roomAreaSqm: z.number().min(6).max(250),
    hasAirPurifier: z.boolean(),
    hasAc: z.boolean(),
    maskType: z.enum(['none', 'cloth', 'surgical', 'n95_ffp2']),
    cookingFuel: z.enum(['induction', 'lpg_gas', 'piped_gas', 'biomass_kerosene']),
    budget: z.enum(['free', 'low', 'medium']),
    language: z.string().trim().min(1).max(40),
  })
  .default(DEFAULT_PROFILE);

const LocationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  admin1: z.string().trim().max(120).optional(),
  country: z.string().trim().min(1).max(120).default(''),
  countryCode: z.string().trim().max(8).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().trim().max(64).default('auto'),
});

const AssessmentRequestSchema = z.object({
  location: LocationSchema,
  profile: ProfileSchema.optional(),
});

const PlanRequestSchema = z.object({
  location: LocationSchema,
  profile: ProfileSchema.optional(),
  language: z.string().trim().min(1).max(40).optional(),
});

const GeminiChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        content: z.string().max(2500),
      }),
    )
    .max(30)
    .default([]),
  location: LocationSchema,
  profile: ProfileSchema.optional(),
  language: z.string().trim().min(1).max(40).optional(),
  model: z.enum(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']).default('gemini-4-hydrogen'),
  rolePreset: z.enum(['air_coach', 'home_specialist', 'commute_planner']).default('air_coach'),
});

const CompareRequestSchema = z.object({
  locations: z.array(LocationSchema).min(1).max(3),
});

// Fixed-window in-memory rate limiter per IP (privacy-safe: ephemeral in memory, never logged).
// Expired buckets are swept periodically and the map is size-capped so it cannot grow without bound.
const RATE_WINDOW_MS = 60_000;
const MAX_RATE_BUCKETS = 10_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_REQUESTS_PER_MIN = Number((process.env.RATE_LIMIT || '90').split('/')[0]) || 90;
let lastSweep = 0;

function sweepRateBuckets(now: number): void {
  if (now - lastSweep < RATE_WINDOW_MS && rateBuckets.size < MAX_RATE_BUCKETS) return;
  lastSweep = now;
  for (const [key, bucket] of rateBuckets) {
    if (now > bucket.resetAt) rateBuckets.delete(key);
  }
  if (rateBuckets.size >= MAX_RATE_BUCKETS) rateBuckets.clear();
}

export function rateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  sweepRateBuckets(now);
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    next();
    return;
  }
  bucket.count += 1;
  if (bucket.count > MAX_REQUESTS_PER_MIN) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute and try again.' });
    return;
  }
  next();
}

/** Exact-hostname origin check (substring matching would let "evil-localhost.com" through). */
export function isAllowedOrigin(origin: string, allowedOrigins: readonly string[]): boolean {
  if (allowedOrigins.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.run.app');
  } catch {
    return false;
  }
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // HTTPS-aware security headers (iframe-friendly for AI Studio preview; no X-Frame-Options: DENY)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';",
      );
    }
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');

    // Strict CORS restricted to allowed origins or same-origin
    const origin = req.headers.origin;
    const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) allowedOrigins.push(appUrl);

    if (origin && isAllowedOrigin(origin, allowedOrigins)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Health & Version endpoints
  app.get('/health', (_req, res) => {
    const hasGemini = Boolean(
      (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY') ||
        process.env.LLM_API_KEY,
    );
    res.json({
      status: 'ok',
      service: 'breatheclear-air-quality-assistant',
      llmMode: hasGemini ? 'gemini' : 'demo',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/version', (_req, res) => {
    res.json({
      name: 'BreatheClear — Urban Air Quality Assistant',
      version: APP_VERSION,
      runtime: 'node-express',
    });
  });

  app.use('/api', rateLimiter);

  // Geocoding endpoint
  app.get('/api/geocode', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
    try {
      const results = await geocodeLocation(q);
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'Geocoding service temporarily unavailable.', results: PRESET_CITIES });
    }
  });

  // Simple GET air-quality endpoint for smoke tests & quick queries
  app.get('/api/air-quality', async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const cityQuery = typeof req.query.city === 'string' ? req.query.city.trim().slice(0, 100) : '';

    try {
      let location: GeoLocation;
      if (!Number.isNaN(lat) && !Number.isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && req.query.lat !== undefined) {
        location = {
          name: typeof req.query.name === 'string' && req.query.name.trim() ? req.query.name.trim().slice(0, 80) : `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
          country: typeof req.query.country === 'string' ? req.query.country.trim().slice(0, 80) : '',
          latitude: lat,
          longitude: lon,
          timezone: 'auto',
        };
      } else if (cityQuery) {
        const matches = await geocodeLocation(cityQuery);
        location = matches[0] ?? PRESET_CITIES[0];
      } else {
        location = PRESET_CITIES[0];
      }

      const snapshot = await fetchAirQualitySnapshot(location);
      const decision = runDecisionEngine(snapshot, DEFAULT_PROFILE);
      logInfo('air_quality_get', { cached: snapshot.provenance.isCached, fallback: snapshot.provenance.isFallback });
      res.json({ snapshot, decision });
    } catch {
      res.status(500).json({ error: 'Failed to retrieve air quality snapshot.' });
    }
  });

  // Full personalized assessment endpoint (profile stays ephemeral in request, never stored)
  app.post('/api/assessment', async (req, res) => {
    const parsed = AssessmentRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid location or profile parameters.', details: parsed.error.issues.slice(0, 3) });
      return;
    }
    try {
      const profile: UserProfile = parsed.data.profile ?? DEFAULT_PROFILE;
      const snapshot = await fetchAirQualitySnapshot(parsed.data.location);
      const decision = runDecisionEngine(snapshot, profile);
      logInfo('assessment_ok', { risk: decision.riskTier, cached: snapshot.provenance.isCached });
      res.json({ snapshot, decision });
    } catch {
      res.status(500).json({ error: 'Unable to compute air-quality assessment right now.' });
    }
  });

  // Compare up to 3 global locations in parallel
  app.post('/api/compare', async (req, res) => {
    const parsed = CompareRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide 1 to 3 valid locations to compare.' });
      return;
    }
    try {
      const snapshots = await Promise.all(parsed.data.locations.map((loc) => fetchAirQualitySnapshot(loc)));
      res.json({ snapshots });
    } catch {
      res.status(500).json({ error: 'Unable to compare locations right now.' });
    }
  });

  // GenAI tailored plain-language daily plan (grounded strictly in decision engine + live snapshot)
  app.post('/api/plan', async (req, res) => {
    const parsed = PlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid daily plan request.' });
      return;
    }
    try {
      const profile: UserProfile = parsed.data.profile ?? DEFAULT_PROFILE;
      const snapshot = await fetchAirQualitySnapshot(parsed.data.location);
      const decision = runDecisionEngine(snapshot, profile);
      const plan = await generateDailyPlanAi(
        snapshot,
        decision,
        profile,
        parsed.data.language ?? profile.language,
      );
      logInfo('plan_generated', { mode: plan.mode, cached: plan.cached });
      res.json(plan);
    } catch {
      res.status(502).json({ error: 'The AI plan service is temporarily unavailable. Please try again.' });
    }
  });

  // Multi-turn Gemini Chatbot SSE streaming endpoint
  app.post('/api/gemini/chat', async (req, res) => {
    const parsed = GeminiChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat message or location payload.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const profile: UserProfile = parsed.data.profile ?? DEFAULT_PROFILE;
      const snapshot = await fetchAirQualitySnapshot(parsed.data.location);
      const decision = runDecisionEngine(snapshot, profile);

      const meta = await streamGeminiChatbotReply({
        message: parsed.data.message,
        history: parsed.data.history,
        snapshot,
        decision,
        profile,
        language: parsed.data.language ?? profile.language,
        model: parsed.data.model,
        rolePreset: parsed.data.rolePreset,
        onChunk: (chunkText) => {
          res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
        },
      });

      res.write(`data: ${JSON.stringify({ type: 'done', model: meta.model })}\n\n`);
      res.end();
      logInfo('gemini_chat_completed', { model: meta.model, rolePreset: parsed.data.rolePreset });
    } catch {
      res.write(
        `data: ${JSON.stringify({ type: 'error', error: 'The assistant is temporarily unavailable. Please try again.' })}\n\n`,
      );
      res.end();
    }
  });

  // Unknown API routes get a JSON 404 instead of falling through to the SPA shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralised error handler: malformed or oversized JSON bodies never leak stack traces or internals.
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large.' });
      return;
    }
    if (err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    logInfo('unhandled_error', { status: err.status ?? 500 });
    res.status(err.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({ error: 'Internal server error.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logInfo('server_started', { port: PORT, prod: IS_PROD });
  });
}

if (!process.env.VERCEL) {
  startServer();
}
