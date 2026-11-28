import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  MessageCircle,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type {
  AirQualitySnapshot,
  DecisionEngineOutput,
  UserProfile,
} from '../types/airQuality';
import { SafeMarkdown, getSeverityStyles } from '../lib/aqiVisuals';

type ChatbotModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
type ChatbotRolePreset = 'air_coach' | 'home_specialist' | 'commute_planner';

interface GeminiMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: string;
  model?: ChatbotModelId;
}

interface GeminiChatbotProps {
  snapshot: AirQualitySnapshot;
  decision: DecisionEngineOutput;
  profile: UserProfile;
  onLanguageChange: (lang: string) => void;
}

const STORAGE_KEY = 'breatheclear_gemini_chat_v1';

const LANGUAGES = ['English', 'Hindi', 'Urdu', 'Nepali', 'Mandarin Chinese', 'Spanish', 'French'];

const ROLE_OPTIONS: Array<{ id: ChatbotRolePreset; label: string; description: string }> = [
  {
    id: 'air_coach',
    label: 'Air Quality Coach',
    description: 'Outdoor safety, vulnerable family guidance & live AQI forecasts',
  },
  {
    id: 'home_specialist',
    label: 'Home Air Specialist',
    description: 'HEPA purifiers, CADR sizing, ventilation windows & clean cooking',
  },
  {
    id: 'commute_planner',
    label: 'Commute Planner',
    description: 'Low-emission transit trade-offs, CO2 savings & exposure reduction',
  },
];

function readSessionMessages(): GeminiMessage[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeminiMessage[]) : [];
  } catch {
    return [];
  }
}

