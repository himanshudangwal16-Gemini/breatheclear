import type { AqiScale, ScaleRating } from '../../src/types/airQuality.ts';

interface Breakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

// US EPA 2024 Revised PM2.5 24h breakpoints (µg/m³)
const US_PM25_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0.0, cHigh: 9.0, iLow: 0, iHigh: 50 },
  { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100 },
  { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150 },
  { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200 },
  { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300 },
  { cLow: 225.5, cHigh: 325.4, iLow: 301, iHigh: 400 },
  { cLow: 325.5, cHigh: 500.4, iLow: 401, iHigh: 500 },
];

// US EPA PM10 breakpoints (µg/m³)
const US_PM10_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50 },
  { cLow: 55, cHigh: 154, iLow: 51, iHigh: 100 },
  { cLow: 155, cHigh: 254, iLow: 101, iHigh: 150 },
  { cLow: 255, cHigh: 354, iLow: 151, iHigh: 200 },
  { cLow: 355, cHigh: 424, iLow: 201, iHigh: 300 },
  { cLow: 425, cHigh: 504, iLow: 301, iHigh: 400 },
  { cLow: 505, cHigh: 604, iLow: 401, iHigh: 500 },
];

// India CPCB NAQI PM2.5 24h breakpoints (µg/m³)
const INDIA_PM25_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
  { cLow: 31, cHigh: 60, iLow: 51, iHigh: 100 },
  { cLow: 61, cHigh: 90, iLow: 101, iHigh: 200 },
  { cLow: 91, cHigh: 120, iLow: 201, iHigh: 300 },
  { cLow: 121, cHigh: 250, iLow: 301, iHigh: 400 },
  { cLow: 251, cHigh: 500, iLow: 401, iHigh: 500 },
];

// India CPCB NAQI PM10 24h breakpoints (µg/m³)
const INDIA_PM10_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
  { cLow: 51, cHigh: 100, iLow: 51, iHigh: 100 },
  { cLow: 101, cHigh: 250, iLow: 101, iHigh: 200 },
  { cLow: 251, cHigh: 350, iLow: 201, iHigh: 300 },
  { cLow: 351, cHigh: 430, iLow: 301, iHigh: 400 },
  { cLow: 431, cHigh: 600, iLow: 401, iHigh: 500 },
];

