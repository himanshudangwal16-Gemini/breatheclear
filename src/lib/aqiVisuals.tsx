import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  OctagonAlert,
  ShieldAlert,
} from 'lucide-react';
import type { AqiScale, RiskTier, ScaleRating } from '../types/airQuality';

export interface SeverityVisuals {
  text: string;
  scoreText: string;
  surface: string;
  bar: string;
  hex: number;
  glowCss: string;
}

export function getSeverityStyles(token: ScaleRating['colorToken']): SeverityVisuals {
  switch (token) {
    case 'good':
      return {
        text: 'text-emerald-700 dark:text-emerald-400',
        scoreText: 'text-emerald-600 dark:text-emerald-400',
        surface: 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60',
        bar: '#10B981',
        hex: 0x10b981,
        glowCss: 'rgba(16, 185, 129, 0.14)',
      };
    case 'fair':
      return {
        text: 'text-amber-700 dark:text-amber-300',
        scoreText: 'text-amber-600 dark:text-amber-300',
        surface: 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/60',
        bar: '#F59E0B',
        hex: 0xf59e0b,
        glowCss: 'rgba(245, 158, 11, 0.14)',
      };
    case 'moderate':
      return {
        text: 'text-orange-700 dark:text-orange-400',
        scoreText: 'text-orange-600 dark:text-orange-400',
        surface: 'bg-orange-50/90 dark:bg-orange-950/35 border-orange-200 dark:border-orange-800/60',
        bar: '#F97316',
        hex: 0xf97316,
        glowCss: 'rgba(249, 115, 22, 0.15)',
      };
    case 'poor':
      return {
        text: 'text-rose-700 dark:text-rose-400',
        scoreText: 'text-rose-600 dark:text-rose-400',
        surface: 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/60',
        bar: '#E11D48',
        hex: 0xe11d48,
        glowCss: 'rgba(225, 29, 72, 0.16)',
      };
    case 'very_poor':
      return {
        text: 'text-fuchsia-800 dark:text-fuchsia-300',
        scoreText: 'text-fuchsia-700 dark:text-fuchsia-400',
        surface: 'bg-fuchsia-50/90 dark:bg-fuchsia-950/35 border-fuchsia-200 dark:border-fuchsia-800/60',
        bar: '#C026D3',
        hex: 0xc026d3,
        glowCss: 'rgba(192, 38, 211, 0.16)',
      };
    case 'severe':
      return {
        text: 'text-red-800 dark:text-red-400',
        scoreText: 'text-red-700 dark:text-red-400',
        surface: 'bg-red-50/95 dark:bg-red-950/45 border-red-300 dark:border-red-800/70',
        bar: '#DC2626',
        hex: 0xdc2626,
        glowCss: 'rgba(220, 38, 38, 0.18)',
      };
  }
}

export function getTokenForValue(val: number | null, scale: AqiScale): ScaleRating['colorToken'] {
  if (val === null) return 'fair';
  if (scale === 'eu_eaqi') {
    if (val <= 20) return 'good';
    if (val <= 40) return 'fair';
    if (val <= 60) return 'moderate';
    if (val <= 80) return 'poor';
    if (val <= 100) return 'very_poor';
    return 'severe';
  }
  if (scale === 'india_naqi') {
    if (val <= 50) return 'good';
    if (val <= 100) return 'fair';
    if (val <= 200) return 'moderate';
    if (val <= 300) return 'poor';
    if (val <= 400) return 'very_poor';
    return 'severe';
  }
  if (val <= 50) return 'good';
  if (val <= 100) return 'fair';
  if (val <= 150) return 'moderate';
  if (val <= 200) return 'poor';
  if (val <= 300) return 'very_poor';
  return 'severe';
}

export function getScaleMaxReference(scale: AqiScale): number {
  if (scale === 'eu_eaqi') return 120;
  if (scale === 'india_naqi') return 500;
  return 350;
}

export function getRiskTierStyles(tier: RiskTier): SeverityVisuals {
  switch (tier) {
    case 'low':
      return getSeverityStyles('good');
    case 'moderate':
      return getSeverityStyles('fair');
    case 'elevated':
      return getSeverityStyles('moderate');
    case 'high':
      return getSeverityStyles('poor');
    case 'severe':
      return getSeverityStyles('severe');
  }
}

export function SeverityIcon({
  name,
  className = 'w-5 h-5 shrink-0',
}: {
  name: ScaleRating['iconName'];
  className?: string;
}) {
  switch (name) {
    case 'check-circle':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'info':
      return <Info className={className} aria-hidden="true" />;
    case 'alert-circle':
      return <AlertCircle className={className} aria-hidden="true" />;
    case 'alert-triangle':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'shield-alert':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'octagon-alert':
      return <OctagonAlert className={className} aria-hidden="true" />;
  }
}

/**
 * Safe, minimal Markdown renderer using pure React nodes (no dangerouslySetInnerHTML / no XSS).
 */
export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');

  const renderInline = (text: string) => {
    const tokens = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={i} className="font-semibold text-[#122233] dark:text-[#EAF3FC]">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
        return (
          <em key={i} className="italic text-[#536D88] dark:text-[#96B3CE]">
            {tok.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={i}>{tok}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#2C445D] dark:text-[#C5DAEE]">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC] pt-1">
              {renderInline(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC] pt-1">
              {renderInline(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-[#4C9BE0] select-none" aria-hidden="true">
                –
              </span>
              <p className="flex-1">{renderInline(line.slice(2))}</p>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}
