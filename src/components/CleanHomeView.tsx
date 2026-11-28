import React, { useMemo, useState } from 'react';
import { Check, Calculator } from 'lucide-react';
import type { BudgetLevel, DecisionEngineOutput } from '../types/airQuality';

interface CleanHomeViewProps {
  decision: DecisionEngineOutput;
  roomAreaSqm: number;
  onUpdateRoomArea: (area: number) => void;
}

export const CleanHomeView: React.FC<CleanHomeViewProps> = ({
  decision,
  roomAreaSqm,
  onUpdateRoomArea,
}) => {
  const [budgetFilter, setBudgetFilter] = useState<'all' | BudgetLevel>('all');
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('breatheclear_home_checks');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleItem = (id: string) => {
    const next = completedIds.includes(id)
      ? completedIds.filter((x) => x !== id)
      : [...completedIds, id];
    setCompletedIds(next);
    try {
      localStorage.setItem('breatheclear_home_checks', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const filteredItems = useMemo(() => {
    if (budgetFilter === 'all') return decision.indoorChecklist;
    if (budgetFilter === 'free') return decision.indoorChecklist.filter((i) => i.cost === 'free');
    if (budgetFilter === 'low') return decision.indoorChecklist.filter((i) => i.cost === 'free' || i.cost === 'low');
    return decision.indoorChecklist;
  }, [decision.indoorChecklist, budgetFilter]);

  const ceilingHeight = 2.7;
  const liveCadr = Math.round(Math.max(6, Math.min(200, roomAreaSqm)) * ceilingHeight * 4.8);
  const doneCount = decision.indoorChecklist.filter((i) => completedIds.includes(i.id)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#122233] dark:text-[#EAF3FC]">Clean My Home</h1>
          <p className="text-sm text-[#536D88] dark:text-[#96B3CE] mt-1">
            Indoor air quality checklist ranked by impact, cost, and effort. Progress stays local in your browser.
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter indoor actions by budget"
          className="flex items-center p-0.5 rounded-lg bg-[#EAF2FA] dark:bg-[#15283D]"
        >
          {(
            [
              ['all', 'All Actions'],
              ['free', 'Free Only'],
              ['low', 'Free & Low Cost'],
              ['medium', 'Up to Medium'],
            ] as Array<['all' | BudgetLevel, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setBudgetFilter(val)}
              aria-pressed={budgetFilter === val}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                budgetFilter === val
                  ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#A9CCEE] shadow-xs'
                  : 'text-[#536D88] dark:text-[#8CA9C6] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive CADR Room Sizing Calculator */}
      <section
        aria-labelledby="cadr-calc-heading"
        className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
      >
        <div className="lg:col-span-7 space-y-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#4C9BE0]" aria-hidden="true" />
            <h2 id="cadr-calc-heading" className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
              Air Purifier CADR Sizing & DIY Box-Fan Estimator
            </h2>
          </div>
          <p className="text-xs text-[#4B6682] dark:text-[#B8D2EC] leading-relaxed">
            During heavy winter smog, aim for ~4.8 Air Changes per Hour (ACH) in your primary sleeping room. Adjust your room floor area to size either a commercial True HEPA purifier or a DIY MERV-13 box fan.
          </p>
          <p className="text-xs text-[#536D88] dark:text-[#96B3CE] leading-relaxed">
            {decision.cadr.diyNote}
          </p>
        </div>

        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col gap-3 lg:border-l lg:border-[#E5EFF8] dark:lg:border-[#1A2F45] lg:pl-5">
          <div className="flex-1">
            <label htmlFor="cadr-room-slider" className="flex justify-between text-xs text-[#2C445D] dark:text-[#C5DAEE] mb-1.5">
              <span>Room Floor Area</span>
              <span className="font-mono tabular-nums font-semibold">{roomAreaSqm} m² ({Math.round(roomAreaSqm * 10.764)} sq ft)</span>
            </label>
            <input
              id="cadr-room-slider"
              type="range"
              min={8}
              max={80}
              step={2}
              value={Math.min(80, Math.max(8, roomAreaSqm))}
              onChange={(e) => onUpdateRoomArea(Number(e.target.value))}
              className="w-full accent-[#2F5578] dark:accent-[#4C9BE0]"
            />
          </div>
          <div className="flex items-baseline justify-between pt-2 border-t border-[#E5EFF8] dark:border-[#1A2F45]">
            <span className="text-xs text-[#536D88] dark:text-[#96B3CE]">Recommended CADR</span>
            <span className="text-2xl font-bold font-mono tabular-nums text-[#2F5578] dark:text-[#A9CCEE]">
              {liveCadr} m³/h
            </span>
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#536D88] dark:text-[#96B3CE]">
            Formula: {roomAreaSqm} m² × 2.7 m ceiling × 4.8 ACH
          </p>
        </div>
      </section>

      {/* Ranked Checklist */}
      <section aria-labelledby="checklist-heading" className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[#536D88] dark:text-[#96B3CE]">
          <h2 id="checklist-heading" className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC]">
            Prioritized Indoor Actions ({filteredItems.length})
          </h2>
          <span className="font-mono tabular-nums">
            {doneCount} of {decision.indoorChecklist.length} checked
          </span>
        </div>

        <div className="divide-y divide-[#D8E6F3] dark:divide-[#1E354D] rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D]">
          {filteredItems.map((item) => {
            const checked = completedIds.includes(item.id);
            return (
              <div key={item.id} className="p-4 sm:p-5 flex items-start gap-4">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-label={`Mark "${item.title}" as done`}
                  onClick={() => toggleItem(item.id)}
                  className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    checked
                      ? 'bg-[#2F5578] dark:bg-[#4C9BE0] border-[#2F5578] dark:border-[#4C9BE0] text-white dark:text-[#09131E]'
                      : 'border-[#BDD5EC] dark:border-[#294868] bg-white dark:bg-[#09131E] hover:border-[#4C9BE0]'
                  }`}
                >
                  {checked && <Check className="w-4 h-4" aria-hidden="true" />}
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3
                      className={`text-sm font-semibold ${
                        checked
                          ? 'line-through text-[#89A3BC] dark:text-[#526D88]'
                          : 'text-[#122233] dark:text-[#EAF3FC]'
                      }`}
                    >
                      {item.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs text-[#536D88] dark:text-[#96B3CE] whitespace-nowrap">
                      <span>Impact: <strong className="capitalize text-[#122233] dark:text-[#EAF3FC]">{item.impact}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>Cost: <strong className="capitalize text-[#122233] dark:text-[#EAF3FC]">{item.cost}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>Effort: <strong className="capitalize text-[#122233] dark:text-[#EAF3FC]">{item.effort}</strong></span>
                    </div>
                  </div>
                  <p className="text-sm text-[#2C445D] dark:text-[#C5DAEE] leading-relaxed">{item.summary}</p>
                  <p className="text-xs text-[#536D88] dark:text-[#96B3CE]">Evidence note: {item.evidenceNote}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
