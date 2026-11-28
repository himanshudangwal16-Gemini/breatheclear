import React, { useState } from 'react';
import { Building2, Check, Copy, GraduationCap, Home, Printer } from 'lucide-react';
import { getSeverityStyles } from '../lib/aqiVisuals';
import type { AirQualitySnapshot, DecisionEngineOutput } from '../types/airQuality';

const BRAND_LOGO_SRC = '/assets/aistudio/breatheclear-animated-mark_a2ba7eed.svg';

interface AlertsCommunityViewProps {
  mode: 'alerts' | 'community';
  snapshot: AirQualitySnapshot;
  decision: DecisionEngineOutput;
}

export const AlertsCommunityView: React.FC<AlertsCommunityViewProps> = ({
  mode,
  snapshot,
  decision,
}) => {
  const [copied, setCopied] = useState(false);
  const [customNote, setCustomNote] = useState('');
  const [audience, setAudience] = useState<'school' | 'rwa' | 'workplace'>('school');

  const finalAlertText = customNote.trim()
    ? `${decision.shareableFamilyAlert}\n\nPersonal note: ${customNote.trim()}`
    : decision.shareableFamilyAlert;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(finalAlertText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  };

  if (mode === 'alerts') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#122233] dark:text-[#EAF3FC]">
            Family & Community Alerts
          </h1>
          <p className="text-sm text-[#506A84] dark:text-[#93B3D1] mt-1">
            Share a clear, source-backed daily air quality summary with family WhatsApp groups, grandparents, or neighborhood chats.
          </p>
        </div>

        <section className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">
              WhatsApp / SMS-Ready Daily Advisory
            </h2>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#2F5578] text-white hover:bg-[#234361] dark:bg-[#4C9BE0] dark:text-[#09131E] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
              {copied ? 'Copied to Clipboard' : 'Copy Message'}
            </button>
          </div>

          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[#1E3A54] dark:text-[#D5E6F6] bg-[#F4F8FC] dark:bg-[#09131E] p-4 rounded-lg border border-[#D8E6F3] dark:border-[#1E354D]">
            {finalAlertText}
          </pre>

          <div>
            <label htmlFor="custom-alert-note" className="block text-xs font-medium text-[#2F5578] dark:text-[#A9CCEE] mb-1.5">
              Optional family note (e.g., school pickup plan or inhaler reminder)
            </label>
            <input
              id="custom-alert-note"
              type="text"
              maxLength={200}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g., Please keep Grandpa indoors until 1 PM and pack Maya's KF94 mask."
              className="w-full px-3.5 py-2.5 text-sm rounded-md border border-[#C3D8EC] dark:border-[#2A4766] bg-white dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC] placeholder:text-[#6E8BA8] dark:placeholder:text-[#6A8AAC]"
            />
          </div>

          <div role="status" aria-live="polite" className="text-xs font-medium text-[#2F5578] dark:text-[#6EB2EC] h-4">
            {copied ? 'Advisory text copied. Paste directly into WhatsApp, Signal, or SMS.' : ''}
          </div>
        </section>
      </div>
    );
  }

  const audienceMeta = {
    school: {
      title: 'School & Childcare Air Quality Advisory',
      subtitle: 'For principals, teachers, bus coordinators, and parent groups',
      icon: GraduationCap,
      bullets: decision.communityAdvisory.school,
    },
    rwa: {
      title: 'Resident Welfare Association (RWA) & Neighborhood Advisory',
      subtitle: 'For housing societies, security gates, maintenance crews, and residents',
      icon: Home,
      bullets: decision.communityAdvisory.rwa,
    },
    workplace: {
      title: 'Workplace & Commuter Air Quality Advisory',
      subtitle: 'For operations leads, facilities managers, and commuter teams',
      icon: Building2,
      bullets: decision.communityAdvisory.workplace,
    },
  };

  const active = audienceMeta[audience];
  const AudienceIcon = active.icon;
  const pm25 = snapshot.current.pollutants.find((p) => p.key === 'pm2_5');
  const usSeverity = getSeverityStyles(snapshot.current.scales.us_epa.colorToken);
  const inSeverity = getSeverityStyles(snapshot.current.scales.india_naqi.colorToken);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[#122233] dark:text-[#EAF3FC]">
            Community Mode — Printable One-Page Advisory
          </h1>
          <p className="text-sm text-[#506A84] dark:text-[#93B3D1] mt-1">
            Generate a clean, printable notice board poster or PDF handout for schools, RWAs, or workplaces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Select community audience"
            className="flex items-center p-0.5 rounded-md bg-[#E7F1FA] dark:bg-[#16293E]"
          >
            {(
              [
                ['school', 'Schools'],
                ['rwa', 'RWAs / Societies'],
                ['workplace', 'Workplaces'],
              ] as Array<['school' | 'rwa' | 'workplace', string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAudience(key)}
                aria-pressed={audience === key}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                  audience === key
                    ? 'bg-white dark:bg-[#0F1D2D] text-[#122233] dark:text-[#EAF3FC] shadow-xs'
                    : 'text-[#506A84] dark:text-[#93B3D1] hover:text-[#122233] dark:hover:text-[#EAF3FC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#2F5578] text-white hover:bg-[#234361] dark:bg-[#4C9BE0] dark:text-[#09131E] dark:hover:bg-[#6EB2EC] transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Printable One-Page Sheet */}
      <article className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] p-6 sm:p-8 space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#D8E6F3] dark:border-[#1E354D]">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#2F5578] dark:text-[#6EB2EC] text-xs font-semibold">
              <img
                src={BRAND_LOGO_SRC}
                alt=""
                aria-hidden="true"
                className="w-5 h-5 object-contain shrink-0"
              />
              <AudienceIcon className="w-4 h-4" aria-hidden="true" />
              <span>BreatheClear Community Bulletin</span>
            </div>
            <h2 className="text-2xl font-display font-bold text-[#122233] dark:text-[#EAF3FC]">{active.title}</h2>
            <p className="text-sm text-[#506A84] dark:text-[#93B3D1]">
              {snapshot.location.name}, {snapshot.location.country} · {new Date(snapshot.provenance.fetchedAtIso).toLocaleDateString()} · {active.subtitle}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-[#506A84] dark:text-[#93B3D1]">Current US EPA / India NAQI</p>
            <p className="text-3xl font-bold font-mono tabular-nums mt-0.5">
              <span className={usSeverity.scoreText}>{snapshot.current.usAqi ?? '—'}</span>
              <span className="text-[#8DA9C4] dark:text-[#4E6D8C] mx-1.5">/</span>
              <span className={inSeverity.scoreText}>{snapshot.current.indiaNaqi ?? '—'}</span>
            </p>
            <p className={`text-xs font-semibold mt-0.5 ${usSeverity.text}`}>
              {snapshot.current.scales.us_epa.category} · Risk: {decision.riskLabel}
            </p>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pb-5 border-b border-[#E7F1FA] dark:border-[#182C42]">
          <div>
            <p className="text-[#506A84] dark:text-[#93B3D1]">Fine Particulates (PM2.5)</p>
            <p className={`text-base font-semibold font-mono tabular-nums mt-0.5 ${usSeverity.scoreText}`}>
              {pm25?.value !== null && pm25?.value !== undefined ? `${pm25.value} µg/m³ (${pm25.whoRatio}× WHO)` : 'Unavailable'}
            </p>
          </div>
          <div>
            <p className="text-[#506A84] dark:text-[#93B3D1]">Mask Requirement</p>
            <p className="text-sm font-semibold text-[#122233] dark:text-[#EAF3FC] mt-0.5">
              {decision.maskGuidance.recommendedType}
            </p>
          </div>
          <div>
            <p className="text-[#506A84] dark:text-[#93B3D1]">Cleanest Daytime Window</p>
            <p className="text-sm font-semibold font-mono tabular-nums text-[#122233] dark:text-[#EAF3FC] mt-0.5">
              {decision.windows[0]?.bestWindow ?? 'Midday'}
            </p>
          </div>
        </div>

        <section className="space-y-3">
          <h3 className="text-base font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">Recommended Actions Today</h3>
          <ol className="space-y-2.5 text-sm text-[#2A425A] dark:text-[#C5DCEF] leading-relaxed">
            {active.bullets.map((b, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="font-mono font-semibold text-[#2F5578] dark:text-[#6EB2EC]">{i + 1}.</span>
                <span>{b}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-2 pt-4 border-t border-[#E7F1FA] dark:border-[#182C42]">
          <h3 className="text-sm font-display font-semibold text-[#122233] dark:text-[#EAF3FC]">Why Conditions Are Elevated</h3>
          <p className="text-sm text-[#2A425A] dark:text-[#C5DCEF] leading-relaxed">
            {snapshot.weather.dispersionSummary}
          </p>
        </section>

        <footer className="pt-4 border-t border-[#D8E6F3] dark:border-[#1E354D] text-xs text-[#506A84] dark:text-[#93B3D1] space-y-1">
          <p>
            Data sources: {snapshot.provenance.sources.join(', ')} · Timestamp: {snapshot.provenance.fetchedAtIso}
          </p>
          <p>{decision.healthDisclaimer}</p>
        </footer>
      </article>
    </div>
  );
};
