import React, { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, X } from 'lucide-react';
import type { AirQualitySnapshot, AqiScale, GeoLocation } from '../types/airQuality';
import { getSeverityStyles, SeverityIcon } from '../lib/aqiVisuals';
import { LocationPickerModal } from './LocationPickerModal';
import { AirQuality3DVisualizer } from './AirQuality3DVisualizer';

interface CompareTrendsViewProps {
  primaryLocation: GeoLocation;
  scale: AqiScale;
  darkMode: boolean;
  lowBandwidth: boolean;
}

const DEFAULT_PEERS: GeoLocation[] = [
  { name: 'Lahore', admin1: 'Punjab', country: 'Pakistan', countryCode: 'PK', latitude: 31.5204, longitude: 74.3587, timezone: 'Asia/Karachi' },
  { name: 'London', admin1: 'Greater London', country: 'United Kingdom', countryCode: 'GB', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London' },
];

export const CompareTrendsView: React.FC<CompareTrendsViewProps> = ({
  primaryLocation,
  scale,
  darkMode,
  lowBandwidth,
}) => {
  const [locations, setLocations] = useState<GeoLocation[]>(() => {
    const others = DEFAULT_PEERS.filter((p) => p.name !== primaryLocation.name).slice(0, 2);
    return [primaryLocation, ...others];
  });
  const [snapshots, setSnapshots] = useState<AirQualitySnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const loadComparison = async (locs: GeoLocation[]) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locations: locs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not compare cities.');
      setSnapshots(data.snapshots ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison request failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComparison(locations);
  }, [locations]);

  const series3D = useMemo(
    () =>
      snapshots.map((snap) => ({
        name: snap.location.name,
        country: snap.location.country,
        hourly: snap.hourly,
      })),
    [snapshots],
  );

  const addLocation = (loc: GeoLocation) => {
    if (locations.length >= 3) return;
    if (locations.some((l) => l.latitude === loc.latitude && l.longitude === loc.longitude)) return;
    setLocations((prev) => [...prev, loc]);
  };

  const removeLocation = (idx: number) => {
    if (locations.length <= 1) return;
    setLocations((prev) => prev.filter((_, i) => i !== idx));
  };

  const avg24hAqi = (snap: AirQualitySnapshot): number | null => {
    const vals = snap.hourly
      .slice(0, 24)
      .map((h) => (scale === 'india_naqi' ? h.indiaNaqi : scale === 'eu_eaqi' ? h.euAqi : h.usAqi))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  };

  const peak24hAqi = (snap: AirQualitySnapshot): number | null => {
    const vals = snap.hourly
      .slice(0, 24)
      .map((h) => (scale === 'india_naqi' ? h.indiaNaqi : scale === 'eu_eaqi' ? h.euAqi : h.usAqi))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Math.max(...vals);
  };

  const min24hAqi = (snap: AirQualitySnapshot): number | null => {
    const vals = snap.hourly
      .slice(0, 24)
      .map((h) => (scale === 'india_naqi' ? h.indiaNaqi : scale === 'eu_eaqi' ? h.euAqi : h.usAqi))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Math.min(...vals);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#122233] dark:text-[#EAF3FC]">Compare Cities & 3D Air Quality Trends</h1>
          <p className="text-sm text-[#536D88] dark:text-[#96B3CE] mt-1">
            Compare live color-coded AQI scores, PM2.5 WHO multiples, and 24-hour 3D skyline variations across up to 3 global cities.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {locations.length < 3 && (
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add City ({locations.length}/3)
            </button>
          )}
          <button
            type="button"
            onClick={() => loadComparison(locations)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#C7DCF0] dark:border-[#24415E] text-[#1E3A54] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="text-sm text-rose-700 dark:text-rose-400">
          {error}
        </div>
      )}

      {/* Multi-City 3D Comparison Arena */}
      {series3D.length > 0 && (
        <AirQuality3DVisualizer
          series={series3D}
          scale={scale}
          darkMode={darkMode}
          lowBandwidth={lowBandwidth}
          title="3D Multi-City Air Quality Comparison"
          subtitle="Each row represents one city's 24-hour variation side-by-side. Orbit 360° or click any column to compare good (green) vs. unhealthy (orange/red) peaks."
        />
      )}

      {/* Side-by-side color-coded city cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {loading && snapshots.length === 0
          ? locations.map((loc) => (
              <div
                key={loc.name}
                className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 h-56 animate-pulse"
              />
            ))
          : snapshots.map((snap, idx) => {
              const rating = snap.current.scales[scale];
              const style = getSeverityStyles(rating.colorToken);
              const pm25 = snap.current.pollutants.find((p) => p.key === 'pm2_5');
              return (
                <article
                  key={`${snap.location.latitude}-${snap.location.longitude}`}
                  className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 flex flex-col justify-between gap-4"
                  style={{
                    backgroundImage: `radial-gradient(circle at 18% 30%, ${style.glowCss}, transparent 65%)`,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
                        {snap.location.name}
                      </h2>
                      <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">{snap.location.country}</p>
                    </div>
                    {locations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLocation(idx)}
                        aria-label={`Remove ${snap.location.name} from comparison`}
                        className="p-1.5 rounded text-[#536D88] hover:text-[#122233] dark:hover:text-[#EAF3FC] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div>
                    <p className={`text-4xl font-bold font-mono tabular-nums ${style.scoreText}`}>
                      {rating.value ?? '—'}
                    </p>
                    <div className={`inline-flex items-center gap-1.5 text-sm font-semibold mt-1 ${style.text}`}>
                      <SeverityIcon name={rating.iconName} className="w-4 h-4" />
                      <span>{rating.category}</span>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-y-2 gap-x-3 pt-3 border-t border-[#E5EFF8] dark:border-[#1A2F45] text-xs">
                    <div>
                      <dt className="text-[#536D88] dark:text-[#96B3CE]">PM2.5</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#122233] dark:text-[#EAF3FC]">
                        {pm25?.value !== null && pm25?.value !== undefined ? `${pm25.value} µg/m³` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#536D88] dark:text-[#96B3CE]">WHO Multiple</dt>
                      <dd className="font-mono tabular-nums font-semibold text-[#122233] dark:text-[#EAF3FC]">
                        {pm25?.whoRatio !== null && pm25?.whoRatio !== undefined ? `${pm25.whoRatio}×` : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#536D88] dark:text-[#96B3CE]">24h Range</dt>
                      <dd className="font-mono tabular-nums text-[#2C445D] dark:text-[#C5DAEE]">
                        {min24hAqi(snap) ?? '—'} – {peak24hAqi(snap) ?? '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#536D88] dark:text-[#96B3CE]">Inversion / Wind</dt>
                      <dd className="font-mono tabular-nums text-[#2C445D] dark:text-[#C5DAEE] capitalize">
                        {snap.weather.inversionRisk} · {snap.weather.windSpeedKmh ?? '—'} km/h
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
      </div>

      {/* Comparative Summary Table */}
      {snapshots.length > 0 && (
        <section
          aria-labelledby="compare-table-heading"
          className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 space-y-3"
        >
          <h2 id="compare-table-heading" className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
            24-Hour Pattern & Dispersion Matrix
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#D8E6F3] dark:border-[#1E354D] text-[#536D88] dark:text-[#96B3CE]">
                  <th scope="col" className="py-2 pr-3 font-medium">City</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">Now</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">24h Avg</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">24h Low</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">24h Peak</th>
                  <th scope="col" className="py-2 px-3 font-medium text-right">Mixing Layer</th>
                  <th scope="col" className="py-2 pl-3 font-medium">Dominant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EFF8] dark:divide-[#1A2F45] font-mono tabular-nums">
                {snapshots.map((snap) => {
                  const rating = snap.current.scales[scale];
                  const style = getSeverityStyles(rating.colorToken);
                  return (
                    <tr key={`${snap.location.name}-row`} className="hover:bg-[#F4F8FC] dark:hover:bg-[#14273C]/50">
                      <td className="py-2.5 pr-3 font-sans font-medium text-[#122233] dark:text-[#EAF3FC]">
                        {snap.location.name}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold ${style.scoreText}`}>
                        {rating.value ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                        {avg24hAqi(snap) ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-700 dark:text-emerald-400">
                        {min24hAqi(snap) ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-rose-700 dark:text-rose-400">
                        {peak24hAqi(snap) ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#2C445D] dark:text-[#C5DAEE]">
                        {snap.weather.boundaryLayerHeightM !== null ? `${snap.weather.boundaryLayerHeightM} m` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-sans text-[#2C445D] dark:text-[#C5DAEE]">
                        {snap.current.dominantPollutant}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <LocationPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={addLocation}
        title="Add a City to Compare"
      />
    </div>
  );
};