// India CPCB NAQI NO2 24h breakpoints (µg/m³)
const INDIA_NO2_BREAKPOINTS: Breakpoint[] = [
  { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
  { cLow: 41, cHigh: 80, iLow: 51, iHigh: 100 },
  { cLow: 81, cHigh: 180, iLow: 101, iHigh: 200 },
  { cLow: 181, cHigh: 280, iLow: 201, iHigh: 300 },
  { cLow: 281, cHigh: 400, iLow: 301, iHigh: 400 },
  { cLow: 401, cHigh: 600, iLow: 401, iHigh: 500 },
];

// WHO 2021 Air Quality Guidelines (short-term 24h or 8h peak) in µg/m³
export const WHO_2021_GUIDELINES: Record<string, number | null> = {
  pm2_5: 15, // 24-hour mean
  pm10: 45, // 24-hour mean
  no2: 25, // 24-hour mean
  o3: 100, // 8-hour daily maximum
  so2: 40, // 24-hour mean
  co: 4000, // 24-hour mean (4 mg/m³ = 4000 µg/m³)
};

function interpolateBreakpoints(concentration: number | null, bps: Breakpoint[]): number | null {
  if (concentration === null || Number.isNaN(concentration) || concentration < 0) return null;
  const truncated = Math.floor(concentration * 10) / 10;
  for (const bp of bps) {
    if (truncated <= bp.cHigh) {
      const c = Math.max(truncated, bp.cLow);
      const val = ((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (c - bp.cLow) + bp.iLow;
      return Math.round(val);
    }
  }
  // Above upper breakpoint: cap smoothly above 500 for transparency
  const last = bps[bps.length - 1];
  const extra = ((last.iHigh - last.iLow) / (last.cHigh - last.cLow)) * (truncated - last.cHigh);
  return Math.min(999, Math.round(last.iHigh + extra));
}

export function computeUsPm25Aqi(pm25: number | null): number | null {
  return interpolateBreakpoints(pm25, US_PM25_BREAKPOINTS);
}

export function computeUsPm10Aqi(pm10: number | null): number | null {
  return interpolateBreakpoints(pm10, US_PM10_BREAKPOINTS);
}

export function computeIndiaNaqi(params: {
  pm2_5: number | null;
  pm10: number | null;
  no2: number | null;
}): number | null {
  const subs = [
    interpolateBreakpoints(params.pm2_5, INDIA_PM25_BREAKPOINTS),
    interpolateBreakpoints(params.pm10, INDIA_PM10_BREAKPOINTS),
    interpolateBreakpoints(params.no2, INDIA_NO2_BREAKPOINTS),
  ].filter((v): v is number => v !== null);
  if (subs.length === 0) return null;
  return Math.max(...subs);
}

export function computeEuAqiFromPm25(pm25: number | null): number | null {
  if (pm25 === null || Number.isNaN(pm25) || pm25 < 0) return null;
  if (pm25 <= 10) return Math.round((pm25 / 10) * 20);
  if (pm25 <= 20) return Math.round(20 + ((pm25 - 10) / 10) * 20);
  if (pm25 <= 25) return Math.round(40 + ((pm25 - 20) / 5) * 20);
  if (pm25 <= 50) return Math.round(60 + ((pm25 - 25) / 25) * 20);
  if (pm25 <= 75) return Math.round(80 + ((pm25 - 50) / 25) * 20);
  return Math.min(200, Math.round(100 + ((pm25 - 75) / 25) * 20));
}

export function rateUsEpa(aqi: number | null): ScaleRating {
  if (aqi === null) {
    return {
      scale: 'us_epa',
      scaleLabel: 'US EPA AQI',
      value: null,
      category: 'Unavailable',
      severityIndex: 1,
      iconName: 'info',
      colorToken: 'fair',
    };
  }
  if (aqi <= 50) {
    return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Good', severityIndex: 1, iconName: 'check-circle', colorToken: 'good' };
  }
  if (aqi <= 100) {
    return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Moderate', severityIndex: 2, iconName: 'info', colorToken: 'fair' };
  }
  if (aqi <= 150) {
    return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Unhealthy for Sensitive Groups', severityIndex: 3, iconName: 'alert-circle', colorToken: 'moderate' };
  }
  if (aqi <= 200) {
    return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Unhealthy', severityIndex: 4, iconName: 'alert-triangle', colorToken: 'poor' };
  }
  if (aqi <= 300) {
    return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Very Unhealthy', severityIndex: 5, iconName: 'shield-alert', colorToken: 'very_poor' };
  }
  return { scale: 'us_epa', scaleLabel: 'US EPA AQI', value: aqi, category: 'Hazardous', severityIndex: 6, iconName: 'octagon-alert', colorToken: 'severe' };
}

export function rateIndiaNaqi(aqi: number | null): ScaleRating {
  if (aqi === null) {
    return {
      scale: 'india_naqi',
      scaleLabel: 'India NAQI (CPCB)',
      value: null,
      category: 'Unavailable',
      severityIndex: 1,
      iconName: 'info',
      colorToken: 'fair',
    };
  }
  if (aqi <= 50) {
    return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Good', severityIndex: 1, iconName: 'check-circle', colorToken: 'good' };
  }
  if (aqi <= 100) {
    return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Satisfactory', severityIndex: 2, iconName: 'info', colorToken: 'fair' };
  }
  if (aqi <= 200) {
    return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Moderate', severityIndex: 3, iconName: 'alert-circle', colorToken: 'moderate' };
  }
  if (aqi <= 300) {
    return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Poor', severityIndex: 4, iconName: 'alert-triangle', colorToken: 'poor' };
  }
  if (aqi <= 400) {
    return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Very Poor', severityIndex: 5, iconName: 'shield-alert', colorToken: 'very_poor' };
  }
  return { scale: 'india_naqi', scaleLabel: 'India NAQI (CPCB)', value: aqi, category: 'Severe', severityIndex: 6, iconName: 'octagon-alert', colorToken: 'severe' };
}

export function rateEuEaqi(aqi: number | null): ScaleRating {
  if (aqi === null) {
    return {
      scale: 'eu_eaqi',
      scaleLabel: 'European EAQI',
      value: null,
      category: 'Unavailable',
      severityIndex: 1,
      iconName: 'info',
      colorToken: 'fair',
    };
  }
  if (aqi <= 20) {
    return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Good', severityIndex: 1, iconName: 'check-circle', colorToken: 'good' };
  }
  if (aqi <= 40) {
    return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Fair', severityIndex: 2, iconName: 'info', colorToken: 'fair' };
  }
  if (aqi <= 60) {
    return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Moderate', severityIndex: 3, iconName: 'alert-circle', colorToken: 'moderate' };
  }
  if (aqi <= 80) {
    return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Poor', severityIndex: 4, iconName: 'alert-triangle', colorToken: 'poor' };
  }
  if (aqi <= 100) {
    return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Very Poor', severityIndex: 5, iconName: 'shield-alert', colorToken: 'very_poor' };
  }
  return { scale: 'eu_eaqi', scaleLabel: 'European EAQI', value: aqi, category: 'Extremely Poor', severityIndex: 6, iconName: 'octagon-alert', colorToken: 'severe' };
}

export function buildAllScales(usAqi: number | null, indiaNaqi: number | null, euAqi: number | null): Record<AqiScale, ScaleRating> {
  return {
    us_epa: rateUsEpa(usAqi),
    india_naqi: rateIndiaNaqi(indiaNaqi),
    eu_eaqi: rateEuEaqi(euAqi),
  };
}
