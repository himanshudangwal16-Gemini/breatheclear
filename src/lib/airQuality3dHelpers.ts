import * as THREE from 'three';
import type { AqiScale, HourlyForecastPoint } from '../types/airQuality';
import { getTokenForValue } from './aqiVisuals';

export interface CitySeries3D {
  name: string;
  country: string;
  hourly: HourlyForecastPoint[];
}

export interface InspectedBar {
  city: string;
  hourLabel: string;
  value: number | null;
  pm25: number | null;
  windKmh: number | null;
  categoryLabel: string;
  token: ReturnType<typeof getTokenForValue>;
}

export type CameraPreset = 'perspective' | 'side' | 'top';

export function getScaleVal(point: HourlyForecastPoint, scale: AqiScale): number | null {
  if (scale === 'india_naqi') return point.indiaNaqi;
  if (scale === 'eu_eaqi') return point.euAqi;
  return point.usAqi;
}

export function getCategoryName(val: number | null, scale: AqiScale): string {
  const token = getTokenForValue(val, scale);
  if (val === null) return 'Unavailable';
  if (token === 'good') return 'Good';
  if (token === 'fair') return scale === 'india_naqi' ? 'Satisfactory' : 'Moderate';
  if (token === 'moderate') return scale === 'us_epa' ? 'Sensitive Groups' : 'Moderate';
  if (token === 'poor') return scale === 'us_epa' ? 'Unhealthy' : 'Poor';
  if (token === 'very_poor') return 'Very Unhealthy';
  return 'Hazardous / Severe';
}

export function createProceduralGridTexture(darkMode: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = darkMode ? '#0D1B2A' : '#EBF3FA';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = darkMode ? 'rgba(169, 204, 238, 0.14)' : 'rgba(47, 85, 120, 0.12)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = darkMode ? 'rgba(76, 155, 224, 0.28)' : 'rgba(76, 155, 224, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(15, 29, 45, 0.42)');
    grad.addColorStop(0.65, 'rgba(15, 29, 45, 0.14)');
    grad.addColorStop(1, 'rgba(15, 29, 45, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextLabelTexture(label: string, darkMode: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillStyle = darkMode ? '#A9CCEE' : '#2F5578';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(label.slice(0, 22), 492, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
