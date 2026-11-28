import React, { useMemo } from 'react';
import {
  Clock,
  Droplets,
  Eye,
  Flame,
  Layers,
  ShieldCheck,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  AirQualitySnapshot,
  AqiScale,
  DecisionEngineOutput,
} from '../types/airQuality';
import {
  getRiskTierStyles,
  getScaleMaxReference,
  getSeverityStyles,
  SeverityIcon,
} from '../lib/aqiVisuals';
import { ForecastChart } from './ForecastChart';
import { AirQuality3DVisualizer } from './AirQuality3DVisualizer';

interface DashboardViewProps {
  snapshot: AirQualitySnapshot;
  decision: DecisionEngineOutput;
  scale: AqiScale;
  onScaleChange: (scale: AqiScale) => void;
  darkMode: boolean;
  simpleLanguage: boolean;
  lowBandwidth: boolean;
  onOpenProfile: () => void;
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  snapshot,
  decision,
  scale,
  onScaleChange,
  darkMode,
  simpleLanguage,
  lowBandwidth,
  onOpenProfile,
  onNavigate,
}) => {
  const activeRating = snapshot.current.scales[scale];
  const severity = getSeverityStyles(activeRating.colorToken);
  const riskStyle = getRiskTierStyles(decision.riskTier);
  const pm25 = snapshot.current.pollutants.find((p) => p.key === 'pm2_5');

  const maxRef = getScaleMaxReference(scale);
  const markerPct =
    activeRating.value !== null
      ? Math.max(2, Math.min(98, (activeRating.value / maxRef) * 100))
      : 0;

  const series3D = useMemo(
    () => [
      {
        name: snapshot.location.name,
        country: snapshot.location.country,
        hourly: snapshot.hourly,
      },
    ],
    [snapshot.location.name, snapshot.location.country, snapshot.hourly],
  );

  const statusText = (s: 'recommended' | 'caution' | 'avoid') => {
    if (s === 'recommended') return 'Safer window';
    if (s === 'caution') return 'Use caution / mask';
    return 'Avoid outdoor exposure';
  };

  return (
    <div className="space-y-6">
      {snapshot.provenance.isFallback && snapshot.provenance.fallbackNotice && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <strong className="font-semibold">Live data notice:</strong> {snapshot.provenance.fallbackNotice}
        </div>
      )}

      {/* Primary Hero Split: Live Color-Coded AQI Score + Personalized Risk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section
          aria-labelledby="current-aqi-heading"
          className="lg:col-span-7 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 flex flex-col justify-between gap-5"
          style={{
            backgroundImage: `radial-gradient(circle at 12% 35%, ${severity.glowCss}, transparent 58%)`,
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">
                {snapshot.location.name}
                {snapshot.location.admin1 ? `, ${snapshot.location.admin1}` : ''} · {snapshot.location.country}
              </p>
              <h1 id="current-aqi-heading" className="text-lg font-semibold text-[#122233] dark:text-[#EAF3FC] mt-1">
                {simpleLanguage ? 'Air Quality Right Now' : 'Live Air Quality Score'}
              </h1>
            </div>

            <div
              role="group"
              aria-label="AQI scale selector"
              className="flex items-center p-0.5 rounded-lg bg-[#EAF2FA] dark:bg-[#15283D]"
            >
              {(
                [
                  ['us_epa', 'US EPA'],
                  ['india_naqi', 'India NAQI'],
                  ['eu_eaqi', 'EU EAQI'],
                ] as Array<[AqiScale, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onScaleChange(key)}
                  aria-pressed={scale === key}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    scale === key
                      ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                      : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Color-Changing Score Numeral + Category + Spectrum Gauge */}
          <div className="space-y-4 py-1">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="flex items-baseline gap-4">
                <span
                  className={`text-6xl font-bold font-mono tabular-nums tracking-tight transition-colors ${severity.scoreText}`}
                >
                  {activeRating.value ?? '—'}
                </span>
                <div className="space-y-1">
                  <div className={`inline-flex items-center gap-1.5 text-base font-semibold ${severity.text}`}>
                    <SeverityIcon name={activeRating.iconName} className="w-5 h-5" />
                    <span>{activeRating.category}</span>
                  </div>
                  <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">
                    {activeRating.scaleLabel} · Dominant:{' '}
                    <strong className="text-[#122233] dark:text-[#EAF3FC] font-medium">
                      {snapshot.current.dominantPollutant}
                    </strong>
                  </p>
                </div>
              </div>

              {pm25 && pm25.value !== null && (
                <div className="text-left sm:text-right">
                  <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">Fine Particulates (PM2.5)</p>
                  <p className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${severity.scoreText}`}>
                    {pm25.value} µg/m³
                  </p>
                  {pm25.whoRatio !== null && (
                    <p className="text-xs text-[#536D88] dark:text-[#96B3CE] mt-0.5 font-mono tabular-nums">
                      {pm25.whoRatio}× WHO 2021 24h guideline (15 µg/m³)
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Good (Green) -> Severe (Red) Live Spectrum Scale */}
            <div className="space-y-1.5" aria-label="Air quality severity scale">
              <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-gradient-to-r from-emerald-500 via-amber-400 via-orange-500 via-rose-600 to-red-700">
                {activeRating.value !== null && (
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white dark:bg-[#09131E] border-2 border-[#122233] dark:border-white shadow-sm"
                    style={{ left: `${markerPct}%` }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium text-[#536D88] dark:text-[#8CA9C6]">
                <span className="text-emerald-700 dark:text-emerald-400">Good (Green)</span>
                <span>Moderate</span>
                <span>Unhealthy</span>
                <span className="text-red-700 dark:text-red-400">Severe (Red)</span>
              </div>
            </div>
          </div>

          {/* Provenance & Freshness Strip — clean unboxed metadata */}
          <div className="pt-4 border-t border-[#E5EFF8] dark:border-[#1A2F45] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#536D88] dark:text-[#96B3CE]">
            <span>Sources: {snapshot.provenance.sources.join(', ')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Updated {new Date(snapshot.provenance.fetchedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {snapshot.provenance.isCached ? ` (cached ${snapshot.provenance.dataAgeMinutes}m ago)` : ' (live)'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Confidence: {snapshot.provenance.confidence}</span>
          </div>
        </section>

        {/* Household Risk Assessment Card */}
        <section
          aria-labelledby="household-risk-heading"
          className="lg:col-span-5 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="household-risk-heading" className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
                Your Household Risk Tier
              </h2>
              <button
                type="button"
                onClick={onOpenProfile}
                className="text-xs font-semibold text-[#2F5578] dark:text-[#4C9BE0] hover:underline whitespace-nowrap"
              >
                Edit household
              </button>
            </div>

            <div className={`rounded-lg border px-3.5 py-2.5 flex items-center gap-2.5 ${riskStyle.surface}`}>
              <ShieldCheck className={`w-5 h-5 shrink-0 ${riskStyle.text}`} aria-hidden="true" />
              <div>
                <p className={`text-sm font-semibold ${riskStyle.text}`}>{decision.riskLabel}</p>
                <p className="text-xs text-[#4B6682] dark:text-[#A9CCEE]">
                  {decision.vulnerableGroupsActive.length > 0
                    ? `Tailored for: ${decision.vulnerableGroupsActive.join(', ')}`
                    : 'Standard adult baseline profile'}
                </p>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs text-[#2C445D] dark:text-[#C5DAEE] leading-relaxed">
              {decision.riskReasons.slice(0, simpleLanguage ? 2 : 3).map((reason, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-[#4C9BE0] select-none" aria-hidden="true">–</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-4 border-t border-[#E5EFF8] dark:border-[#1A2F45] space-y-2.5">
            <p className="text-xs font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Mask Guidance:{' '}
              <span className="font-normal text-[#4B6682] dark:text-[#B8D2EC]">
                {decision.maskGuidance.recommendedType}
              </span>
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('plan')}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap"
              >
                Open My Daily Plan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('compare')}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#C7DCF0] dark:border-[#24415E] text-[#1E3A54] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42] transition-colors whitespace-nowrap"
              >
                3D City Compare
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Interactive 3D Air Quality Variation Skyline */}
      <AirQuality3DVisualizer
        series={series3D}
        scale={scale}
        darkMode={darkMode}
        lowBandwidth={lowBandwidth}
        title={`3D Air Quality Variation — ${snapshot.location.name} (Next 24 Hours)`}
        subtitle="Orbit and inspect hourly 3D columns colored from Good (Green) to Severe (Red) relative to the green safe-air threshold plane."
      />

      {/* Best Time to Go Out Strip */}
      <section aria-labelledby="best-windows-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="best-windows-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
            {simpleLanguage ? 'Best Times Today' : 'Best & Worst Time Windows Today'}
          </h2>
          <span className="text-xs text-[#536D88] dark:text-[#96B3CE]">Computed from live 24h hourly forecast</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {decision.windows.map((win) => (
            <div
              key={win.activity}
              className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#536D88] dark:text-[#96B3CE]">
                  <span className="font-semibold text-[#122233] dark:text-[#EAF3FC]">{win.label}</span>
                  <Clock className="w-3.5 h-3.5 shrink-0 text-[#4C9BE0]" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold font-mono tabular-nums text-[#2F5578] dark:text-[#A9CCEE] mt-2">
                  {win.bestWindow}
                </p>
                <p
                  className={`text-xs font-medium mt-0.5 ${
                    win.status === 'recommended'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : win.status === 'caution'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {statusText(win.status)}
                  {win.bestAvgAqi !== null ? ` · Avg US AQI ${win.bestAvgAqi}` : ''}
                </p>
              </div>
              <p className="text-xs text-[#4B6682] dark:text-[#B8D2EC] leading-relaxed pt-2 border-t border-[#E5EFF8] dark:border-[#1A2F45]">
                {win.guidance}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Hourly Forecast 2D Chart + Screen-Reader Data Table */}
      <ForecastChart hourly={snapshot.hourly} scale={scale} lowBandwidth={lowBandwidth} />

      {/* Why Smog Is Trapped (Meteorological Dispersion) + Pollutant Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section
          aria-labelledby="dispersion-heading"
          className="lg:col-span-6 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="dispersion-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
              {simpleLanguage ? 'Why the Air Feels Like This' : 'Weather & Smog Dispersion Factors'}
            </h2>
            <span className="text-xs font-medium text-[#536D88] dark:text-[#96B3CE]">
              Inversion risk:{' '}
              <strong className="capitalize text-[#122233] dark:text-[#EAF3FC]">
                {snapshot.weather.inversionRisk}
              </strong>
            </span>
          </div>

          <p className="text-sm text-[#2C445D] dark:text-[#C5DAEE] leading-relaxed">
            {snapshot.weather.dispersionSummary}
          </p>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E5EFF8] dark:border-[#1A2F45] text-xs">
            <div>
              <dt className="flex items-center gap-1 text-[#536D88] dark:text-[#96B3CE]">
                <Wind className="w-3.5 h-3.5 text-[#4C9BE0]" aria-hidden="true" /> Wind
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
                {snapshot.weather.windSpeedKmh !== null ? `${snapshot.weather.windSpeedKmh} km/h` : '—'}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-[#536D88] dark:text-[#96B3CE]">
                <Layers className="w-3.5 h-3.5 text-[#4C9BE0]" aria-hidden="true" /> Mixing Layer
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
                {snapshot.weather.boundaryLayerHeightM !== null ? `${snapshot.weather.boundaryLayerHeightM} m` : '—'}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-[#536D88] dark:text-[#96B3CE]">
                <Thermometer className="w-3.5 h-3.5 text-[#4C9BE0]" aria-hidden="true" /> Temp / RH
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
                {snapshot.weather.temperatureC !== null ? `${snapshot.weather.temperatureC}°C` : '—'} /{' '}
                {snapshot.weather.humidityPct !== null ? `${Math.round(snapshot.weather.humidityPct)}%` : '—'}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-[#536D88] dark:text-[#96B3CE]">
                <Eye className="w-3.5 h-3.5 text-[#4C9BE0]" aria-hidden="true" /> Visibility
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
                {snapshot.weather.visibilityM !== null ? `${(snapshot.weather.visibilityM / 1000).toFixed(1)} km` : '—'}
              </dd>
            </div>
          </dl>

          {(snapshot.provenance.fireHotspotsNotice || snapshot.provenance.groundStationSummary || snapshot.provenance.pollenNote) && (
            <div className="pt-3 border-t border-[#E5EFF8] dark:border-[#1A2F45] space-y-1.5 text-xs text-[#536D88] dark:text-[#96B3CE]">
              {snapshot.provenance.groundStationSummary && (
                <p>Ground monitor: {snapshot.provenance.groundStationSummary}</p>
              )}
              {snapshot.provenance.fireHotspotsNotice && (
                <p className="flex items-start gap-1.5">
                  <Flame className="w-3.5 h-3.5 mt-0.5 shrink-0 text-orange-600 dark:text-orange-400" aria-hidden="true" />
                  <span>{snapshot.provenance.fireHotspotsNotice}</span>
                </p>
              )}
              {snapshot.provenance.pollenNote && (
                <p className="flex items-start gap-1.5">
                  <Droplets className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#4C9BE0]" aria-hidden="true" />
                  <span>{snapshot.provenance.pollenNote}</span>
                </p>
              )}
            </div>
          )}
        </section>

        {/* Pollutant Breakdown Table with WHO 2021 Guidelines */}
        <section
          aria-labelledby="pollutants-heading"
          className="lg:col-span-6 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="pollutants-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Pollutants vs. WHO 2021 Guidelines
            </h2>
            {snapshot.current.uvIndex !== null && (
              <span className="text-xs font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE]">
                UV Index {snapshot.current.uvIndex} · Dust {snapshot.current.dustUgM3 ?? '—'} µg/m³
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#D8E6F3] dark:border-[#1E354D] text-[#536D88] dark:text-[#96B3CE]">
                  <th scope="col" className="py-2 pr-3 font-medium">Pollutant</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">Current</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">WHO 2021 Limit</th>
                  <th scope="col" className="py-2 pl-3 font-medium text-right">Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EFF8] dark:divide-[#1A2F45]">
                {snapshot.current.pollutants.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-[#536D88] dark:text-[#96B3CE]">
                      Pollutant readings unavailable while offline.
                    </td>
                  </tr>
                ) : (
                  snapshot.current.pollutants.map((p) => (
                    <tr key={p.key} className="hover:bg-[#F4F8FC] dark:hover:bg-[#14273C]/50">
                      <td className="py-2.5 pr-3 font-medium text-[#122233] dark:text-[#EAF3FC]">{p.label}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#122233] dark:text-[#EAF3FC]">
                        {p.value !== null ? `${p.value} ${p.unit}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE]">
                        {p.who2021Guideline !== null ? `${p.who2021Guideline} ${p.unit}` : '—'}
                      </td>
                      <td
                        className={`py-2.5 pl-3 text-right font-mono tabular-nums font-semibold ${
                          p.whoRatio !== null && p.whoRatio > 3
                            ? 'text-rose-600 dark:text-rose-400'
                            : p.whoRatio !== null && p.whoRatio > 1
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {p.whoRatio !== null ? `${p.whoRatio}×` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Permanent health disclaimer */}
      <p className="text-xs text-[#536D88] dark:text-[#96B3CE] leading-relaxed">
        {decision.healthDisclaimer}
      </p>
    </div>
  );
};
