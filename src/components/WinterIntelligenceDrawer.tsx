import { Loader2, MessageSquare, Send, Sparkles, X } from 'lucide-react';
import { memo, useCallback, useState, type FormEvent } from 'react';
import { queryWinterIntelligence } from '../services/apiClient';
import type {
  AssistantResponse,
  DataMode,
  ScenarioSimulation,
  ZoneData,
} from '../types/environment';

interface WinterIntelligenceDrawerProps {
  open: boolean;
  dataMode: DataMode;
  selectedZone: ZoneData;
  simulation: ScenarioSimulation;
  onClose: () => void;
}

interface ChatEntry {
  id: string;
  question: string;
  response?: AssistantResponse;
  error?: string;
}

const QUICK_QUESTIONS = [
  'Which zone has the highest AQI right now?',
  'Which neighbourhood has the cleanest air?',
  'How has the selected zone changed over 24 hours?',
  'Are there any active environmental alerts?',
  'What is the current wind and weather condition?',
];

export const WinterIntelligenceDrawer = memo(function WinterIntelligenceDrawer({
  open,
  dataMode,
  selectedZone,
  simulation,
  onClose,
}: WinterIntelligenceDrawerProps) {
  const [input, setInput] = useState('');
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const ask = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || isLoading) return;
      const id = `q-${Date.now()}`;
      setEntries((prev) => [...prev, { id, question: trimmed }]);
      setInput('');
      setIsLoading(true);
      try {
        const response = await queryWinterIntelligence({
          question: trimmed,
          mode: dataMode,
          selectedZoneId: selectedZone.id,
          simulation,
        });
        setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, response } : e)));
      } catch (err) {
        setEntries((prev) =>
          prev.map((e) =>
            e.id === id
              ? {
                  ...e,
                  error:
                    err instanceof Error
                      ? err.message
                      : 'Unable to reach WINTER Intelligence service.',
                }
              : e,
          ),
        );
      } finally {
        setIsLoading(false);
      }
    },
    [dataMode, isLoading, selectedZone.id, simulation],
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void ask(input);
    },
    [ask, input],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="WINTER Intelligence Assistant"
    >
      <div className="flex h-full w-full max-w-[440px] flex-col border-l border-white/25 bg-[#061b26]/92 backdrop-blur-2xl shadow-2xl">
        {/* Header */}
        <div className="wa-location-bar flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="h-4 w-4 text-white shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white">WINTER Intelligence</div>
              <div className="text-[10.5px] text-white/80 truncate">
                Grounded in {selectedZone.name} &amp; active Bengaluru telemetry
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/25 text-white hover:bg-black/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Conversation Area */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {entries.length === 0 && (
            <div className="space-y-3">
              <div className="rounded-xl border border-white/15 bg-white/10 p-3.5 text-xs text-white/88 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-white mb-1">
                  <MessageSquare className="h-3.5 w-3.5 text-[#7CE0B0]" />
                  Ask about Bengaluru air quality, weather, or alerts
                </div>
                Responses are strictly grounded in the current active dataset ({dataMode === 'live' ? 'Live Open-Meteo' : 'DEMO DATA'}) and clearly label their engine and source.
              </div>

              <div className="space-y-1.5">
                <div className="text-[10.5px] uppercase tracking-wider text-white/65 font-medium px-1">
                  Quick questions
                </div>
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void ask(q)}
                    className="w-full rounded-xl border border-white/20 bg-[#051822]/42 px-3 py-2 text-left text-xs text-white/90 hover:border-[#7CE0B0] hover:text-white transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {entries.map((entry) => (
            <div key={entry.id} className="space-y-2">
              <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-white/25 border border-white/30 px-3.5 py-2 text-xs text-white font-medium">
                {entry.question}
              </div>

              {entry.error && (
                <div className="max-w-[92%] rounded-xl border border-red-400/35 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-100">
                  {entry.error}
                </div>
              )}

              {entry.response && (
                <div className="max-w-[94%] rounded-2xl rounded-tl-sm border border-white/20 bg-white/14 px-3.5 py-2.5 text-xs text-white leading-relaxed space-y-2">
                  <div className="whitespace-pre-line">{entry.response.answer}</div>
                  <div className="border-t border-white/15 pt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-white/72">
                    <span className="rounded bg-[#061b26]/65 px-1.5 py-0.5 font-mono-num text-[#7CE0B0]">
                      {entry.response.engine === 'gemini-helium'
                        ? 'AI Summary'
                        : 'Direct Dataset Readout'}
                    </span>
                    <span className="uppercase">{entry.response.classification}</span>
                    <span>· {entry.response.source}</span>
                  </div>
                  {entry.response.note && (
                    <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-2 py-1 text-[10px] text-amber-200">
                      {entry.response.note}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-[#7CE0B0] px-1">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking active zone telemetry…
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-white/20 bg-[#051822]/80 p-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${selectedZone.name}…`}
            className="flex-1 rounded-xl border border-white/25 bg-[#051822]/85 px-3 py-2 text-xs text-white placeholder:text-white/50 focus:border-[#7CE0B0] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#04121b] disabled:opacity-45 hover:bg-white/90 transition-colors"
            aria-label="Send question"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
});
