import type {
  AirQualitySnapshot,
  GeoLocation,
  HourlyForecastPoint,
  PollutantReading,
  WeatherDispersion,
} from '../../src/types/airQuality.ts';
import {
  WHO_2021_GUIDELINES,
  buildAllScales,
  computeEuAqiFromPm25,
  computeIndiaNaqi,
  computeUsPm10Aqi,
  computeUsPm25Aqi,
} from './aqiScales.ts';

interface CacheEntry<T> {
  value: T;
  storedAtMs: number;
  expiresAtMs: number;
}

class TtlCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  private inflight = new Map<string, Promise<T>>();

  get(key: string): CacheEntry<T> | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAtMs) {
      return null;
    }
    return entry;
  }

  getStale(key: string): CacheEntry<T> | null {
    return this.store.get(key) ?? null;
  }

  set(key: string, value: T, ttlMs: number): void {
    const now = Date.now();
    this.store.set(key, { value, storedAtMs: now, expiresAtMs: now + ttlMs });
    if (this.store.size > 400) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
  }

  async dedupe(key: string, fetcher: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const promise = fetcher().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }
}

const geocodeCache = new TtlCache<GeoLocation[]>();
const snapshotCache = new TtlCache<AirQualitySnapshot>();

const FETCH_TIMEOUT_MS = 8500;
const AQI_TTL_MS = 10 * 60 * 1000; // 10 minutes
const GEO_TTL_MS = 60 * 60 * 1000; // 60 minutes

async function fetchJsonWithRetry<T>(
  url: string,
  options: RequestInit = {},
  retries = 2,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'BreatheClear-AirQualityAssistant/1.0',
          ...(options.headers ?? {}),
        },
      });
      clearTimeout(timer);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
      }
      return (await response.json()) as T;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

// Well-known fallback presets for offline/degraded geocoding only
export const PRESET_CITIES: GeoLocation[] = [
  { name: 'New Delhi', admin1: 'Delhi NCR', country: 'India', countryCode: 'IN', latitude: 28.6139, longitude: 77.209, timezone: 'Asia/Kolkata' },
  { name: 'Lahore', admin1: 'Punjab', country: 'Pakistan', countryCode: 'PK', latitude: 31.5204, longitude: 74.3587, timezone: 'Asia/Karachi' },
  { name: 'Kathmandu', admin1: 'Bagmati', country: 'Nepal', countryCode: 'NP', latitude: 27.7172, longitude: 85.324, timezone: 'Asia/Kathmandu' },
  { name: 'Beijing', admin1: 'Beijing', country: 'China', countryCode: 'CN', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' },
  { name: 'Los Angeles', admin1: 'California', country: 'United States', countryCode: 'US', latitude: 34.0522, longitude: -118.2437, timezone: 'America/Los_Angeles' },
  { name: 'London', admin1: 'Greater London', country: 'United Kingdom', countryCode: 'GB', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London' },
];

interface OpenMeteoGeoResponse {
  results?: Array<{
    name: string;
    admin1?: string;
    country?: string;
    country_code?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
  }>;
}

export async function geocodeLocation(query: string): Promise<GeoLocation[]> {
  const cleaned = query.trim();
  if (!cleaned) return PRESET_CITIES;

  const cacheKey = cleaned.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached) return cached.value;

  return geocodeCache.dedupe(cacheKey, async () => {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cleaned,
      )}&count=6&language=en&format=json`;
      const data = await fetchJsonWithRetry<OpenMeteoGeoResponse>(url, {}, 1);
      const mapped: GeoLocation[] = (data.results ?? []).map((item) => ({
        name: item.name,
        admin1: item.admin1,
        country: item.country ?? 'Unknown',
        countryCode: item.country_code,
        latitude: Number(item.latitude.toFixed(4)),
        longitude: Number(item.longitude.toFixed(4)),
        timezone: item.timezone ?? 'auto',
      }));
      geocodeCache.set(cacheKey, mapped, GEO_TTL_MS);
      return mapped;
    } catch {
      const fallback = PRESET_CITIES.filter(
        (c) =>
          c.name.toLowerCase().includes(cacheKey) ||
          c.country.toLowerCase().includes(cacheKey) ||
          (c.admin1?.toLowerCase().includes(cacheKey) ?? false),
      );
      return fallback;
    }
  });
}

interface OpenMeteoAqResponse {
  timezone?: string;
  current?: {
    time?: string;
    pm2_5?: number | null;
    pm10?: number | null;
    nitrogen_dioxide?: number | null;
    ozone?: number | null;
    sulphur_dioxide?: number | null;
    carbon_monoxide?: number | null;
    dust?: number | null;
    uv_index?: number | null;
    us_aqi?: number | null;
    european_aqi?: number | null;
    alder_pollen?: number | null;
    birch_pollen?: number | null;
    grass_pollen?: number | null;
    ragweed_pollen?: number | null;
  };
  hourly?: {
    time?: string[];
    pm2_5?: Array<number | null>;
    pm10?: Array<number | null>;
    nitrogen_dioxide?: Array<number | null>;
    ozone?: Array<number | null>;
    us_aqi?: Array<number | null>;
    european_aqi?: Array<number | null>;
    uv_index?: Array<number | null>;
  };
}

interface OpenMeteoWeatherResponse {
  timezone?: string;
  current?: {
    temperature_2m?: number | null;
    relative_humidity_2m?: number | null;
    wind_speed_10m?: number | null;
    wind_direction_10m?: number | null;
    precipitation?: number | null;
    visibility?: number | null;
    surface_pressure?: number | null;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    boundary_layer_height?: Array<number | null>;
    visibility?: Array<number | null>;
  };
}

async function fetchOptionalOpenAq(lat: number, lon: number): Promise<string | undefined> {
  const apiKey = process.env.OPENAQ_API_KEY;
  if (!apiKey) return undefined;
  try {
    const url = `https://api.openaq.org/v3/locations?coordinates=${lat},${lon}&radius=25000&limit=1`;
    const data = await fetchJsonWithRetry<{
      results?: Array<{ name?: string; distance?: number }>;
    }>(url, { headers: { 'X-API-Key': apiKey } }, 0);
    const station = data.results?.[0];
    if (station?.name) {
      const km = station.distance ? `${(station.distance / 1000).toFixed(1)} km away` : 'nearby';
      return `OpenAQ v3 ground monitor: ${station.name} (${km})`;
    }
  } catch {
    // Optional source — fail silently and continue
  }
  return undefined;
}

