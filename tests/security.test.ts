import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';

process.env.VERCEL = '1';
process.env.RATE_LIMIT = '12/minute';
process.env.ALLOWED_ORIGINS = 'https://breatheclear.example';

const { createApp, isAllowedOrigin } = await import('../server.ts');

describe('isAllowedOrigin', () => {
  const allowed = ['https://breatheclear.example'];

  it('accepts configured origins, localhost and Cloud Run preview hosts', () => {
    assert.equal(isAllowedOrigin('https://breatheclear.example', allowed), true);
    assert.equal(isAllowedOrigin('http://localhost:3000', allowed), true);
    assert.equal(isAllowedOrigin('http://127.0.0.1:5173', allowed), true);
    assert.equal(isAllowedOrigin('https://preview-abc.europe-west1.run.app', allowed), true);
  });

  it('rejects look-alike hosts and malformed origins (no substring matching)', () => {
    assert.equal(isAllowedOrigin('https://evil-localhost.com', allowed), false);
    assert.equal(isAllowedOrigin('https://localhost.evil.com', allowed), false);
    assert.equal(isAllowedOrigin('https://notrun.app.evil.com', allowed), false);
    assert.equal(isAllowedOrigin('not a url', allowed), false);
    assert.equal(isAllowedOrigin('', allowed), false);
  });
});

describe('Express security behaviour', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    server = http.createServer(createApp());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  it('hides the framework, sets hardening headers and disables API caching', async () => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.equal(health.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const api = await post('/api/assessment', { location: { name: 'x', latitude: 999, longitude: 0 } });
    assert.equal(api.headers.get('cache-control'), 'no-store');
  });

  it('reflects CORS only for trusted origins', async () => {
    const trusted = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://breatheclear.example' } });
    assert.equal(trusted.headers.get('access-control-allow-origin'), 'https://breatheclear.example');

    const hostile = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://evil-localhost.com' } });
    assert.equal(hostile.headers.get('access-control-allow-origin'), null);

    const preflight = await fetch(`${baseUrl}/api/plan`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://breatheclear.example' },
    });
    assert.equal(preflight.status, 204);
  });

  it('rejects invalid plan and chat payloads without leaking validation internals', async () => {
    const plan = await post('/api/plan', { location: { name: '', latitude: 0, longitude: 0 } });
    assert.equal(plan.status, 400);
    assert.deepEqual(Object.keys((await plan.json()) as object), ['error']);

    const chat = await post('/api/gemini/chat', { message: '', location: { name: 'x', latitude: 0, longitude: 0 } });
    assert.equal(chat.status, 400);
  });

  it('rejects oversized JSON bodies', async () => {
    const res = await post('/api/assessment', { padding: 'x'.repeat(100_000) });
    assert.equal(res.status, 413);
    assert.deepEqual(await res.json(), { error: 'Request body is too large.' });
  });

  it('returns JSON errors for malformed JSON and unknown API routes', async () => {
    const malformed = await fetch(`${baseUrl}/api/assessment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"location": ',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: 'Malformed JSON request body.' });

    const missing = await fetch(`${baseUrl}/api/nope`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: 'API endpoint not found.' });
  });

  it('rate limits /api with a Retry-After header while leaving /health open', async () => {
    let limited: Response | undefined;
    for (let i = 0; i < 30 && !limited; i += 1) {
      const res = await post('/api/compare', { locations: [] });
      if (res.status === 429) limited = res;
    }
    assert.ok(limited, 'expected a 429 after exceeding the configured limit');
    assert.ok(Number(limited.headers.get('retry-after')) >= 1);

    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
  });
});
