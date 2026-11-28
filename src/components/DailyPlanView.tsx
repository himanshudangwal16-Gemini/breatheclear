import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Sparkles, Sun, Sunrise, Sunset } from 'lucide-react';
import type {
  AirQualitySnapshot,
  DailyPlanAiResponse,
  DecisionEngineOutput,
  UserProfile,
} from '../types/airQuality';
import { SafeMarkdown } from '../lib/aqiVisuals';

interface DailyPlanViewProps {
  snapshot: AirQualitySnapshot;
  decision: DecisionEngineOutput;
  profile: UserProfile;
  onLanguageChange: (language: string) => void;
}

const LANGUAGES = ['English', 'Hindi', 'Urdu', 'Nepali', 'Mandarin Chinese', 'Spanish', 'French'];

export const DailyPlanView: React.FC<DailyPlanViewProps> = ({
  snapshot,
  decision,
  profile,
  onLanguageChange,
}) => {
  const [aiPlan, setAiPlan] = useState<DailyPlanAiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAiPlan = useCallback(
    async (lang: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            location: snapshot.location,
            profile,
            language: lang,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not generate daily plan.');
        }
        setAiPlan(data as DailyPlanAiResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach daily plan generator.');
      } finally {
        setLoading(false);
      }
    },
    [snapshot.location, profile],
  );

  useEffect(() => {
    fetchAiPlan(profile.language);
  }, [fetchAiPlan, profile.language, decision.riskTier]);

  const periodIcon = (period: 'morning' | 'afternoon' | 'evening') => {
    if (period === 'morning') return <Sunrise className="w-4 h-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
    if (period === 'afternoon') return <Sun className="w-4 h-4 text-[#4C9BE0]" aria-hidden="true" />;
    return <Sunset className="w-4 h-4 text-[#2F5578] dark:text-[#A9CCEE]" aria-hidden="true" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#122233] dark:text-[#EAF3FC]">My Daily Plan</h1>
          <p className="text-sm text-[#536D88] dark:text-[#96B3CE] mt-1">
            Morning, afternoon, and evening actions grounded in {snapshot.location.name}’s hourly forecast and your household profile.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="plan-language-select" className="text-xs text-[#536D88] dark:text-[#96B3CE]">
            Language
          </label>
          <select
            id="plan-language-select"
            value={profile.language}
            onChange={(e) => onLanguageChange(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-[#C7DCF0] dark:border-[#24415E] bg-white dark:bg-[#0F1D2D] text-[#122233] dark:text-[#EAF3FC]"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => fetchAiPlan(profile.language)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#C7DCF0] dark:border-[#24415E] text-[#1E3A54] dark:text-[#A9CCEE] hover:bg-[#EAF3FC] dark:hover:bg-[#172B42] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Brief
          </button>
        </div>
      </div>

      {/* Plain-Language Grounded AI Summary */}
      <section
        aria-labelledby="ai-brief-heading"
        className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5EFF8] dark:border-[#1A2F45]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4C9BE0]" aria-hidden="true" />
            <h2 id="ai-brief-heading" className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Plain-Language Personalized Brief ({profile.language})
            </h2>
          </div>
          {aiPlan && (
            <span className="text-xs text-[#536D88] dark:text-[#96B3CE]">
              {aiPlan.mode === 'gemini' ? 'Grounded Gemini synthesis' : 'Deterministic demo mode (no API key required)'}
              {aiPlan.cached ? ' · Cached' : ''}
            </span>
          )}
        </div>

        {loading && (
          <div className="space-y-2.5 animate-pulse" aria-live="polite" aria-busy="true">
            <div className="h-4 bg-[#E6F1FC] dark:bg-[#19324D] rounded w-1/3" />
            <div className="h-3.5 bg-[#F0F6FC] dark:bg-[#14273C] rounded w-full" />
            <div className="h-3.5 bg-[#F0F6FC] dark:bg-[#14273C] rounded w-5/6" />
            <div className="h-3.5 bg-[#F0F6FC] dark:bg-[#14273C] rounded w-2/3" />
          </div>
        )}

        {error && (
          <div role="alert" className="text-sm text-rose-700 dark:text-rose-400">
            {error}
          </div>
        )}

        {!loading && !error && aiPlan && <SafeMarkdown content={aiPlan.planMarkdown} />}
      </section>

      {/* Deterministic Morning / Afternoon / Evening Blocks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {decision.dailyRoutine.map((block) => (
          <section
            key={block.period}
            className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5EFF8] dark:border-[#1A2F45]">
              <div className="flex items-center gap-2">
                {periodIcon(block.period)}
                <div>
                  <h3 className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">{block.title}</h3>
                  <p className="text-xs text-[#536D88] dark:text-[#96B3CE] font-mono tabular-nums">{block.timeRange}</p>
                </div>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE] whitespace-nowrap">
                Est. AQI {block.expectedAqi ?? '—'}
              </span>
            </div>

            <ul className="space-y-2.5 text-sm text-[#2C445D] dark:text-[#C5DAEE] leading-relaxed">
              {block.actions.map((action, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-[#4C9BE0] font-semibold select-none" aria-hidden="true">
                    {idx + 1}.
                  </span>
                  <span>{action}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};