async function fetchOptionalWaqi(lat: number, lon: number): Promise<{ summary?: string; aqi?: number }> {
  const token = process.env.WAQI_TOKEN;
  if (!token) return {};
  try {
    const url = `https://api.waqi.info/feed/geo:${lat};${lon}/?token=${encodeURIComponent(token)}`;
    const data = await fetchJsonWithRetry<{
      status?: string;
      data?: { aqi?: number; city?: { name?: string } };
    }>(url, {}, 0);
    if (data.status === 'ok' && typeof data.data?.aqi === 'number') {
      return {
        aqi: data.data.aqi,
        summary: `WAQI station (${data.data.city?.name ?? 'local'}): US AQI ${data.data.aqi}`,
      };
    }
  } catch {
    // Optional source
  }
  return {};
}

async function fetchOptionalFirms(lat: number, lon: number): Promise<{ count: number | null; notice?: string }> {
  const key = process.env.FIRMS_KEY;
  if (!key) {
    return {
      count: null,
      notice: 'NASA FIRMS biomass/fire hotspot layer activates automatically when FIRMS_KEY is configured.',
    };
  }
  try {
    const delta = 1.5; // ~150 km box
    const bbox = `${(lon - delta).toFixed(2)},${(lat - delta).toFixed(2)},${(lon + delta).toFixed(2)},${(lat + delta).toFixed(2)}`;
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(key)}/VIIRS_SNPP_NRT/${bbox}/1`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { count: null, notice: 'NASA FIRMS temporarily unreachable.' };
    const text = await res.text();
    const lines = text.trim().split('\n');
    const count = Math.max(0, lines.length - 1);
    return {
      count,
      notice:
        count > 0
          ? `${count} active thermal/fire hotspot${count === 1 ? '' : 's'} detected within ~150 km in the last 24h (NASA FIRMS VIIRS).`
          : 'No active VIIRS fire hotspots detected within ~150 km in the last 24h.',
    };
  } catch {
    return { count: null, notice: 'NASA FIRMS request timed out.' };
  }
}

function evaluateDispersion(
  tempC: number | null,
  humidityPct: number | null,
  windKmh: number | null,
  blhM: number | null,
  precipMm: number | null,
): { risk: WeatherDispersion['inversionRisk']; summary: string } {
  if (windKmh === null && blhM === null) {
    return {
      risk: 'unknown',
      summary: 'Live meteorological dispersion metrics are currently unavailable for this location.',
    };
  }
  const lowWind = windKmh !== null && windKmh < 8;
  const calmWind = windKmh !== null && windKmh < 14;
  const shallowBlh = blhM !== null && blhM < 450;
  const moderateBlh = blhM !== null && blhM < 900;
  const highHumidity = humidityPct !== null && humidityPct >= 75;
  const raining = precipMm !== null && precipMm >= 0.8;

  if (raining && !lowWind) {
    return {
      risk: 'low',
      summary: `Active rain (${precipMm?.toFixed(1)} mm) and ${windKmh?.toFixed(0)} km/h wind are actively washing out coarse dust and dispersing surface smog.`,
    };
  }
  if ((lowWind && shallowBlh) || (lowWind && highHumidity && (tempC ?? 20) <= 18)) {
    return {
      risk: 'high',
      summary: `Strong pollutant trapping: light wind (${windKmh?.toFixed(1) ?? '—'} km/h)${
        blhM !== null ? ` and a shallow mixing layer (${Math.round(blhM)} m)` : ''
      }${highHumidity ? ` with ${Math.round(humidityPct!)}% humidity` : ''} are acting like a lid over the city, concentrating tailpipe and heating emissions near ground level.`,
    };
  }
  if (calmWind || moderateBlh) {
    return {
      risk: 'moderate',
      summary: `Moderate atmospheric dispersion: winds around ${windKmh?.toFixed(1) ?? '—'} km/h${
        blhM !== null ? ` and boundary layer near ${Math.round(blhM)} m` : ''
      } allow partial mixing, though rush-hour emissions can still build up in morning and late evening.`,
    };
  }
  return {
    risk: 'low',
    summary: `Good vertical and horizontal dispersion: steady winds (${windKmh?.toFixed(1) ?? '—'} km/h)${
      blhM !== null ? ` with a deep mixing layer (${Math.round(blhM)} m)` : ''
    } help dilute urban particulates quickly.`,
  };
}

function formatHourLabel(isoTime: string): string {
  const match = isoTime.match(/T(\d{2}):(\d{2})/);
  if (!match) return isoTime;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${suffix}`;
}

