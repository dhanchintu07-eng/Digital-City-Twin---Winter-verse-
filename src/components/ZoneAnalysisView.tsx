import { Download, Flame, Leaf } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import type { ZoneData } from '../types/environment';

interface ZoneAnalysisViewProps {
  zones: ZoneData[];
  selectedZone: ZoneData;
  tempUnit: 'C' | 'F';
  onSelectZone: (id: ZoneData['id']) => void;
}

function fmtT(c: number | null, unit: 'C' | 'F'): string {
  if (c == null) return 'N/A';
  return `${(unit === 'C' ? c : (c * 9) / 5 + 32).toFixed(1)}°${unit}`;
}

export const ZoneAnalysisView = memo(function ZoneAnalysisView({
  zones,
  selectedZone,
  tempUnit,
  onSelectZone,
}: ZoneAnalysisViewProps) {
  const { hotspot, cleanest, maxAqi, maxPm25 } = useMemo(() => {
    const valid = zones.filter((z) => z.aqi != null);
    const sorted = [...valid].sort((a, b) => (b.aqi || 0) - (a.aqi || 0));
    return {
      hotspot: sorted[0] || zones[0],
      cleanest: sorted[sorted.length - 1] || zones[0],
      maxAqi: Math.max(150, ...zones.map((z) => z.aqi || 0)),
      maxPm25: Math.max(80, ...zones.map((z) => z.pm25 || 0)),
    };
  }, [zones]);

  const handleDownloadCsv = useCallback(() => {
    const header = [
      'ZoneID',
      'ZoneName',
      'Classification',
      'AQI_CPCB',
      'CPCB_Category',
      'PM25_ugm3',
      'PM10_ugm3',
      'Temp_C',
      'Humidity_Pct',
      'Wind_kmh',
      'AppRiskScore',
      'RiskCategory',
      'CompletenessPct',
    ];
    const rows = zones.map((z) => [
      z.id,
      `"${z.name}"`,
      z.classification,
      z.aqi ?? 'N/A',
      `"${getCpcbCategory(z.aqi).label}"`,
      z.pm25 ?? 'N/A',
      z.pm10 ?? 'N/A',
      z.tempC ?? 'N/A',
      z.humidity ?? 'N/A',
      z.windKmh ?? 'N/A',
      z.risk.score ?? 'Insufficient data',
      `"${z.risk.category}"`,
      z.risk.completenessPct,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'winter-air-bengaluru-zones.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [zones]);

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Neighbourhood Comparison
          </h1>
          <p className="mt-0.5 text-xs text-white/75">
            Side-by-side comparison of AQI, particulate burden, weather, and risk across all five Bengaluru monitoring zones
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCsv}
          className="flex items-center gap-2 rounded-xl border border-white/25 bg-white/12 px-3.5 py-2 text-xs font-medium text-white hover:border-[#7CE0B0] transition-colors"
        >
          <Download className="h-3.5 w-3.5 text-[#7CE0B0]" />
          Export Zone CSV
        </button>
      </div>

      {/* Hotspot vs Cleanest Callouts */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          type="button"
          onClick={() => onSelectZone(hotspot.id)}
          className="wa-glass rounded-[18px] p-4 text-left flex items-center justify-between gap-3 hover:border-orange-400/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 border border-orange-400/35">
              <Flame className="h-5 w-5 text-orange-400" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] uppercase tracking-wider text-orange-300 font-semibold">
                Highest Pollution Hotspot
              </div>
              <div className="text-base font-semibold text-white truncate">
                {hotspot.name} ({hotspot.id})
              </div>
              <div className="text-[11px] text-white/68 truncate">{hotspot.corridor}</div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono-num text-2xl font-bold text-white">
              {hotspot.aqi ?? 'N/A'}
            </div>
            <div className="text-[10.5px] font-semibold text-orange-300">
              CPCB {getCpcbCategory(hotspot.aqi).label}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectZone(cleanest.id)}
          className="wa-glass rounded-[18px] p-4 text-left flex items-center justify-between gap-3 hover:border-[#22C55E]/50 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#22C55E]/20 border border-[#22C55E]/35">
              <Leaf className="h-5 w-5 text-[#22C55E]" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] uppercase tracking-wider text-[#22C55E] font-semibold">
                Cleanest Monitored Air
              </div>
              <div className="text-base font-semibold text-white truncate">
                {cleanest.name} ({cleanest.id})
              </div>
              <div className="text-[11px] text-white/68 truncate">{cleanest.corridor}</div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="font-mono-num text-2xl font-bold text-white">
              {cleanest.aqi ?? 'N/A'}
            </div>
            <div className="text-[10.5px] font-semibold text-[#22C55E]">
              CPCB {getCpcbCategory(cleanest.aqi).label}
            </div>
          </div>
        </button>
      </div>

      {/* Side-by-Side Comparison Bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="wa-glass rounded-[20px] p-5">
          <h2 className="font-display text-base font-semibold text-white pb-3 border-b border-white/15">
            CPCB AQI Comparison (Lower is Cleaner)
          </h2>
          <div className="mt-4 space-y-3">
            {zones.map((z) => {
              const cpcb = getCpcbCategory(z.aqi);
              const pct = z.aqi == null ? 0 : Math.min(100, (z.aqi / maxAqi) * 100);
              const isSel = z.id === selectedZone.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => onSelectZone(z.id)}
                  className={`w-full rounded-xl p-2.5 text-left border transition-colors ${
                    isSel
                      ? 'bg-white/18 border-[#7CE0B0]/60'
                      : 'bg-[#051822]/38 border-white/10 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {z.id} · {z.name}
                    </span>
                    <span className="font-mono-num font-semibold" style={{ color: cpcb.color }}>
                      {z.aqi ?? 'N/A'} · {cpcb.label}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-full bg-white/14 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: cpcb.color }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="wa-glass rounded-[20px] p-5">
          <h2 className="font-display text-base font-semibold text-white pb-3 border-b border-white/15">
            PM2.5 Fine Particulate Load (µg/m³)
          </h2>
          <div className="mt-4 space-y-3">
            {zones.map((z) => {
              const pct = z.pm25 == null ? 0 : Math.min(100, (z.pm25 / maxPm25) * 100);
              const isSel = z.id === selectedZone.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => onSelectZone(z.id)}
                  className={`w-full rounded-xl p-2.5 text-left border transition-colors ${
                    isSel
                      ? 'bg-white/18 border-[#7CE0B0]/60'
                      : 'bg-[#051822]/38 border-white/10 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">
                      {z.id} · {z.name}
                    </span>
                    <span className="font-mono-num font-semibold text-[#7CE0B0]">
                      {z.pm25 ?? 'N/A'} µg/m³
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full rounded-full bg-white/14 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#7CE0B0] to-[#8BC9E8] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Comparative Telemetry Matrix */}
      <section className="wa-glass rounded-[20px] p-5">
        <div className="flex items-center justify-between pb-3 border-b border-white/15">
          <h2 className="font-display text-base font-semibold text-white">
            Comparative Telemetry Matrix
          </h2>
          <span className="text-xs text-white/68">Click any row to select zone</span>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/15 text-[10.5px] uppercase tracking-wider text-white/65">
                <th className="py-2.5 pr-3">Zone</th>
                <th className="py-2.5 text-right pr-3">AQI (CPCB)</th>
                <th className="py-2.5 text-right pr-3">PM2.5</th>
                <th className="py-2.5 text-right pr-3">PM10</th>
                <th className="py-2.5 text-right pr-3">Temp</th>
                <th className="py-2.5 text-right pr-3">Humidity</th>
                <th className="py-2.5 text-right pr-3">Wind</th>
                <th className="py-2.5 text-right">Risk Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {zones.map((z) => {
                const cpcb = getCpcbCategory(z.aqi);
                return (
                  <tr
                    key={z.id}
                    onClick={() => onSelectZone(z.id)}
                    className={`cursor-pointer transition-colors ${
                      z.id === selectedZone.id ? 'bg-white/18' : 'hover:bg-white/5'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      <span className="font-mono-num font-semibold text-[#7CE0B0] mr-2">
                        {z.id}
                      </span>
                      <span className="text-white font-medium">{z.name}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      <span className="font-semibold text-white">{z.aqi ?? 'N/A'}</span>{' '}
                      <span className="text-[10px]" style={{ color: cpcb.color }}>
                        {cpcb.label}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      {z.pm25 != null ? `${z.pm25} µg/m³` : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      {z.pm10 != null ? `${z.pm10} µg/m³` : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      {fmtT(z.tempC, tempUnit)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      {z.humidity != null ? `${z.humidity}%` : 'N/A'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">
                      {z.windKmh != null ? `${z.windKmh} km/h ${z.windDirLabel}` : 'N/A'}
                    </td>
                    <td
                      className="py-2.5 text-right font-mono-num font-semibold"
                      style={{ color: z.risk.color }}
                    >
                      {z.risk.score == null ? 'Insufficient' : `${z.risk.score}/100`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
});