export const GeminiChatbot: React.FC<GeminiChatbotProps> = ({
  snapshot,
  decision,
  profile,
  onLanguageChange,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<GeminiMessage[]>(() => readSessionMessages());
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<ChatbotModelId>('gemini-4-hydrogen');
  const [rolePreset, setRolePreset] = useState<ChatbotRolePreset>('air_coach');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage quota issues
    }
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const severity = getSeverityStyles(snapshot.current.scales.us_epa.colorToken);

  const starterPrompts: Record<ChatbotRolePreset, string[]> = {
    air_coach: [
      `Is it safe for my kids to play outside at 5 PM in ${snapshot.location.name}?`,
      `Why is AQI ${snapshot.current.usAqi ?? 'elevated'} right now and when will it improve?`,
      'Give me today’s smog safety checklist in Hindi.',
    ],
    home_specialist: [
      `What HEPA purifier CADR do I need for my ${profile.roomAreaSqm} m² room?`,
      'When is the safest 15-minute window to air out my apartment today?',
      'How do I build an effective DIY box-fan filter on a low budget?',
    ],
    commute_planner: [
      `How much CO2 and PM2.5 do I save taking the metro for my ${profile.commuteDistanceKm} km commute?`,
      'Is cycling outdoors safe at current pollution levels?',
      'Compare working from home 2 days a week vs driving solo.',
    ],
  };

  const handleResetChat = () => {
    if (streaming) return;
    setMessages([]);
    setError(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setInput('');
    const nowIso = new Date().toISOString();
    const userId = `u-${Date.now()}`;
    const modelId = `m-${Date.now() + 1}`;

    const historyPayload = messages
      .filter((m) => m.content.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      { id: userId, role: 'user', content: trimmed, timestamp: nowIso },
      { id: modelId, role: 'model', content: '', timestamp: nowIso, model },
    ]);
    setStreaming(true);

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historyPayload,
          location: snapshot.location,
          profile,
          language: profile.language,
          model,
          rolePreset,
        }),
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({ error: 'Gemini chat request failed.' }));
        throw new Error(errBody.error || 'Gemini chat request failed.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data: ')) continue;
          const payload = JSON.parse(line.slice(6));
          if (payload.type === 'chunk' && typeof payload.text === 'string') {
            accumulated += payload.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === modelId ? { ...m, content: accumulated } : m)),
            );
          } else if (payload.type === 'done') {
            const resolvedModel: ChatbotModelId =
              payload.model === 'gemini-3.1-flash-lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
            setMessages((prev) =>
              prev.map((m) => (m.id === modelId ? { ...m, model: resolvedModel } : m)),
            );
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'Gemini response interrupted.');
          }
        }
      }

      if (!accumulated.trim()) {
        throw new Error('Gemini returned an empty response. Please try asking again.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gemini right now.';
      setError(msg);
      setMessages((prev) => prev.filter((m) => m.id !== modelId));
    } finally {
      setStreaming(false);
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const activeRole = ROLE_OPTIONS.find((r) => r.id === rolePreset) ?? ROLE_OPTIONS[0];

  return (
    <div className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end">
      {open && (
        <section
          role="dialog"
          aria-label="Gemini Air Quality Chatbot"
          className={`mb-3 flex flex-col rounded-2xl border border-[#C7DCF0] dark:border-[#223E5C] bg-white dark:bg-[#0F1D2D] shadow-2xl overflow-hidden transition-all ${
            expanded
              ? 'w-[min(94vw,680px)] h-[min(84vh,720px)]'
              : 'w-[min(92vw,420px)] h-[min(76vh,590px)]'
          }`}
        >
          {/* Header */}
          <header className="px-4 py-3.5 bg-[#1E3A54] dark:bg-[#13263B] text-white border-b border-[#2F5578] dark:border-[#1E354D] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#4C9BE0]/20 border border-[#A9CCEE]/30 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#A9CCEE]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-display font-bold tracking-tight text-white truncate">
                  Gemini Air Quality Chat
                </h2>
                <p className="text-[11px] text-[#A9CCEE] truncate">
                  {snapshot.location.name} · US AQI{' '}
                  <span className="font-mono font-semibold text-white">
                    {snapshot.current.usAqi ?? '—'}
                  </span>{' '}
                  · {decision.riskLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetChat}
                disabled={streaming || messages.length === 0}
                title="Start new conversation"
                aria-label="Start new conversation"
                className="p-1.5 rounded-md text-[#A9CCEE] hover:text-white hover:bg-white/10 disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                title={expanded ? 'Compact view' : 'Expand chat'}
                aria-label={expanded ? 'Compact view' : 'Expand chat'}
                className="p-1.5 rounded-md text-[#A9CCEE] hover:text-white hover:bg-white/10 transition-colors hidden sm:inline-flex"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                aria-label="Close Gemini chatbot"
                className="p-1.5 rounded-md text-[#A9CCEE] hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Compact Configuration Strip: Specialist Role + Model Speed + Language */}
          <div className="px-3.5 py-2.5 bg-[#F4F8FC] dark:bg-[#0B1624] border-b border-[#D8E6F3] dark:border-[#1E354D] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <label htmlFor="gemini-role-select" className="sr-only">
                Chatbot specialist role
              </label>
              <select
                id="gemini-role-select"
                value={rolePreset}
                onChange={(e) => setRolePreset(e.target.value as ChatbotRolePreset)}
                className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#C7DCF0] dark:border-[#24415E] bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#EAF3FC]"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              <label htmlFor="gemini-lang-select" className="sr-only">
                Reply language
              </label>
              <select
                id="gemini-lang-select"
                value={profile.language}
                onChange={(e) => onLanguageChange(e.target.value)}
                className="px-2 py-1 text-xs rounded-md border border-[#C7DCF0] dark:border-[#24415E] bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#EAF3FC]"
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div
              role="group"
              aria-label="Gemini model mode"
              className="inline-flex items-center p-0.5 rounded-md bg-[#E6F1FC] dark:bg-[#16293E]"
            >
              <button
                type="button"
                onClick={() => setModel('gemini-4-hydrogen')}
                aria-pressed={model === 'gemini-4-hydrogen'}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  model === 'gemini-4-hydrogen'
                    ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#EAF3FC] shadow-xs'
                    : 'text-[#506A84] dark:text-[#93B3D1]'
                }`}
              >
                Balanced
              </button>
              <button
                type="button"
                onClick={() => setModel('gemini-3.1-flash-lite')}
                aria-pressed={model === 'gemini-3.1-flash-lite'}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  model === 'gemini-3.1-flash-lite'
                    ? 'bg-white dark:bg-[#0F1D2D] text-[#1E3A54] dark:text-[#EAF3FC] shadow-xs'
                    : 'text-[#506A84] dark:text-[#93B3D1]'
                }`}
              >
                <Zap className="w-3 h-3" aria-hidden="true" />
                Fast
              </button>
            </div>
          </div>

          {/* Scrollable Message Thread */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="rounded-xl border border-[#D8E6F3] dark:border-[#1E354D] bg-[#F4F8FC] dark:bg-[#09131E] p-3.5 space-y-1.5">
                  <p className="text-xs font-semibold text-[#1E3A54] dark:text-[#EAF3FC]">
                    {activeRole.label}
                  </p>
                  <p className="text-xs text-[#506A84] dark:text-[#93B3D1] leading-relaxed">
                    {activeRole.description}. Grounded live in {snapshot.location.name} (US AQI{' '}
                    <span className={`font-mono font-semibold ${severity.scoreText}`}>
                      {snapshot.current.usAqi ?? '—'}
                    </span>
                    , {snapshot.current.scales.us_epa.category}).
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-[#506A84] dark:text-[#93B3D1]">
                    Suggested prompts
                  </p>
                  <div className="space-y-2">
                    {starterPrompts[rolePreset].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="w-full text-left px-3.5 py-2.5 text-xs font-medium rounded-lg border border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0B1624] text-[#1E3A54] dark:text-[#C5DAEE] hover:border-[#4C9BE0] hover:bg-[#F0F6FC] dark:hover:bg-[#14273C] transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 ${
                      msg.role === 'user'
                        ? 'bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] text-sm font-medium'
                        : 'bg-[#F4F8FC] dark:bg-[#09131E] border border-[#D8E6F3] dark:border-[#1E354D] text-[#122233] dark:text-[#EAF3FC]'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : msg.content ? (
                      <SafeMarkdown content={msg.content} />
                    ) : (
                      <p className="text-xs text-[#506A84] dark:text-[#93B3D1]">
                        Thinking with live {snapshot.location.name} readings...
                      </p>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-[#6A86A3] dark:text-[#6E8DAB] font-mono tabular-nums">
                    {msg.role === 'user'
                      ? 'You'
                      : msg.model === 'gemini-3.1-flash-lite'
                        ? 'Gemini Fast'
                        : 'Gemini'}{' '}
                    ·{' '}
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-t border-rose-200 dark:border-rose-900 shrink-0"
            >
              {error}
            </div>
          )}

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-[#D8E6F3] dark:border-[#1E354D] bg-white dark:bg-[#0F1D2D] shrink-0 space-y-1.5"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="gemini-chatbot-input" className="sr-only">
                Message Gemini Air Quality Chat
              </label>
              <textarea
                ref={inputRef}
                id="gemini-chatbot-input"
                rows={1}
                maxLength={1200}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder={`Ask about ${snapshot.location.name}'s air, masks, or routines...`}
                className="flex-1 resize-none px-3 py-2 text-sm rounded-lg border border-[#C7DCF0] dark:border-[#24415E] bg-[#F8FBFE] dark:bg-[#09131E] text-[#122233] dark:text-[#EAF3FC] placeholder:text-[#7E98B3] max-h-28"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                aria-label="Send message"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361] dark:hover:bg-[#6EB2EC] disabled:opacity-45 transition-colors shrink-0 h-9"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Send</span>
              </button>
            </div>
            <p className="text-[10px] text-[#6A86A3] dark:text-[#6E8DAB] leading-snug">
              Grounded in live readings. Informational guidance only—not medical advice.
            </p>
          </form>
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? 'Close Gemini Air Quality Chat' : 'Open Gemini Air Quality Chat'}
        className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-[#2F5578] dark:bg-[#4C9BE0] text-white dark:text-[#09131E] hover:bg-[#234361] dark:hover:bg-[#6EB2EC] shadow-lg border border-[#3778B5]/40 dark:border-[#A9CCEE]/40 transition-all font-semibold text-sm"
      >
        {open ? (
          <>
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close Chat</span>
          </>
        ) : (
          <>
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>Gemini Chat</span>
          </>
        )}
      </button>
    </div>
  );
};