function findDominantPollutant(pollutants: PollutantReading[]): string {
  let best = 'PM2.5';
  let highestRatio = -1;
  for (const p of pollutants) {
    if (p.whoRatio !== null && p.whoRatio > highestRatio) {
      highestRatio = p.whoRatio;
      best = p.label;
    }
  }
  return best;
}

export async function fetchAirQualitySnapshot(location: GeoLocation): Promise<AirQualitySnapshot> {
  const lat = Number(location.latitude.toFixed(3));
  const lon = Number(location.longitude.toFixed(3));
  const cacheKey = `${lat},${lon}`;

  const cached = snapshotCache.get(cacheKey);
  if (cached) {
    const ageMin = Math.max(0, Math.round((Date.now() - cached.storedAtMs) / 60000));
    return {
      ...cached.value,
      location: { ...cached.value.location, name: location.name || cached.value.location.name },
      provenance: {
        ...cached.value.provenance,
        isCached: true,
        dataAgeMinutes: ageMin,
      },
    };
  }

  return snapshotCache.dedupe(cacheKey, async () => {
    const aqUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
      `&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,uv_index,us_aqi,european_aqi,alder_pollen,birch_pollen,grass_pollen,ragweed_pollen` +
      `&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,uv_index,us_aqi,european_aqi&forecast_days=2&timezone=auto`;

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,visibility,surface_pressure` +
      `&hourly=temperature_2m,wind_speed_10m,boundary_layer_height,visibility&forecast_days=2&timezone=auto`;

    const [aqRes, weatherRes, openAqRes, waqiRes, firmsRes] = await Promise.allSettled([
      fetchJsonWithRetry<OpenMeteoAqResponse>(aqUrl),
      fetchJsonWithRetry<OpenMeteoWeatherResponse>(weatherUrl),
      fetchOptionalOpenAq(lat, lon),
      fetchOptionalWaqi(lat, lon),
      fetchOptionalFirms(lat, lon),
    ]);

    if (aqRes.status === 'rejected') {
      const stale = snapshotCache.getStale(cacheKey);
      if (stale) {
        const ageMin = Math.max(1, Math.round((Date.now() - stale.storedAtMs) / 60000));
        return {
          ...stale.value,
          provenance: {
            ...stale.value.provenance,
            isCached: true,
            isFallback: true,
            confidence: 'low',
            dataAgeMinutes: ageMin,
            fallbackNotice: 'Live air-quality feed is temporarily unreachable. Displaying the last cached snapshot; numbers are not fabricated.',
          },
        };
      }
      // Honest degraded snapshot with null numeric values — NEVER invent AQI numbers!
      return {
        location,
        current: {
          usAqi: null,
          euAqi: null,
          indiaNaqi: null,
          dominantPollutant: 'Unavailable',
          dustUgM3: null,
          uvIndex: null,
          pollutants: [],
          scales: buildAllScales(null, null, null),
        },
        weather: {
          temperatureC: null,
          humidityPct: null,
          windSpeedKmh: null,
          windDirectionDeg: null,
          boundaryLayerHeightM: null,
          precipitationMm: null,
          visibilityM: null,
          inversionRisk: 'unknown',
          dispersionSummary: 'Live weather and air quality providers could not be reached. Showing general precautionary guidance without inventing readings.',
        },
        hourly: [],
        provenance: {
          sources: ['Offline precautionary fallback (live providers unavailable)'],
          fetchedAtIso: new Date().toISOString(),
          dataAgeMinutes: 0,
          confidence: 'low',
          isCached: false,
          isFallback: true,
          fallbackNotice: 'Live air-quality APIs (Open-Meteo) could not be reached right now. No readings were fabricated; retry shortly for live station data.',
        },
      };
    }

    const aq = aqRes.value;
    const weather = weatherRes.status === 'fulfilled' ? weatherRes.value : null;
    const cur = aq.current ?? {};
    const wCur = weather?.current ?? {};

    const pm25 = cur.pm2_5 ?? null;
    const pm10 = cur.pm10 ?? null;
    const no2 = cur.nitrogen_dioxide ?? null;
    const o3 = cur.ozone ?? null;
    const so2 = cur.sulphur_dioxide ?? null;
    const co = cur.carbon_monoxide ?? null;

    const usAqi = cur.us_aqi ?? computeUsPm25Aqi(pm25);
    const euAqi = cur.european_aqi ?? computeEuAqiFromPm25(pm25);
    const indiaNaqi = computeIndiaNaqi({ pm2_5: pm25, pm10, no2 });

    const pollutants: PollutantReading[] = [
      {
        key: 'pm2_5',
        label: 'PM2.5',
        value: pm25 !== null ? Number(pm25.toFixed(1)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.pm2_5,
        whoRatio: pm25 !== null && WHO_2021_GUIDELINES.pm2_5 ? Number((pm25 / WHO_2021_GUIDELINES.pm2_5).toFixed(1)) : null,
        usSubAqi: computeUsPm25Aqi(pm25),
      },
      {
        key: 'pm10',
        label: 'PM10',
        value: pm10 !== null ? Number(pm10.toFixed(1)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.pm10,
        whoRatio: pm10 !== null && WHO_2021_GUIDELINES.pm10 ? Number((pm10 / WHO_2021_GUIDELINES.pm10).toFixed(1)) : null,
        usSubAqi: computeUsPm10Aqi(pm10),
      },
      {
        key: 'no2',
        label: 'NO2',
        value: no2 !== null ? Number(no2.toFixed(1)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.no2,
        whoRatio: no2 !== null && WHO_2021_GUIDELINES.no2 ? Number((no2 / WHO_2021_GUIDELINES.no2).toFixed(1)) : null,
        usSubAqi: null,
      },
      {
        key: 'o3',
        label: 'O3 (Ozone)',
        value: o3 !== null ? Number(o3.toFixed(1)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.o3,
        whoRatio: o3 !== null && WHO_2021_GUIDELINES.o3 ? Number((o3 / WHO_2021_GUIDELINES.o3).toFixed(1)) : null,
        usSubAqi: null,
      },
      {
        key: 'so2',
        label: 'SO2',
        value: so2 !== null ? Number(so2.toFixed(1)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.so2,
        whoRatio: so2 !== null && WHO_2021_GUIDELINES.so2 ? Number((so2 / WHO_2021_GUIDELINES.so2).toFixed(1)) : null,
        usSubAqi: null,
      },
      {
        key: 'co',
        label: 'CO',
        value: co !== null ? Number(co.toFixed(0)) : null,
        unit: 'µg/m³',
        who2021Guideline: WHO_2021_GUIDELINES.co,
        whoRatio: co !== null && WHO_2021_GUIDELINES.co ? Number((co / WHO_2021_GUIDELINES.co).toFixed(2)) : null,
        usSubAqi: null,
      },
    ];

    // Match current hour in weather hourly arrays to read boundary layer height
    const currentTimePrefix = (cur.time ?? '').slice(0, 13);
    const wHourlyTimes = weather?.hourly?.time ?? [];
    const blhIdx = currentTimePrefix
      ? wHourlyTimes.findIndex((t) => t.startsWith(currentTimePrefix))
      : 0;
    const blhM =
      blhIdx >= 0
        ? (weather?.hourly?.boundary_layer_height?.[blhIdx] ?? null)
        : (weather?.hourly?.boundary_layer_height?.[0] ?? null);

    const dispersion = evaluateDispersion(
      wCur.temperature_2m ?? null,
      wCur.relative_humidity_2m ?? null,
      wCur.wind_speed_10m ?? null,
      blhM,
      wCur.precipitation ?? null,
    );

    // Build 48h hourly forecast starting from current local hour
    const aqTimes = aq.hourly?.time ?? [];
    const startIndex = Math.max(
      0,
      currentTimePrefix ? aqTimes.findIndex((t) => t.startsWith(currentTimePrefix)) : 0,
    );
    const weatherMap = new Map<string, { wind: number | null; temp: number | null }>();
    wHourlyTimes.forEach((t, i) => {
      weatherMap.set(t, {
        wind: weather?.hourly?.wind_speed_10m?.[i] ?? null,
        temp: weather?.hourly?.temperature_2m?.[i] ?? null,
      });
    });

    const hourly: HourlyForecastPoint[] = [];
    for (let i = startIndex; i < Math.min(aqTimes.length, startIndex + 36); i++) {
      const time = aqTimes[i];
      const hPm25 = aq.hourly?.pm2_5?.[i] ?? null;
      const hPm10 = aq.hourly?.pm10?.[i] ?? null;
      const hNo2 = aq.hourly?.nitrogen_dioxide?.[i] ?? null;
      const hO3 = aq.hourly?.ozone?.[i] ?? null;
      const hUsAqi = aq.hourly?.us_aqi?.[i] ?? computeUsPm25Aqi(hPm25);
      const hEuAqi = aq.hourly?.european_aqi?.[i] ?? computeEuAqiFromPm25(hPm25);
      const hNaqi = computeIndiaNaqi({ pm2_5: hPm25, pm10: hPm10, no2: hNo2 });
      const wPoint = weatherMap.get(time);
      hourly.push({
        time,
        hourLabel: formatHourLabel(time),
        pm2_5: hPm25 !== null ? Number(hPm25.toFixed(1)) : null,
        pm10: hPm10 !== null ? Number(hPm10.toFixed(1)) : null,
        no2: hNo2 !== null ? Number(hNo2.toFixed(1)) : null,
        o3: hO3 !== null ? Number(hO3.toFixed(1)) : null,
        usAqi: hUsAqi !== null ? Math.round(hUsAqi) : null,
        euAqi: hEuAqi !== null ? Math.round(hEuAqi) : null,
        indiaNaqi: hNaqi !== null ? Math.round(hNaqi) : null,
        uvIndex: aq.hourly?.uv_index?.[i] ?? null,
        windSpeedKmh: wPoint?.wind ?? null,
        temperatureC: wPoint?.temp ?? null,
      });
    }

    const sources: string[] = ['Open-Meteo Air Quality (CAMS/Global)'];
    if (weather) sources.push('Open-Meteo Weather & Dispersion');

    const stationNotes: string[] = [];
    if (openAqRes.status === 'fulfilled' && openAqRes.value) {
      sources.push('OpenAQ v3');
      stationNotes.push(openAqRes.value);
    }
    if (waqiRes.status === 'fulfilled' && waqiRes.value.summary) {
      sources.push('WAQI / AQICN');
      stationNotes.push(waqiRes.value.summary);
    }
    const firmsData = firmsRes.status === 'fulfilled' ? firmsRes.value : { count: null };
    if (firmsData.count !== null) {
      sources.push('NASA FIRMS VIIRS');
    }

    // Pollen summary if available (Open-Meteo returns pollen mainly in Europe/Northern Latitudes)
    const pollenEntries: Array<[string, number | null | undefined]> = [
      ['Alder', cur.alder_pollen],
      ['Birch', cur.birch_pollen],
      ['Grass', cur.grass_pollen],
      ['Ragweed', cur.ragweed_pollen],
    ];
    const activePollen = pollenEntries.filter(([, v]) => typeof v === 'number' && v > 0);
    const pollenNote =
      activePollen.length > 0
        ? `Active pollen detected: ${activePollen.map(([k, v]) => `${k} ${Math.round(v!)} grains/m³`).join(', ')}.`
        : undefined;

    const snapshot: AirQualitySnapshot = {
      location: {
        ...location,
        timezone: aq.timezone ?? weather?.timezone ?? location.timezone ?? 'UTC',
      },
      current: {
        usAqi: usAqi !== null ? Math.round(usAqi) : null,
        euAqi: euAqi !== null ? Math.round(euAqi) : null,
        indiaNaqi: indiaNaqi !== null ? Math.round(indiaNaqi) : null,
        dominantPollutant: findDominantPollutant(pollutants),
        dustUgM3: cur.dust !== null && cur.dust !== undefined ? Number(cur.dust.toFixed(1)) : null,
        uvIndex: cur.uv_index !== null && cur.uv_index !== undefined ? Number(cur.uv_index.toFixed(1)) : null,
        pollutants,
        scales: buildAllScales(
          usAqi !== null ? Math.round(usAqi) : null,
          indiaNaqi !== null ? Math.round(indiaNaqi) : null,
          euAqi !== null ? Math.round(euAqi) : null,
        ),
      },
      weather: {
        temperatureC: wCur.temperature_2m !== null && wCur.temperature_2m !== undefined ? Number(wCur.temperature_2m.toFixed(1)) : null,
        humidityPct: wCur.relative_humidity_2m ?? null,
        windSpeedKmh: wCur.wind_speed_10m !== null && wCur.wind_speed_10m !== undefined ? Number(wCur.wind_speed_10m.toFixed(1)) : null,
        windDirectionDeg: wCur.wind_direction_10m ?? null,
        boundaryLayerHeightM: blhM !== null ? Math.round(blhM) : null,
        precipitationMm: wCur.precipitation ?? null,
        visibilityM: wCur.visibility ?? null,
        inversionRisk: dispersion.risk,
        dispersionSummary: dispersion.summary,
      },
      hourly,
      provenance: {
        sources,
        fetchedAtIso: new Date().toISOString(),
        dataAgeMinutes: 0,
        confidence: weather ? 'high' : 'medium',
        isCached: false,
        isFallback: false,
        groundStationSummary: stationNotes.length > 0 ? stationNotes.join(' · ') : undefined,
        fireHotspotsCount: firmsData.count,
        fireHotspotsNotice: firmsData.notice,
        pollenNote,
      },
    };

    snapshotCache.set(cacheKey, snapshot, AQI_TTL_MS);
    return snapshot;
  });
}
