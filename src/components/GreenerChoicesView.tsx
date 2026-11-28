import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Leaf } from 'lucide-react';
import type { CommuteMode, DecisionEngineOutput, UserProfile } from '../types/airQuality';

interface GreenerChoicesViewProps {
  decision: DecisionEngineOutput;
  profile: UserProfile;
  onUpdateProfile: (next: UserProfile) => void;
}

export const GreenerChoicesView: React.FC<GreenerChoicesViewProps> = ({
  decision,
  profile,
  onUpdateProfile,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(decision.impactAlternatives[0]?.id ?? null);

  const totalWeeklyCo2 = Number(
    decision.impactAlternatives
      .slice(0, 3)
      .reduce((acc, item) => acc + item.weeklyCo2SavedKg, 0)
      .toFixed(1),
  );
  const totalMonthlyCo2 = Number((totalWeeklyCo2 * 4.33).toFixed(1));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#122233] dark:text-[#EAF3FC]">Greener Choices & Direct Impact</h1>
          <p className="text-sm text-[#536D88] dark:text-[#96B3CE] mt-1">
            Quantified weekly CO2 reductions and personal PM2.5 exposure changes tailored to your commute and home fuel. Every formula and assumption is transparent.
          </p>
        </div>
      </div>

      {/* Interactive Quick Simulator */}
      <section
        aria-labelledby="commute-sim-heading"
        className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
      >
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="sim-commute-mode" className="block text-xs font-medium text-[#536D88] dark:text-[#96B3CE] mb-1">
              Current Commute Mode
            </label>
            <select
              id="sim-commute-mode"
              value={profile.commuteMode}
              onChange={(e) => onUpdateProfile({ ...profile, commuteMode: e.target.value as CommuteMode })}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#C7DCF0] dark:border-[#24415E] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC]"
            >
              <option value="car_petrol">Petrol Car (solo)</option>
              <option value="car_diesel">Diesel Car (solo)</option>
              <option value="motorbike">Motorbike / Scooter</option>
              <option value="carpool">Carpool</option>
              <option value="bus">City Bus</option>
              <option value="metro_rail">Metro / Rail</option>
              <option value="ev_car">Electric Car</option>
              <option value="cycle">Bicycle</option>
              <option value="wfh">Work From Home</option>
            </select>
          </div>
          <div>
            <label htmlFor="sim-distance" className="block text-xs font-medium text-[#536D88] dark:text-[#96B3CE] mb-1">
              One-Way Distance ({profile.commuteDistanceKm} km)
            </label>
            <input
              id="sim-distance"
              type="range"
              min={1}
              max={60}
              value={Math.min(60, Math.max(1, profile.commuteDistanceKm))}
              onChange={(e) => onUpdateProfile({ ...profile, commuteDistanceKm: Number(e.target.value) })}
              className="w-full mt-2 accent-[#2F5578] dark:accent-[#4C9BE0]"
            />
          </div>
          <div>
            <label htmlFor="sim-wfh" className="block text-xs font-medium text-[#536D88] dark:text-[#96B3CE] mb-1">
              WFH Days / Week ({profile.workFromHomeDays})
            </label>
            <input
              id="sim-wfh"
              type="range"
              min={0}
              max={5}
              value={profile.workFromHomeDays}
              onChange={(e) => onUpdateProfile({ ...profile, workFromHomeDays: Number(e.target.value) })}
              className="w-full mt-2 accent-[#2F5578] dark:accent-[#4C9BE0]"
            />
          </div>
        </div>

        <div className="lg:col-span-4 lg:border-l lg:border-[#E5EFF8] dark:lg:border-[#1A2F45] lg:pl-5 space-y-1">
          <p id="commute-sim-heading" className="text-xs text-[#536D88] dark:text-[#96B3CE]">
            Combined Top-3 Potential Savings
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            ~{totalWeeklyCo2} kg CO2 / week
          </p>
          <p className="text-xs font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE]">
            ≈ {totalMonthlyCo2} kg CO2 avoided per month
          </p>
        </div>
      </section>

      {/* Quantified Choice Cards */}
      <div className="space-y-4">
        {decision.impactAlternatives.map((alt) => {
          const isOpen = expandedId === alt.id;
          return (
            <article
              key={alt.id}
              className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2 text-xs text-[#536D88] dark:text-[#96B3CE]">
                    <Leaf className="w-3.5 h-3.5 text-[#4C9BE0]" aria-hidden="true" />
                    <span className="capitalize">{alt.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{alt.fromLabel} → {alt.toLabel}</span>
                  </div>
                  <h2 className="text-base font-semibold text-[#122233] dark:text-[#EAF3FC]">{alt.title}</h2>
                  <p className="text-sm text-[#2C445D] dark:text-[#C5DAEE] leading-relaxed">{alt.headline}</p>
                </div>

                <dl className="flex items-center gap-6 shrink-0 text-right">
                  <div>
                    <dt className="text-[11px] text-[#536D88] dark:text-[#96B3CE]">CO2 Saved / wk</dt>
                    <dd className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {alt.weeklyCo2SavedKg} kg
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#536D88] dark:text-[#96B3CE]">PM2.5 Exposure</dt>
                    <dd className="text-lg font-bold font-mono tabular-nums text-[#2F5578] dark:text-[#A9CCEE]">
                      {alt.personalPm25ExposureChangePct > 0
                        ? `−${alt.personalPm25ExposureChangePct}%`
                        : `${Math.abs(alt.personalPm25ExposureChangePct)}%`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#536D88] dark:text-[#96B3CE]">Local PM2.5 Cut</dt>
                    <dd className="text-lg font-bold font-mono tabular-nums text-[#122233] dark:text-[#EAF3FC]">
                      {alt.directPm25TailpipeAvoidedG} g
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="pt-2 border-t border-[#E5EFF8] dark:border-[#1A2F45]">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : alt.id)}
                  aria-expanded={isOpen}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F5578] dark:text-[#4C9BE0] hover:underline"
                >
                  {isOpen ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      Hide formula & assumptions
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      Show formula & assumptions
                    </>
                  )}
                </button>

                {isOpen && (
                  <div className="mt-3 space-y-2 text-xs text-[#4B6682] dark:text-[#B8D2EC]">
                    <p className="font-mono tabular-nums text-[#122233] dark:text-[#EAF3FC] bg-[#F4F8FC] dark:bg-[#09131E] p-2.5 rounded-lg border border-[#D8E6F3] dark:border-[#1E354D]">
                      {alt.formula}
                    </p>
                    <ul className="space-y-1 pl-1">
                      {alt.assumptions.map((a, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span aria-hidden="true">–</span>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
