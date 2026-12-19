import { AlertTriangle, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { memo, useMemo } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import type { ZoneData } from '../types/environment';

interface EnvironmentalRiskViewProps {
  zones: ZoneData[];
  selectedZone: ZoneData;
  onSelectZone: (zoneId: ZoneData['id']) => void;
}

const CPCB_SCALE: ReadonlyArray<{ label: string; range: string; color: string; desc: string }> = [
  { label: 'Good', range: '0–50', color: '#22C55E', desc: 'Minimal impact' },
  { label: 'Satisfactory', range: '51–100', color: '#84CC16', desc: 'Minor sensitivity' },
  { label: 'Moderate', range: '101–200', color: '#FACC15', desc: 'Breathing discomfort' },
  { label: 'Poor', range: '201–300', color: '#F97316', desc: 'Reduce outdoor exertion' },
  { label: 'Very Poor', range: '301–400', color: '#EF4444', desc: 'Respiratory illness risk' },
  { label: 'Severe', range: '401–500', color: '#991B1B', desc: 'Avoid outdoor activity' },
];

export const EnvironmentalRiskView = memo(function EnvironmentalRiskView({
  zones,
  selectedZone,
  onSelectZone,
}: EnvironmentalRiskViewProps) {
  const rankedZones = useMemo(
    () =>
      [...zones].sort((a, b) => {
        const sa = a.risk.score ?? -1;
        const sb = b.risk.score ?? -1;
        return sb - sa;
      }),
    [zones],
  );

  const risk = selectedZone.risk;
  const cpcb = getCpcbCategory(selectedZone.aqi);
  const scorePct = risk.score == null ? 0 : Math.min(100, Math.max(0, risk.score));
  const arcRadius = 72;
  const arcLength = Math.PI * arcRadius;

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Environmental Risk Intelligence
          </h1>
          <p className="text-xs text-white/75 mt-0.5">
            Application-defined non-double-counted risk model paired with official Indian CPCB AQI reference bands
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/20 bg-[#051822]/45 p-1">
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                z.id === selectedZone.id
                  ? 'bg-white text-[#04121b] font-semibold'
                  : 'text-white/78 hover:text-white hover:bg-white/10'
              }`}
            >
              {z.short}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Score + Decomposition */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Semi-circular Risk Gauge */}
        <section className="wa-glass lg:col-span-5 rounded-[20px] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {scorePct >= 50 ? (
                  <ShieldAlert className="h-4 w-4 text-orange-400" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
                )}
                <h2 className="font-display text-base font-semibold text-white">
                  {selectedZone.name} ({selectedZone.id})
                </h2>
              </div>
              <span className="rounded-md border border-white/25 bg-white/12 px-2 py-0.5 text-[10px] font-medium text-white/85">
                Confidence: {risk.confidence}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-white/65">
              {selectedZone.corridor} · Data completeness {risk.completenessPct}%
            </p>
          </div>

          <div className="my-5 flex flex-col items-center">
            <svg viewBox="0 0 180 102" className="w-full max-w-[260px]" role="img" aria-label="Zone risk score gauge">
              <path
                d={`M ${90 - arcRadius} 90 A ${arcRadius} ${arcRadius} 0 0 1 ${90 + arcRadius} 90`}
                fill="none"
                stroke="rgba(255,255,255,0.2)"
                strokeWidth="16"
                strokeLinecap="round"
              />
              {risk.score != null && (
                <path
                  d={`M ${90 - arcRadius} 90 A ${arcRadius} ${arcRadius} 0 0 1 ${90 + arcRadius} 90`}
                  fill="none"
                  stroke={risk.color}
                  strokeWidth="16"
                  strokeLinecap="round"
                  strokeDasharray={`${(arcLength * scorePct) / 100} ${arcLength}`}
                />
              )}
              <text
                x="90"
                y="74"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="36"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {risk.score ?? 'N/A'}
              </text>
              <text
                x="90"
                y="92"
                textAnchor="middle"
                fill={risk.color}
                fontSize="11.5"
                fontWeight="600"
              >
                {risk.category.toUpperCase()} RISK
              </text>
            </svg>
          </div>

          <div className="rounded-xl border border-white/15 bg-[#051822]/42 p-3 text-xs text-white/88 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/68">Primary Driver</span>
              <span className="font-semibold text-white">{risk.topDriver}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-white/68">Indian CPCB Band</span>
              <span className="font-semibold" style={{ color: cpcb.color }}>
                {cpcb.label} ({selectedZone.aqi ?? 'N/A'} AQI)
              </span>
            </div>
            <p className="pt-1 text-[11px] text-white/75 leading-relaxed">
              {risk.explanation}
            </p>
          </div>
        </section>

        {/* Factor Decomposition */}
        <section className="wa-glass lg:col-span-7 rounded-[20px] p-5 flex flex-col gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Non-Double-Counted Factor Contributions
            </h2>
            <p className="text-[11px] text-white/68 mt-0.5">
              PM2.5 is scored separately from coarse dust excess (PM10 − PM2.5) and atmospheric trapping. Not an official government index.
            </p>
          </div>

          {risk.factors.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/25 bg-[#051822]/30 p-6 text-xs text-white/75">
              <AlertTriangle className="mr-2 h-4 w-4 text-amber-400" />
              Insufficient sensor observations to decompose risk factors for {selectedZone.name}.
            </div>
          ) : (
            <div className="space-y-3.5">
              {risk.factors.map((f) => {
                const ratio = f.maxPoints > 0 ? Math.min(100, (f.points / f.maxPoints) * 100) : 0;
                const barColor =
                  ratio >= 75 ? '#EF4444' : ratio >= 50 ? '#F97316' : ratio >= 25 ? '#FACC15' : '#7CE0B0';
                return (
                  <div key={f.label} className="rounded-xl border border-white/15 bg-[#051822]/36 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white">{f.label}</span>
                      <span className="font-mono-num text-[#7CE0B0]">
                        {f.points} / {f.maxPoints} pts
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/14">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${ratio}%`, backgroundColor: barColor }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-white/75">{f.detail}</p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-auto rounded-xl border border-[#7CE0B0]/25 bg-[#7CE0B0]/10 p-3 flex items-start gap-2.5 text-[11px] text-white/95">
            <Info className="h-4 w-4 text-[#7CE0B0] shrink-0 mt-0.5" />
            <span>
              <strong>Health Guidance (CPCB {cpcb.label}):</strong> {cpcb.precaution}
            </span>
          </div>
        </section>
      </div>

      {/* 5-Zone Risk Ranking Table + CPCB Reference Scale */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="wa-glass lg:col-span-7 rounded-[20px] p-5 overflow-x-auto">
          <h2 className="font-display text-base font-semibold text-white mb-3">
            Bengaluru Zone Risk Ranking
          </h2>
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/15 text-[10.5px] uppercase tracking-wider text-white/65">
                <th className="py-2 pr-3">Zone</th>
                <th className="py-2 px-2">AQI (CPCB)</th>
                <th className="py-2 px-2">PM2.5</th>
                <th className="py-2 px-2">Wind</th>
                <th className="py-2 px-2">Risk Score</th>
                <th className="py-2 pl-2">Primary Driver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {rankedZones.map((z) => {
                const zCpcb = getCpcbCategory(z.aqi);
                const isSel = z.id === selectedZone.id;
                return (
                  <tr
                    key={z.id}
                    onClick={() => onSelectZone(z.id)}
                    className={`cursor-pointer transition-colors ${
                      isSel ? 'bg-white/18' : 'hover:bg-white/5'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-white">{z.name}</div>
                      <div className="text-[10.5px] text-white/65">{z.id}</div>
                    </td>
                    <td className="py-2.5 px-2 font-mono-num">
                      <span className="font-semibold text-white">{z.aqi ?? 'N/A'}</span>{' '}
                      <span className="text-[10px]" style={{ color: zCpcb.color }}>
                        {zCpcb.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-mono-num text-white/90">
                      {z.pm25 ?? 'N/A'} µg/m³
                    </td>
                    <td className="py-2.5 px-2 font-mono-num text-white/90">
                      {z.windKmh ?? 'N/A'} km/h
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className="font-mono-num font-bold"
                        style={{ color: z.risk.color }}
                      >
                        {z.risk.score ?? 'N/A'}
                      </span>
                      <span className="text-white/55 text-[10px]"> /100</span>
                    </td>
                    <td className="py-2.5 pl-2 text-[11px] text-white/82">
                      {z.risk.topDriver}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="wa-glass lg:col-span-5 rounded-[20px] p-5">
          <h2 className="font-display text-base font-semibold text-white mb-3">
            Indian CPCB AQI Reference Bands
          </h2>
          <div className="space-y-2">
            {CPCB_SCALE.map((band) => (
              <div
                key={band.label}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#051822]/36 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: band.color }}
                  />
                  <span className="font-semibold text-white">{band.label}</span>
                  <span className="text-[11px] text-white/65 truncate">· {band.desc}</span>
                </div>
                <span className="font-mono-num text-[11px] text-white/88 shrink-0">
                  {band.range}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
});
