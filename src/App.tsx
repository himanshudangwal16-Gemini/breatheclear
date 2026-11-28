/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  CalendarClock,
  FileText,
  GitCompare,
  Home,
  Leaf,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROFILE,
  type AqiScale,
  type FullAssessmentResponse,
  type GeoLocation,
  type UserProfile,
} from './types/airQuality';
import { DashboardView } from './components/DashboardView';
import { DailyPlanView } from './components/DailyPlanView';
import { CleanHomeView } from './components/CleanHomeView';
import { GreenerChoicesView } from './components/GreenerChoicesView';
import { GeminiChatbot } from './components/GeminiChatbot';
import { CompareTrendsView } from './components/CompareTrendsView';
import { AlertsCommunityView } from './components/AlertsCommunityView';
import { LocationPickerModal } from './components/LocationPickerModal';
import { ProfileDrawer } from './components/ProfileDrawer';

export const BRAND_LOGO_SRC = '/assets/aistudio/breatheclear-animated-mark_a2ba7eed.svg';

type NavTab =
  | 'dashboard'
  | 'plan'
  | 'home'
  | 'greener'
  | 'compare'
  | 'alerts'
  | 'community';

const DEFAULT_LOCATION: GeoLocation = {
  name: 'New Delhi',
  admin1: 'Delhi NCR',
  country: 'India',
  countryCode: 'IN',
  latitude: 28.6139,
  longitude: 77.209,
  timezone: 'Asia/Kolkata',
};

