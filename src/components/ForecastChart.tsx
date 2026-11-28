import React, { useMemo, useState } from 'react';
import { BarChart3, Table as TableIcon } from 'lucide-react';
import type { AqiScale, HourlyForecastPoint } from '../types/airQuality';
import { getSeverityStyles, getTokenForValue } from '../lib/aqiVisuals';

interface ForecastChartProps {
  hourly: HourlyForecastPoint[];
  scale: AqiScale;
  lowBandwidth: boolean;
}

function getScaleValue(point: HourlyForecastPoint, scale: AqiScale): number | null {
  if (scale === 'india_naqi') return point.indiaNaqi;
  if (scale === 'eu_eaqi') return point.euAqi;
  return point.usAqi;
}

export const ForecastChart: React.FC<ForecastChartProps> = ({ hourly, scale, lowBandwidth }) => {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>(lowBandwidth ? 'table' : 'chart');
  const [horizon, setHorizon] = useState<24 | 36>(24);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);

  const points = useMemo(() => hourly.slice(0, horizon), [hourly, horizon]);

  const scaleLabel =
    scale === 'india_naqi' ? 'India NAQI' : scale === 'eu_eaqi' ? 'European EAQI' : 'US EPA AQI';

  const maxVal = useMemo(() => {
    const vals = points
      .map((p) => getScaleValue(p, scale))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return 100;
    const peak = Math.max(...vals);
    return Math.max(scale === 'eu_eaqi' ? 100 : 150, Math.ceil(peak / 50) * 50);
  }, [points, scale]);

  const activePoint = points[Math.min(selectedIndex, Math.max(0, points.length - 1))];
  const activeVal = activePoint ? getScaleValue(activePoint, scale) : null;
  const activeSeverity = getSeverityStyles(getTokenForValue(activeVal, scale));

  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 text-sm text-[#536D88] dark:text-[#96B3CE]">
        Hourly air-quality forecast data is currently unavailable for this location.
      </div>
    );
  }

  return (
    <section
      aria-labelledby="forecast-heading"
      className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5EFF8] dark:border-[#1A2F45]">
        <div>
          <h2 id="forecast-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
            Hourly Forecast Breakdown ({scaleLabel})
          </h2>
          <p className="text-xs text-[#536D88] dark:text-[#96B3CE] mt-0.5">
            Select or focus any hour to inspect PM2.5, wind dispersion, and accessible tabular data
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Forecast duration"
            className="flex items-center p-0.5 rounded-lg bg-[#EAF2FA] dark:bg-[#15283D]"
          >
            <button
              type="button"
              onClick={() => setHorizon(24)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                horizon === 24
                  ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                  : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
              }`}
            >
              Next 24h
            </button>
            <button
              type="button"
              onClick={() => setHorizon(36)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                horizon === 36
                  ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                  : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
              }`}
            >
              Next 36h
            </button>
          </div>

          <div
            role="group"
            aria-label="Forecast display mode"
            className="flex items-center p-0.5 rounded-lg bg-[#EAF2FA] dark:bg-[#15283D]"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              aria-pressed={viewMode === 'chart'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'chart'
                  ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                  : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              2D Bars
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                  : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              Data Table
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'chart' ? (
        <div className="pt-4">
          {activePoint && (
            <div
              aria-live="polite"
              className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#536D88] dark:text-[#96B3CE] pb-4"
            >
              <span className="font-semibold text-[#122233] dark:text-[#EAF3FC] font-mono tabular-nums">
                {activePoint.hourLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {scaleLabel}:{' '}
                <strong className={`font-bold ${activeSeverity.scoreText}`}>
                  {activeVal ?? '—'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                PM2.5: {activePoint.pm2_5 !== null ? `${activePoint.pm2_5} µg/m³` : '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Wind: {activePoint.windSpeedKmh !== null ? `${activePoint.windSpeedKmh} km/h` : '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Temp: {activePoint.temperatureC !== null ? `${activePoint.temperatureC}°C` : '—'}
              </span>
            </div>
          )}

          <div className="w-full overflow-x-auto pb-2">
            <div
              className="flex items-end gap-1.5 h-44 min-w-[540px] pt-4 pb-6 px-2 border-b border-[#D8E6F3] dark:border-[#1E354D] relative"
              role="list"
              aria-label="Hourly AQI bars"
            >
              {points.map((pt, idx) => {
                const val = getScaleValue(pt, scale);
                const sev = getSeverityStyles(getTokenForValue(val, scale));
                const pct = val !== null ? Math.max(6, Math.min(100, (val / maxVal) * 100)) : 6;
                const isSelected = idx === selectedIndex;
                const showTick = idx % (horizon === 36 ? 4 : 3) === 0;
                return (
                  <button
                    key={pt.time}
                    type="button"
                    role="listitem"
                    onClick={() => setSelectedIndex(idx)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onFocus={() => setSelectedIndex(idx)}
                    aria-label={`${pt.hourLabel}: ${scaleLabel} ${val ?? 'unavailable'}, PM2.5 ${pt.pm2_5 ?? 'unavailable'} micrograms per cubic meter`}
                    className="flex-1 flex flex-col items-center justify-end h-full group focus-visible:outline-none relative"
                  >
                    <div
                      className={`w-full rounded-t transition-opacity ${
                        isSelected ? 'opacity-100 ring-2 ring-[#4C9BE0]' : 'opacity-80 group-hover:opacity-100'
                      }`}
                      style={{
                        height: `${pct}%`,
                        backgroundColor: sev.bar,
                      }}
                    />
                    {showTick && (
                      <span className="absolute -bottom-5 text-[11px] font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE] whitespace-nowrap">
                        {pt.hourLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-[#536D88] dark:text-[#96B3CE] mt-3">
            Tip: Switch to <strong className="font-medium text-[#122233] dark:text-[#EAF3FC]">Data Table</strong> for an accessible screen-reader breakdown of every forecasted hour.
          </p>
        </div>
      ) : (
        <div className="pt-4 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#D8E6F3] dark:border-[#1E354D] text-[#536D88] dark:text-[#96B3CE]">
                <th scope="col" className="py-2 pr-3 font-medium">Hour</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">{scaleLabel}</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">PM2.5 (µg/m³)</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">PM10 (µg/m³)</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">Wind (km/h)</th>
                <th scope="col" className="py-2 pl-3 font-medium text-right">Temp (°C)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EFF8] dark:divide-[#1A2F45] font-mono tabular-nums">
              {points.map((pt) => {
                const val = getScaleValue(pt, scale);
                const sev = getSeverityStyles(getTokenForValue(val, scale));
                return (
                  <tr key={pt.time} className="hover:bg-[#F4F8FC] dark:hover:bg-[#14273C]/50">
                    <td className="py-2 pr-3 font-sans font-medium text-[#122233] dark:text-[#EAF3FC]">
                      {pt.hourLabel}
                    </td>
                    <td className={`py-2 px-3 text-right font-bold ${sev.scoreText}`}>
                      {val ?? '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                      {pt.pm2_5 ?? '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                      {pt.pm10 ?? '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                      {pt.windSpeedKmh ?? '—'}
                    </td>
                    <td className="py-2 pl-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                      {pt.temperatureC ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
