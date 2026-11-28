import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import {
  computeEuAqiFromPm25,
  computeUsPm10Aqi,
  computeUsPm25Aqi,
  rateIndiaNaqi,
  rateUsEpa,
} from '../server/services/aqiScales.ts';
import { computeCadr, computeRiskTier } from '../server/services/decisionEngine.ts';
import { calculateImpactAlternatives } from '../server/services/impactCalculator.ts';
import { DEFAULT_PROFILE, type UserProfile } from '../src/types/airQuality.ts';

process.env.VERCEL = '1';
const { createApp } = await import('../server.ts');

describe('AQI scales', () => {
  it('computes US EPA PM2.5 breakpoints accurately', () => {
    assert.equal(computeUsPm25Aqi(0), 0);
    assert.equal(computeUsPm25Aqi(9), 50);
    assert.equal(computeUsPm25Aqi(150), 225);
    assert.equal(computeUsPm25Aqi(null), null);
  });

  it('computes US PM10 and EU EAQI from PM2.5', () => {
    assert.equal(computeUsPm10Aqi(54), 50);
    assert.equal(computeEuAqiFromPm25(10), 20);
    assert.equal(computeEuAqiFromPm25(null), null);
  });

  it('rates US EPA and India NAQI categories', () => {
    assert.equal(rateUsEpa(35).category, 'Good');
    assert.equal(rateUsEpa(175).category, 'Unhealthy');
    assert.equal(rateIndiaNaqi(250).category, 'Poor');
  });
});

describe('Decision engine & impact calculator', () => {
  it('escalates household risk tier for sensitive members', () => {
    const baseline = computeRiskTier(90, DEFAULT_PROFILE);
    assert.equal(baseline.tier, 'moderate');

    const sensitiveProfile: UserProfile = {
      ...DEFAULT_PROFILE,
      household: {
        ...DEFAULT_PROFILE.household,
        asthmaCopd: true,
        children: true,
      },
    };
    const escalated = computeRiskTier(90, sensitiveProfile);
    assert.equal(escalated.tier, 'elevated');
    assert.ok(escalated.vulnerableGroups.includes('Asthma / COPD'));
  });

  it('defaults safely when AQI is unavailable', () => {
    const res = computeRiskTier(null, DEFAULT_PROFILE);
    assert.equal(res.tier, 'moderate');

    const healthyProfile: UserProfile = {
      ...DEFAULT_PROFILE,
      household: {
        children: false,
        elderly: false,
        pregnant: false,
        asthmaCopd: false,
        cardiac: false,
        pets: false,
      },
    };
    assert.equal(computeRiskTier(null, healthyProfile).tier, 'low');
  });

  it('computes CADR with room area bounds', () => {
    const small = computeCadr(2);
    assert.equal(small.roomAreaSqm, 6);
    assert.equal(small.recommendedCadrM3h, Math.round(6 * 2.7 * 4.8));

    const standard = computeCadr(25);
    assert.equal(standard.recommendedCadrM3h, Math.round(25 * 2.7 * 4.8));
  });

  it('computes quantified CO2 and exposure alternatives', () => {
    const alts = calculateImpactAlternatives(DEFAULT_PROFILE, 180);
    assert.ok(alts.length > 0);
    for (const alt of alts) {
      assert.ok(alt.formula.length > 0);
      assert.ok(alt.weeklyCo2SavedKg >= 0);
    }
  });
});

describe('Express API routes', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /health and /version with security headers', async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    const health = (await healthRes.json()) as { status: string; service: string };
    assert.equal(health.status, 'ok');
    assert.equal(health.service, 'breatheclear-air-quality-assistant');

    const versionRes = await fetch(`${baseUrl}/version`);
    assert.equal(versionRes.status, 200);
    const version = (await versionRes.json()) as { version: string; runtime: string };
    assert.equal(version.runtime, 'node-express');
    assert.ok(version.version.length > 0);
  });

  it('validates /api/assessment and /api/compare payloads', async () => {
    const badAssessment = await fetch(`${baseUrl}/api/assessment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ location: { name: 'Bad', latitude: 999, longitude: 0 } }),
    });
    assert.equal(badAssessment.status, 400);

    const badCompare = await fetch(`${baseUrl}/api/compare`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locations: [] }),
    });
    assert.equal(badCompare.status, 400);
  });
});