const STORAGE_KEYS = {
  profile: 'breatheclear_profile_v1',
  location: 'breatheclear_location_v1',
  scale: 'breatheclear_scale_v1',
  theme: 'breatheclear_theme_v1',
  simple: 'breatheclear_simple_v1',
  lowBw: 'breatheclear_lowbw_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [location, setLocation] = useState<GeoLocation>(() => readStorage(STORAGE_KEYS.location, DEFAULT_LOCATION));
  const [profile, setProfile] = useState<UserProfile>(() => readStorage(STORAGE_KEYS.profile, DEFAULT_PROFILE));
  const [scale, setScale] = useState<AqiScale>(() => readStorage(STORAGE_KEYS.scale, 'us_epa'));
  const [darkMode, setDarkMode] = useState<boolean>(() => readStorage(STORAGE_KEYS.theme, false));
  const [simpleLanguage, setSimpleLanguage] = useState<boolean>(() => readStorage(STORAGE_KEYS.simple, false));
  const [lowBandwidth, setLowBandwidth] = useState<boolean>(() => readStorage(STORAGE_KEYS.lowBw, false));

  const [assessment, setAssessment] = useState<FullAssessmentResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string>('');

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, JSON.stringify(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist user preferences locally only
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
      localStorage.setItem(STORAGE_KEYS.location, JSON.stringify(location));
      localStorage.setItem(STORAGE_KEYS.scale, JSON.stringify(scale));
      localStorage.setItem(STORAGE_KEYS.simple, JSON.stringify(simpleLanguage));
      localStorage.setItem(STORAGE_KEYS.lowBw, JSON.stringify(lowBandwidth));
    } catch {
      // ignore
    }
  }, [profile, location, scale, simpleLanguage, lowBandwidth]);

  const loadAssessment = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ location, profile }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not retrieve air quality data.');
      }
      setAssessment(data as FullAssessmentResponse);
      setStatusNotice(
        `Air quality updated for ${data.snapshot.location.name}: US AQI ${data.snapshot.current.usAqi ?? 'unavailable'}, household risk ${data.decision.riskLabel}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load air quality data. If the service is waking up from a cold start, please retry in a few seconds.',
      );
    } finally {
      setLoading(false);
    }
  }, [location, profile]);

  useEffect(() => {
    loadAssessment();
  }, [loadAssessment]);

  const handleDeleteAllData = () => {
    try {
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
      localStorage.removeItem('breatheclear_home_checks');
      sessionStorage.removeItem('breatheclear_gemini_chat_v1');
    } catch {
      // ignore
    }
    setProfile(DEFAULT_PROFILE);
    setLocation(DEFAULT_LOCATION);
    setScale('us_epa');
    setSimpleLanguage(false);
    setLowBandwidth(false);
    setProfileOpen(false);
    setStatusNotice('All locally stored preferences and profile settings were deleted.');
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'plan', label: 'My Daily Plan', icon: CalendarClock },
    { id: 'home', label: 'Clean My Home', icon: Home },
    { id: 'greener', label: 'Greener Choices', icon: Leaf },
    { id: 'compare', label: 'Compare & Trends', icon: GitCompare },
    { id: 'alerts', label: 'Family Alerts', icon: Bell },
    { id: 'community', label: 'Community Advisory', icon: FileText },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-[#F4F8FC] dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC] flex">
      {/* WCAG Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#2F5578] focus:text-white focus:rounded-md"
      >
        Skip to main content
      </a>

      {/* ARIA live region for screen-reader status announcements */}
      <div className="sr-only" role="status" aria-live="polite">
        {statusNotice}
      </div>

      {/* Sidebar Navigation — themed to BreatheClear logo blues (#A9CCEE / #4C9BE0 / #2F5578) */}
      <aside
        aria-label="Primary navigation"
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-[#0F1D2D] border-r border-[#D8E6F3] dark:border-[#1E354D] flex flex-col justify-between transition-transform lg:translate-x-0 lg:static lg:shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between gap-2">
            <a
              href="#dashboard"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('dashboard');
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#1E3A54] dark:text-[#EAF3FC] whitespace-nowrap"
            >
              <img
                src={BRAND_LOGO_SRC}
                alt=""
                aria-hidden="true"
                className="w-9 h-9 shrink-0 rounded-lg bg-[#0F1D2D] p-1"
              />
              <span>BreatheClear</span>
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-2 rounded-md text-[#536D88] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#E6F1FC] dark:bg-[#19324D] text-[#1E3A54] dark:text-[#A9CCEE]'
                      : 'text-[#4B6682] dark:text-[#8CA9C6] hover:bg-[#F0F6FC] dark:hover:bg-[#14273C] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-[#2F5578] dark:text-[#4C9BE0]' : 'text-[#6A86A3] dark:text-[#6E8DAB]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Accessibility & Reading Modes */}
        <div className="p-4 border-t border-[#D8E6F3] dark:border-[#1E354D] space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#536D88] dark:text-[#96B3CE]">Appearance</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#C7DCF0] dark:border-[#24415E] text-[#1E3A54] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42] whitespace-nowrap transition-colors"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" aria-hidden="true" />}
              {darkMode ? 'Light' : 'Dark'}
            </button>
          </div>
          <label className="flex items-center justify-between cursor-pointer text-[#536D88] dark:text-[#96B3CE] py-1">
            <span>Simple Language</span>
            <input
              type="checkbox"
              checked={simpleLanguage}
              onChange={(e) => setSimpleLanguage(e.target.checked)}
              className="w-4 h-4 accent-[#2F5578] dark:accent-[#4C9BE0]"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer text-[#536D88] dark:text-[#96B3CE] py-1">
            <span>Low-Bandwidth Mode</span>
            <input
              type="checkbox"
              checked={lowBandwidth}
              onChange={(e) => setLowBandwidth(e.target.checked)}
              className="w-4 h-4 accent-[#2F5578] dark:accent-[#4C9BE0]"
            />
          </label>
        </div>
      </aside>

      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#09131E]/60 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Bar (Breadcrumb + Location Selector + Single Primary Action) */}
        <header className="no-print sticky top-0 z-20 h-16 bg-white/95 dark:bg-[#0F1D2D]/95 border-b border-[#D8E6F3] dark:border-[#1E354D] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md text-[#2F5578] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <button
                type="button"
                onClick={() => setLocationModalOpen(true)}
                className="inline-flex items-center gap-1.5 font-semibold text-[#122233] dark:text-[#EAF3FC] hover:text-[#2F5578] dark:hover:text-[#A9CCEE] transition-colors truncate max-w-[200px] sm:max-w-[280px]"
                title="Change city or coordinates"
              >
                <MapPin className="w-4 h-4 text-[#4C9BE0] shrink-0" aria-hidden="true" />
                <span className="truncate">{location.name}</span>
              </button>
              <span className="text-[#BDD5EC] dark:text-[#294868] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-[#536D88] dark:text-[#96B3CE] hidden sm:inline whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Household Profile
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main id="main-content" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {loading && !assessment ? (
            <div className="space-y-6" aria-busy="true" aria-live="polite">
              <p className="text-sm text-[#536D88] dark:text-[#96B3CE]">
                Fetching live air quality and meteorological dispersion for {location.name}...
              </p>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 h-56 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] animate-pulse" />
                <div className="lg:col-span-5 h-56 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] animate-pulse" />
              </div>
              <div className="h-96 rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] animate-pulse" />
            </div>
          ) : error && !assessment ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#0F1D2D] p-6 space-y-3"
            >
              <h1 className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">
                Unable to reach air-quality service
              </h1>
              <p className="text-sm text-[#536D88] dark:text-[#96B3CE]">{error}</p>
              <button
                type="button"
                onClick={loadAssessment}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry Connection
              </button>
            </div>
          ) : assessment ? (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  snapshot={assessment.snapshot}
                  decision={assessment.decision}
                  scale={scale}
                  onScaleChange={setScale}
                  darkMode={darkMode}
                  simpleLanguage={simpleLanguage}
                  lowBandwidth={lowBandwidth}
                  onOpenProfile={() => setProfileOpen(true)}
                  onNavigate={(tab) => setActiveTab(tab as NavTab)}
                />
              )}
              {activeTab === 'plan' && (
                <DailyPlanView
                  snapshot={assessment.snapshot}
                  decision={assessment.decision}
                  profile={profile}
                  onLanguageChange={(language) => setProfile((p) => ({ ...p, language }))}
                />
              )}
              {activeTab === 'home' && (
                <CleanHomeView
                  decision={assessment.decision}
                  roomAreaSqm={profile.roomAreaSqm}
                  onUpdateRoomArea={(roomAreaSqm) => setProfile((p) => ({ ...p, roomAreaSqm }))}
                />
              )}
              {activeTab === 'greener' && (
                <GreenerChoicesView
                  decision={assessment.decision}
                  profile={profile}
                  onUpdateProfile={setProfile}
                />
              )}
              {activeTab === 'compare' && (
                <CompareTrendsView
                  primaryLocation={location}
                  scale={scale}
                  darkMode={darkMode}
                  lowBandwidth={lowBandwidth}
                />
              )}
              {activeTab === 'alerts' && (
                <AlertsCommunityView
                  mode="alerts"
                  snapshot={assessment.snapshot}
                  decision={assessment.decision}
                />
              )}
              {activeTab === 'community' && (
                <AlertsCommunityView
                  mode="community"
                  snapshot={assessment.snapshot}
                  decision={assessment.decision}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      <LocationPickerModal
        open={locationModalOpen}
        onClose={() => setLocationModalOpen(false)}
        onSelect={(loc) => setLocation(loc)}
      />

      <ProfileDrawer
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        profile={profile}
        onChange={setProfile}
        onDeleteAllData={handleDeleteAllData}
      />

      {assessment && (
        <GeminiChatbot
          snapshot={assessment.snapshot}
          decision={assessment.decision}
          profile={profile}
          onLanguageChange={(language) => setProfile((p) => ({ ...p, language }))}
        />
      )}
    </div>
  );
}
