import { Bell, MapPin, MessageSquare, ArrowRight } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { computeCpcbDistribution, getCpcbCategory } from '../data/demoDataset';
import type {
  EnvironmentalAlert,
  TimeRange,
  ViewId,
  ZoneData,
} from '../types/environment';

interface RightIntelligencePanelProps {
  zones: ZoneData[];
  selectedZone: ZoneData;
  alerts: EnvironmentalAlert[];
  timeRange: TimeRange;
  onChangeTimeRange: (range: TimeRange) => void;
  onSelectZone: (zoneId: ZoneData['id']) => void;
  onNavigate: (view: ViewId) => void;
  onOpenAssistant: () => void;
}

const RANGE_LABELS: ReadonlyArray<{ id: TimeRange; label: string; title: string }> = [
  { id: '24h', label: '24h', title: 'Past 24 hours' },
  { id: '7d', label: '7d', title: 'Past 7 days' },
  { id: '30d', label: '30d', title: 'Past 30 days' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function wedgePath(cx: number, cy: number, rInner: number, rOuter: number, startAngle: number, endAngle: number) {
  const span = Math.max(0.5, Math.min(359.2, endAngle - startAngle));
  const e = startAngle + span;
  const oStart = polarToCartesian(cx, cy, rOuter, e);
  const oEnd = polarToCartesian(cx, cy, rOuter, startAngle);
  const iStart = polarToCartesian(cx, cy, rInner, startAngle);
  const iEnd = polarToCartesian(cx, cy, rInner, e);
  const largeArc = span > 180 ? 1 : 0;
  return [
    `M ${oStart.x.toFixed(2)} ${oStart.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 0 ${oEnd.x.toFixed(2)} ${oEnd.y.toFixed(2)}`,
    `L ${iStart.x.toFixed(2)} ${iStart.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 1 ${iEnd.x.toFixed(2)} ${iEnd.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function SemiConcentricArc({
  aqi,
  alertCount,
  zone,
  isSelected,
  onClick,
}: {
  aqi: number | null;
  alertCount: number;
  zone: ZoneData;
  isSelected: boolean;
  onClick: () => void;
}) {
  const cpcb = getCpcbCategory(aqi);
  const ratio = aqi == null ? 0.15 : Math.min(1, Math.max(0.14, aqi / 300));
  const outerR = 46;
  const ringRadii = [46, 38, 30, 22];
  const color = cpcb.color;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col items-center rounded-xl p-1.5 transition-colors ${
        isSelected ? 'bg-white/15 ring-1 ring-[#7CE0B0]/50' : 'hover:bg-white/5'
      }`}
      title={`Inspect ${zone.id} · ${zone.name}`}
    >
      {/* Top value + mini alert count badge matching reference */}
      <div className="flex items-center gap-1.5 mb-0.5">
        <span className="font-mono-num text-[12.5px] font-bold text-white">
          {aqi ?? 'N/A'}
        </span>
        {alertCount > 0 && (
          <span className="flex items-center gap-0.5 rounded bg-[#061b26]/75 border border-white/25 px-1 py-0.2 font-mono-num text-[9px] text-amber-300">
            <Bell className="h-2.5 w-2.5" />
            {alertCount}
          </span>
        )}
      </div>

      <svg viewBox="0 0 112 58" className="w-full max-w-[112px] h-[54px] overflow-visible">
        {ringRadii.map((r, idx) => {
          const op = idx === 0 ? 0.16 : idx === 1 ? 0.28 : idx === 2 ? 0.45 : 0.72;
          return (
            <path
              key={r}
              d={`M ${56 - r} 52 A ${r} ${r} 0 0 1 ${56 + r} 52`}
              fill="none"
              stroke={color}
              strokeWidth="6.5"
              strokeLinecap="butt"
              opacity={op}
            />
          );
        })}
        {/* Active crisp indicator rim */}
        <path
          d={`M ${56 - outerR} 52 A ${outerR} ${outerR} 0 0 1 ${56 + outerR} 52`}
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeDasharray={`${Math.round(Math.PI * outerR * ratio)} ${Math.round(Math.PI * outerR)}`}
          strokeLinecap="round"
        />
        <circle cx="56" cy="49" r="3.5" fill={isSelected ? '#7CE0B0' : '#FFFFFF'} />
      </svg>

      <div className="mt-0.5 text-[11px] font-semibold text-white truncate max-w-[96px]">
        {zone.short}
      </div>
      <div className="text-[9.5px] text-white/65 truncate max-w-[96px]">
        {cpcb.label}
      </div>
    </button>
  );
}

export const RightIntelligencePanel = memo(function RightIntelligencePanel({
  zones,
  selectedZone,
  alerts,
  timeRange,
  onChangeTimeRange,
  onSelectZone,
  onNavigate,
  onOpenAssistant,
}: RightIntelligencePanelProps) {
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);

  const seriesWindow = selectedZone.series[timeRange];
  const distribution = useMemo(
    () => computeCpcbDistribution(seriesWindow.aqi),
    [seriesWindow.aqi],
  );

  const dominantBucket = useMemo(() => {
    return [...distribution].sort((a, b) => b.pct - a.pct)[0] || distribution[0];
  }, [distribution]);

  /* Radial Rose/Wedge Geometry */
  const wedges = useMemo(() => {
    const active = distribution.filter((b) => b.pct > 0);
    if (active.length === 0) return [];
    const maxPct = Math.max(...active.map((b) => b.pct), 1);
    let cursor = -30;
    return active.map((b) => {
      const angleSpan = Math.max(24, (b.pct / 100) * 360);
      const rOuter = 30 + (b.pct / maxPct) * 28;
      const d = wedgePath(68, 68, 19, rOuter, cursor, cursor + angleSpan);
      cursor += angleSpan;
      return { ...b, d };
    });
  }, [distribution]);

  /* Pick 3 comparison zones: Hotspot, Selected/Middle, Cleanest */
  const comparisonZones = useMemo(() => {
    const sorted = [...zones]
      .filter((z) => z.aqi != null)
      .sort((a, b) => (b.aqi || 0) - (a.aqi || 0));
    if (sorted.length < 3) return zones.slice(0, 3);
    const hotspot = sorted[0];
    const cleanest = sorted[sorted.length - 1];
    let middle = selectedZone;
    if (middle.id === hotspot.id || middle.id === cleanest.id) {
      middle = sorted[Math.floor(sorted.length / 2)];
    }
    return [hotspot, middle, cleanest];
  }, [zones, selectedZone]);

  const alertCountsByZone = useMemo(() => {
    const rec: Record<string, number> = {};
    for (const a of alerts) {
      if (!a.acknowledged) {
        rec[a.zoneId] = (rec[a.zoneId] || 0) + 1;
      }
    }
    return rec;
  }, [alerts]);

  /* Capsule Bar Data (up to 10 most recent points for clarity) */
  const capsuleBars = useMemo(() => {
    const labels = seriesWindow.labels;
    const values = seriesWindow.aqi;
    const start = Math.max(0, values.length - 10);
    const slice = [];
    for (let i = start; i < values.length; i += 1) {
      const val = values[i];
      slice.push({
        label: labels[i] || `T${i}`,
        value: val,
        color: getCpcbCategory(val).color,
      });
    }
    const maxVal = Math.max(150, ...slice.map((s) => s.value || 0));
    return { slice, maxVal };
  }, [seriesWindow]);

  const activeRangeTitle = RANGE_LABELS.find((r) => r.id === timeRange)?.title || 'Past 24 hours';
  const cpcbNow = getCpcbCategory(selectedZone.aqi);

  return (
    <aside
      aria-label="Selected zone environmental intelligence"
      className="wa-glass flex flex-col overflow-hidden rounded-[20px]"
    >
      {/* Signature Magenta-to-Indigo Location Header Bar (matches reference image) */}
      <div className="wa-location-bar px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="h-4 w-4 text-white shrink-0" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-white truncate">
              {selectedZone.name}, Bengaluru
            </div>
            <div className="text-[10.5px] text-white/80 truncate">
              {selectedZone.id} · {selectedZone.corridor}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-md bg-black/25 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white">
          {selectedZone.aqi ?? 'N/A'} AQI
        </span>
      </div>

      {/* PANEL 1: Environmental History */}
      <section className="px-4 py-3.5 border-b border-white/15">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-white leading-tight">
              History
            </h3>
            <p className="text-[11px] text-white/68">CPCB air quality breakdown</p>
          </div>
          <div className="flex items-center gap-0.5 rounded-lg bg-[#051822]/45 p-0.5 border border-white/15">
            {RANGE_LABELS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChangeTimeRange(r.id)}
                className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  timeRange === r.id
                    ? 'bg-white text-[#04121b] font-semibold'
                    : 'text-white/72 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-12 items-center gap-2">
          {/* Category Breakdown List */}
          <div className="col-span-6 space-y-1.5">
            {distribution.map((item) => {
              const isActive = hoveredBucket === item.label || (!hoveredBucket && item.label === dominantBucket.label);
              return (
                <div
                  key={item.label}
                  onMouseEnter={() => setHoveredBucket(item.label)}
                  onMouseLeave={() => setHoveredBucket(null)}
                  className={`flex items-center justify-between rounded-md px-1.5 py-0.5 text-[11px] transition-colors cursor-default ${
                    isActive ? 'bg-white/10 text-white font-semibold' : 'text-white/78'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono-num ml-1">{item.pct}%</span>
                </div>
              );
            })}
          </div>

          {/* Radial Rose/Wedge Chart */}
          <div className="col-span-6 flex flex-col items-center">
            <div className="relative h-[132px] w-[132px]">
              <svg viewBox="0 0 136 136" className="h-full w-full" role="img" aria-label="CPCB air quality radial distribution">
                <circle cx="68" cy="68" r="56" fill="none" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" />
                {wedges.map((w) => (
                  <path
                    key={w.label}
                    d={w.d}
                    fill={w.color}
                    fillOpacity={hoveredBucket && hoveredBucket !== w.label ? 0.32 : 0.9}
                    stroke="#07202b"
                    strokeWidth="1.5"
                    className="transition-opacity cursor-pointer"
                    onMouseEnter={() => setHoveredBucket(w.label)}
                    onMouseLeave={() => setHoveredBucket(null)}
                  />
                ))}
                <circle cx="68" cy="68" r="19" fill="#0a2531" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
                <text
                  x="68"
                  y="66"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {hoveredBucket
                    ? `${distribution.find((d) => d.label === hoveredBucket)?.pct ?? 0}%`
                    : `${dominantBucket.pct}%`}
                </text>
                <text
                  x="68"
                  y="76"
                  textAnchor="middle"
                  fill="rgba(226,232,240,0.75)"
                  fontSize="6.8"
                  fontWeight="600"
                >
                  {(hoveredBucket || dominantBucket.label).slice(0, 8).toUpperCase()}
                </text>
              </svg>
            </div>
            <span className="text-[10px] text-white/65 -mt-1">{activeRangeTitle}</span>
          </div>
        </div>
      </section>

      {/* PANEL 2: Neighbourhood Comparison (3 Concentric Semi-Circular Gauges) */}
      <section className="px-4 py-3.5 border-b border-white/15">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="font-display text-[15.5px] font-semibold text-white leading-tight">
              Neighbourhood Comparison
            </h3>
            <p className="text-[10.5px] text-white/68">AQI &amp; active alerts (Hotspot · Selected · Cleanest)</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('zones')}
            className="flex items-center gap-0.5 text-[10.5px] font-medium text-[#7CE0B0] hover:underline whitespace-nowrap shrink-0"
          >
            All 5 <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {comparisonZones.map((z) => (
            <SemiConcentricArc
              key={z.id}
              zone={z}
              aqi={z.aqi}
              alertCount={alertCountsByZone[z.id] || 0}
              isSelected={z.id === selectedZone.id}
              onClick={() => onSelectZone(z.id)}
            />
          ))}
        </div>
      </section>

      {/* PANEL 3: Location Insights (Neon Capsule Bars + Vertical Rainbow Scale) */}
      <section className="px-4 py-3.5 flex-1 flex flex-col justify-between gap-2.5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-[15.5px] font-semibold text-white leading-tight">
              Location Insights
            </h3>
            <span className="rounded-md bg-white/18 border border-white/25 px-1.5 py-0.5 text-[10px] font-medium text-[#7CE0B0]">
              {selectedZone.classification === 'actual'
                ? 'Live'
                : selectedZone.classification === 'stale'
                  ? 'Stale'
                  : 'Demo'}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-12 gap-2.5 items-end">
            {/* Hollow Neon-Outlined Vertical Capsule Bars (matches reference) */}
            <div className="col-span-8">
              <div className="flex h-[96px] items-end justify-between gap-1 rounded-xl border border-white/15 bg-[#051822]/42 px-2 pb-2 pt-3">
                {capsuleBars.slice.map((bar, idx) => {
                  const pct = bar.value == null ? 10 : Math.max(14, Math.min(100, (bar.value / capsuleBars.maxVal) * 100));
                  return (
                    <div
                      key={`${bar.label}-${idx}`}
                      className="flex flex-1 flex-col items-center justify-end h-full group"
                      title={`${bar.label}: ${bar.value ?? 'N/A'} AQI`}
                    >
                      <div
                        className="w-full max-w-[11px] rounded-full border-2 bg-transparent transition-all duration-200 group-hover:scale-y-105"
                        style={{
                          height: `${pct}%`,
                          borderColor: bar.color,
                          boxShadow: `0 0 8px ${bar.color}55`,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex items-center justify-between px-1 font-mono-num text-[9px] text-white/60">
                <span>{capsuleBars.slice[0]?.label}</span>
                <span>AQI ({timeRange})</span>
                <span>{capsuleBars.slice[capsuleBars.slice.length - 1]?.label}</span>
              </div>
            </div>

            {/* Vertical Rainbow Category Bar + Dominant Pollutants */}
            <div className="col-span-4 flex flex-col justify-between gap-2">
              <div className="flex items-stretch gap-2">
                <div
                  className="w-2 rounded-full shrink-0"
                  style={{
                    background:
                      'linear-gradient(180deg, #EF4444 0%, #F97316 30%, #FACC15 58%, #84CC16 80%, #22C55E 100%)',
                  }}
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-[9.5px] text-white/68">Mostly:</div>
                  <div
                    className="text-[12.5px] font-bold truncate"
                    style={{ color: dominantBucket.color }}
                  >
                    {dominantBucket.label}
                  </div>
                  <div className="font-mono-num text-[14px] font-bold text-white">
                    {dominantBucket.pct}%
                  </div>
                  <div className="text-[9px] text-white/60">of readings</div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="flex-1 rounded-md border border-blue-400/35 bg-blue-500/20 py-0.5 text-center font-mono-num text-[9.5px] font-semibold text-blue-200">
                  PM2.5
                </span>
                <span className="flex-1 rounded-md border border-white/30 bg-white/18 py-0.5 text-center font-mono-num text-[9.5px] font-semibold text-white/85">
                  PM10
                </span>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[11px] leading-snug text-white/78">
          {cpcbNow.precaution}
        </p>

        <button
          type="button"
          onClick={onOpenAssistant}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#7CE0B0]/35 bg-[#7CE0B0]/10 px-3 py-1.5 text-[11.5px] font-semibold text-[#7CE0B0] hover:bg-[#7CE0B0]/20 transition-colors"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Ask WINTER Intelligence about {selectedZone.short}
        </button>
      </section>
    </aside>
  );
});
