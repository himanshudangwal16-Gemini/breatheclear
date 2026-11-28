import React, { useEffect, useState } from 'react';
import { Compass, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { useDialogA11y } from '../lib/useDialogA11y';
import type { GeoLocation } from '../types/airQuality';

interface LocationPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (loc: GeoLocation) => void;
  title?: string;
}

const QUICK_CITIES: GeoLocation[] = [
  { name: 'New Delhi', admin1: 'Delhi NCR', country: 'India', countryCode: 'IN', latitude: 28.6139, longitude: 77.209, timezone: 'Asia/Kolkata' },
  { name: 'Lahore', admin1: 'Punjab', country: 'Pakistan', countryCode: 'PK', latitude: 31.5204, longitude: 74.3587, timezone: 'Asia/Karachi' },
  { name: 'Kathmandu', admin1: 'Bagmati', country: 'Nepal', countryCode: 'NP', latitude: 27.7172, longitude: 85.324, timezone: 'Asia/Kathmandu' },
  { name: 'Beijing', admin1: 'Beijing', country: 'China', countryCode: 'CN', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' },
  { name: 'Los Angeles', admin1: 'California', country: 'United States', countryCode: 'US', latitude: 34.0522, longitude: -118.2437, timezone: 'America/Los_Angeles' },
  { name: 'London', admin1: 'Greater London', country: 'United Kingdom', countryCode: 'GB', latitude: 51.5072, longitude: -0.1276, timezone: 'Europe/London' },
];

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  open,
  onClose,
  onSelect,
  title = 'Choose Any Location on Earth',
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeoLocation[]>(QUICK_CITIES);
  const [searching, setSearching] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [manualName, setManualName] = useState('');

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(QUICK_CITIES);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        setResults(Array.isArray(data.results) ? data.results : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query, open]);

  const dialogRef = useDialogA11y<HTMLDivElement>(open, onClose);

  if (!open) return null;

  const handleBrowserGeolocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onSelect({
          name: 'Current Location',
          country: `${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°`,
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
          timezone: 'auto',
        });
        onClose();
      },
      () => {
        setGeoError('Location permission was declined or unavailable. Search by city name or enter coordinates below.');
      },
      { timeout: 8000 },
    );
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setGeoError(null);
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      setGeoError('Enter valid coordinates: latitude between -90 and 90, longitude between -180 and 180.');
      return;
    }
    onSelect({
      name: manualName.trim() || `Coordinates (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
      country: 'Custom Coordinates',
      latitude: Number(lat.toFixed(4)),
      longitude: Number(lon.toFixed(4)),
      timezone: 'auto',
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#07101A]/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      ref={dialogRef}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#D8E6F3] dark:border-[#1E354D]">
          <h2 id="location-modal-title" className="text-base font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location picker"
            className="p-2 rounded-md text-[#506A84] dark:text-[#93B3D1] hover:text-[#122233] dark:hover:text-[#EAF3FC] hover:bg-[#E7F1FA] dark:hover:bg-[#16293E]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          <div className="space-y-3">
            <label htmlFor="city-search-input" className="block text-xs font-medium text-[#2F5578] dark:text-[#A9CCEE]">
              Search city, town, or postal area (Open-Meteo Global Geocoding)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6E8BA8] dark:text-[#7DA0C2] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="city-search-input"
                  data-autofocus
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g., Delhi, Lahore, Kathmandu, Phoenix, Warsaw..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC] placeholder:text-[#6E8BA8] dark:placeholder:text-[#6A8AAC]"
                />
              </div>
              <button
                type="button"
                onClick={handleBrowserGeolocation}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-md border border-[#C3D8EC] dark:border-[#2A4766] text-[#1E3A54] dark:text-[#D5E6F6] hover:bg-[#E7F1FA] dark:hover:bg-[#16293E] whitespace-nowrap shrink-0"
              >
                <LocateFixed className="w-4 h-4 text-[#3778B5] dark:text-[#6EB2EC]" aria-hidden="true" />
                Use GPS
              </button>
            </div>
          </div>

          {geoError && (
            <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
              {geoError}
            </p>
          )}

          <div>
            <p className="text-xs font-medium text-[#506A84] dark:text-[#93B3D1] mb-2">
              {searching
                ? 'Searching global locations...'
                : query.trim().length >= 2
                  ? `Matching places (${results.length})`
                  : 'Smog-affected & reference cities'}
            </p>
            <div className="divide-y divide-[#E7F1FA] dark:divide-[#182C42] border border-[#D8E6F3] dark:border-[#1E354D] rounded-lg overflow-hidden">
              {results.length === 0 ? (
                <div className="p-4 text-xs text-[#506A84] dark:text-[#93B3D1]">
                  No matching locations found. Try a nearby major city or enter coordinates below.
                </div>
              ) : (
                results.map((loc) => (
                  <button
                    key={`${loc.name}-${loc.latitude}-${loc.longitude}`}
                    type="button"
                    onClick={() => {
                      onSelect(loc);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-[#F4F8FC] dark:hover:bg-[#16293E]/70 transition-colors"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <MapPin className="w-4 h-4 text-[#3778B5] dark:text-[#6EB2EC] shrink-0" aria-hidden="true" />
                      <span className="truncate text-sm font-medium text-[#122233] dark:text-[#EAF3FC]">
                        {loc.name}
                        {loc.admin1 ? `, ${loc.admin1}` : ''}
                      </span>
                    </span>
                    <span className="text-xs text-[#506A84] dark:text-[#93B3D1] font-mono tabular-nums whitespace-nowrap ml-3">
                      {loc.country}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="pt-4 border-t border-[#D8E6F3] dark:border-[#1E354D] space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#2F5578] dark:text-[#A9CCEE]">
              <Compass className="w-3.5 h-3.5 text-[#3778B5] dark:text-[#6EB2EC]" aria-hidden="true" />
              <span>Or enter manual coordinates (latitude / longitude)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="number"
                step="any"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                placeholder="Lat (e.g. 28.61)"
                aria-label="Latitude"
                className="px-3 py-2 text-xs font-mono rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
              />
              <input
                type="number"
                step="any"
                value={manualLon}
                onChange={(e) => setManualLon(e.target.value)}
                placeholder="Lon (e.g. 77.20)"
                aria-label="Longitude"
                className="px-3 py-2 text-xs font-mono rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
              />
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Label (optional)"
                aria-label="Optional location label"
                className="px-3 py-2 text-xs rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#2F5578] text-white hover:bg-[#234361] dark:bg-[#4C9BE0] dark:text-[#09131E] dark:hover:bg-[#6EB2EC] transition-colors"
            >
              Load Coordinates
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
