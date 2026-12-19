import {
  ArrowRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Droplets,
  MapPin,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import { BengaluruMapCard, type MapThemeMode } from './BengaluruMapCard';
import { RightIntelligencePanel } from './RightIntelligencePanel';
import type {
  EnvironmentOverviewPayload,
  MapLayerParam,
  TimeRange,
  ViewId,
  ZoneData,
} from '../types/environment';

interface OverviewViewProps {
  overview: EnvironmentOverviewPayload;
  selectedZone: ZoneData;
  mapLayer: MapLayerParam;
  timeRange: TimeRange;
  tempUnit: 'C' | 'F';
  forceOfflineSvg: boolean;
  quotaExceeded: boolean;
  hasSharedApiProvider: boolean;
  mapTheme?: MapThemeMode;
  cvdSafe?: boolean;
  onSelectZone: (zoneId: ZoneData['id']) => void;
  onChangeLayer: (layer: MapLayerParam) => void;
  onChangeTimeRange: (range: TimeRange) => void;
  onToggleOfflineSvg: () => void;
  onChangeMapTheme?: (theme: MapThemeMode) => void;
  onToggleCvdSafe?: () => void;
  onNavigate: (view: ViewId) => void;
  onOpenAssistant: () => void;
}

type WaveMetric = 'temp' | 'aqi' | 'pm25';

function WeatherGlyph({ icon, className }: { icon: ZoneData['weatherIcon']; className?: string }) {
  if (icon === 'storm') return <CloudLightning className={className} />;
  if (icon === 'rain') return <CloudRain className={className} />;
  if (icon === 'mist') return <CloudFog className={className} />;
  if (icon === 'sun') return <Sun className={className} />;
  return <Cloud className={className} />;
}

function fmtTempNum(c: number | null, unit: 'C' | 'F'): string {
  if (c == null) return '—';
  return `${Math.round(unit === 'C' ? c : (c * 9) / 5 + 32)}`;
}

function buildHeroHeadline(zone: ZoneData): [string, string] {
  const cpcb = getCpcbCategory(zone.aqi);
  if (zone.weatherIcon === 'storm') return ['Thunderstorm', 'with Heavy Rain'];
  if (zone.weatherIcon === 'rain') return ['Rain Showers', `with ${cpcb.label} Air`];
  if (zone.weatherIcon === 'mist') return ['Cool Mist', `with ${cpcb.label} Air`];
  if (zone.aqi != null && zone.aqi >= 151) return ['Urban Haze', `with ${zone.weatherCondition}`];
  if (zone.weatherIcon === 'sun') return ['Clear Skies', `with ${cpcb.label} Air`];
  return [zone.weatherCondition.split(' ').slice(0, 2).join(' ') || 'Cloudy Skies', `with ${cpcb.label} Air`];
}

/* Smooth Catmull-Rom-inspired cubic Bezier path for the Aurora Weather wave chart */
function buildSmoothWavePaths(values: Array<number | null>): {
  strokePath: string;
  fillPath: string;
  points: Array<{ x: number; y: number }>;
} {
  const width = 835;
  const topPad = 42;
  const bottomPad = 174;
  const numeric = values.filter((v): v is number => v != null && Number.isFinite(v));
  const minVal = numeric.length ? Math.min(...numeric) : 0;
  const maxVal = numeric.length ? Math.max(...numeric) : 100;
  const span = Math.max(1, maxVal - minVal);
  const count = Math.max(2, values.length);

  const points = values.map((v, idx) => {
    const x = (idx / (count - 1)) * width;
    const norm = v == null ? 0.5 : (v - minVal) / span;
    const y = bottomPad - norm * (bottomPad - topPad);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  if (points.length < 2) {
    return { strokePath: `M0,120 L${width},120`, fillPath: `M0,120 L${width},120 L${width},230 L0,230 Z`, points: [] };
  }

  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = Number(((p0.x + p1.x) / 2).toFixed(1));
    d += ` C${cx},${p0.y} ${cx},${p1.y} ${p1.x},${p1.y}`;
  }

  const fillPath = `${d} L${width},230 L0,230 Z`;
  return { strokePath: d, fillPath, points };
}

export const OverviewView = memo(function OverviewView({
  overview,
  selectedZone,
  mapLayer,
  timeRange,
  tempUnit,
  forceOfflineSvg,
  quotaExceeded,
  hasSharedApiProvider,
  mapTheme,
  cvdSafe,
  onSelectZone,
  onChangeLayer,
  onChangeTimeRange,
  onToggleOfflineSvg,
  onChangeMapTheme,
  onToggleCvdSafe,
  onNavigate,
  onOpenAssistant,
}: OverviewViewProps) {
  const [waveMetric, setWaveMetric] = useState<WaveMetric>('temp');

  const cpcb = useMemo(() => getCpcbCategory(selectedZone.aqi), [selectedZone.aqi]);
  const [line1, line2] = useMemo(() => buildHeroHeadline(selectedZone), [selectedZone]);
  const otherZones = useMemo(
    () => overview.zones.filter((z) => z.id !== selectedZone.id),
    [overview.zones, selectedZone.id],
  );
  const leadInsight = overview.insights[0];

  /* Prepare up to 6 clean slots for the signature Aurora Wave Chart */
  const waveData = useMemo(() => {
    const win = selectedZone.series[timeRange];
    const rawValues =
      waveMetric === 'temp'
        ? win.temp.map((t) => (t == null ? null : tempUnit === 'C' ? t : (t * 9) / 5 + 32))
        : waveMetric === 'aqi'
          ? win.aqi
          : win.pm25;

    const total = Math.max(1, win.labels.length);
    const maxSlots = 6;
    const step = total > maxSlots ? (total - 1) / (maxSlots - 1) : 1;
    const indices: number[] = [];
    for (let i = 0; i < Math.min(total, maxSlots); i += 1) {
      indices.push(Math.round(i * step));
    }

    const slots = indices.map((idx, slotPos) => {
      const val = rawValues[idx] ?? null;
      const forecastMatch = selectedZone.hourlyForecast[slotPos % selectedZone.hourlyForecast.length];
      return {
        label: win.labels[idx] || `T${idx + 1}`,
        val,
        display:
          val == null
            ? '—'
            : waveMetric === 'temp'
              ? `${Math.round(val)}°`
              : `${Math.round(val)}`,
        icon: forecastMatch?.icon || selectedZone.weatherIcon,
        isActive: idx === win.peakIdx || slotPos === Math.min(indices.length - 1, Math.floor(indices.length / 2)),
      };
    });

    const paths = buildSmoothWavePaths(slots.map((s) => s.val));
    return { slots, ...paths };
  }, [selectedZone, timeRange, waveMetric, tempUnit]);

  const blurbText = useMemo(() => {
    const tempStr =
      selectedZone.tempC == null
        ? 'Temperature unavailable.'
        : `Temp around ${fmtTempNum(selectedZone.tempC, tempUnit)}°${tempUnit}.`;
    const windStr =
      selectedZone.windKmh == null
        ? 'Wind reading unavailable.'
        : `Wind from ${selectedZone.windDirLabel} at ${selectedZone.windKmh} km/h.`;
    return `${selectedZone.corridor}. Air quality is ${cpcb.label} (${selectedZone.aqi ?? 'N/A'} AQI, PM2.5 ${selectedZone.pm25 ?? 'N/A'} µg/m³). ${tempStr} ${windStr} ${cpcb.precaution}`;
  }, [selectedZone, cpcb, tempUnit]);

  return (
    <div className="flex flex-col gap-5">
      {/* ══════════════════════════════════════════════════════════════════
          AURORA WEATHER LIQUID-GLASS HERO STAGE (Above-the-Fold Composition)
         ══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-stretch">
        {/* LEFT COLUMN: Hero Typography + Self-Drawing Wave Forecast Chart */}
        <div className="xl:col-span-8 flex flex-col justify-between gap-6 pt-3 sm:pt-6">
          {/* Hero Block */}
          <div className="max-w-[640px] px-1">
            <div className="wa-glass-chip wa-sheen inline-flex items-center gap-2 rounded-full px-4 h-9 text-[13px] font-medium text-white/95 mb-4">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: cpcb.color }}
              />
              <span>Air &amp; Weather Forecast</span>
              <span className="text-white/45">·</span>
              <span className="font-mono-num text-white/85 text-xs">{selectedZone.id}</span>
            </div>

            <h1
              key={`${selectedZone.id}-${line1}`}
              className="font-display font-medium text-white text-[42px] leading-[1.1] tracking-[-0.015em] sm:text-[56px] lg:text-[62px] lg:leading-[1.12]"
            >
              <span className="wa-mask-line">
                <span style={{ animationDelay: '0.06s' }}>{line1}</span>
              </span>
              <span className="wa-mask-line">
                <span style={{ animationDelay: '0.16s' }}>{line2}</span>
              </span>
            </h1>

            <p
              className="wa-rise mt-4 max-w-[540px] text-[14.5px] leading-[1.6] font-medium text-white/90 sm:text-[15.2px]"
              style={{ animationDelay: '0.26s' }}
            >
              {blurbText}
            </p>
          </div>

          {/* Signature Aurora Wave Forecast Strip */}
          <section
            aria-label="Interactive environmental wave forecast"
            className="wa-rise flex flex-col gap-3 pt-2"
            style={{ animationDelay: '0.32s' }}
          >
            {/* Subtle Metric & Range Toggle Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1 rounded-full wa-glass-dark p-1">
                {(
                  [
                    { id: 'temp', label: `Temp (°${tempUnit})` },
                    { id: 'aqi', label: 'CPCB AQI' },
                    { id: 'pm25', label: 'PM2.5' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWaveMetric(opt.id)}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                      waveMetric === opt.id
                        ? 'bg-white text-[#04121b] font-semibold'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 rounded-full wa-glass-dark p-1">
                {(['24h', '7d', '30d'] as TimeRange[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onChangeTimeRange(r)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      timeRange === r
                        ? 'bg-white/25 text-white font-semibold'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {/* Large Value + Icon Strip above Wave */}
            <div className="grid grid-cols-6 gap-1 px-2 sm:px-4">
              {waveData.slots.map((slot, i) => (
                <div
                  key={`${slot.label}-${i}`}
                  className="flex items-center justify-center gap-1 sm:gap-1.5 text-white"
                >
                  <span className="font-mono-num text-[22px] sm:text-[32px] lg:text-[35px] font-normal tracking-[-0.03em] leading-none">
                    {slot.display}
                  </span>
                  <WeatherGlyph
                    icon={slot.icon}
                    className="h-4 w-4 sm:h-5 sm:w-5 text-white/85 shrink-0"
                  />
                </div>
              ))}
            </div>

            {/* Self-Drawing Liquid-Glass Cubic Wave SVG Chart */}
            <div className="relative h-[165px] sm:h-[205px] w-full overflow-hidden rounded-[22px] border border-white/15 bg-gradient-to-b from-white/[0.04] to-transparent">
              <svg
                key={`${selectedZone.id}-${waveMetric}-${timeRange}-${tempUnit}`}
                viewBox="0 0 835 230"
                preserveAspectRatio="none"
                className="h-full w-full"
                role="img"
                aria-label={`${waveMetric.toUpperCase()} wave trajectory for ${selectedZone.name}`}
              >
                <defs>
                  <linearGradient id="waWaveStroke" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
                    <stop offset="22%" stopColor="#FFFFFF" stopOpacity="0.95" />
                    <stop offset="78%" stopColor="#FFFFFF" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.5" />
                  </linearGradient>
                  <linearGradient id="waWaveFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.30" />
                    <stop offset="65%" stopColor="#FFFFFF" stopOpacity="0.10" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.01" />
                  </linearGradient>
                  <mask id="waWaveFade">
                    <rect width="835" height="230" fill="url(#waWaveFill)" />
                  </mask>
                  <clipPath id="waWaveClip">
                    <rect className="wa-wave-fill-clip" x="0" y="0" width="835" height="230" />
                  </clipPath>
                </defs>

                {/* Translucent White Fill wiped left -> right behind pen */}
                <path
                  d={waveData.fillPath}
                  fill="url(#waWaveFill)"
                  clipPath="url(#waWaveClip)"
                />

                {/* 3-Layer Luminous White Strokes matching Aurora Weather */}
                <path
                  d={waveData.strokePath}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.17"
                  strokeWidth="6.2"
                  strokeLinecap="round"
                  pathLength="1"
                  className="wa-wave-draw"
                />
                <path
                  d={waveData.strokePath}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity="0.26"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                  pathLength="1"
                  className="wa-wave-draw"
                />
                <path
                  d={waveData.strokePath}
                  fill="none"
                  stroke="url(#waWaveStroke)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  pathLength="1"
                  className="wa-wave-draw"
                />
              </svg>

              {/* Time / Window Labels tucked cleanly at bottom of wave */}
              <div className="pointer-events-none absolute inset-x-0 bottom-3 grid grid-cols-6 gap-1 px-2 sm:px-4 text-center">
                {waveData.slots.map((slot, i) => (
                  <span
                    key={`lbl-${slot.label}-${i}`}
                    className={`text-[12px] sm:text-[15px] tracking-[-0.01em] truncate ${
                      slot.isActive
                        ? 'font-semibold text-white'
                        : 'font-medium text-white/80'
                    }`}
                  >
                    {slot.label}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Aurora Liquid-Glass Cards Rail (Card A Big + 4 Zone Rows) */}
        <aside
          aria-label="Bengaluru monitoring zones summary"
          className="xl:col-span-4 flex flex-col gap-3.5"
        >
          {/* Card A — Big Frosted Liquid-Glass Featured Zone Card */}
          <div className="wa-glass wa-sheen wa-slide-r rounded-[26px] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[16px] font-semibold text-white">
                  <MapPin className="h-4 w-4 text-white/90 shrink-0" />
                  <span className="truncate">{selectedZone.name}</span>
                </div>
                <div className="text-xs text-white/75 mt-0.5 truncate">
                  {selectedZone.id} · {selectedZone.weatherCondition}
                </div>
              </div>
              <span
                className="shrink-0 rounded-full border border-white/25 bg-black/20 px-2.5 py-1 text-[11px] font-semibold"
                style={{ color: cpcb.color }}
              >
                {selectedZone.aqi ?? 'N/A'} AQI · {cpcb.label}
              </span>
            </div>

            {/* Signature Giant Temp Readout */}
            <div className="flex items-end justify-between gap-3 py-1">
              <div className="flex items-start font-display leading-none text-white">
                <span className="font-mono-num text-[72px] sm:text-[84px] font-medium tracking-[-0.055em] leading-[0.9]">
                  {fmtTempNum(selectedZone.tempC, tempUnit)}°
                </span>
                <span className="mt-1.5 ml-1 text-[28px] italic font-normal text-white/90">
                  {tempUnit}
                </span>
              </div>
              <WeatherGlyph
                icon={selectedZone.weatherIcon}
                className="h-12 w-12 text-white/90 mb-1 shrink-0"
              />
            </div>

            {/* Exact 3-Metric Row (Wind | Humidity | PM2.5) */}
            <div className="grid grid-cols-3 gap-2 border-t border-white/20 pt-3.5 text-white">
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1 text-[11px] text-white/75">
                  <Wind className="h-3.5 w-3.5" /> Wind
                </span>
                <span className="font-mono-num text-[14px] font-semibold">
                  {selectedZone.windKmh ?? '—'} km/h
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1 text-[11px] text-white/75">
                  <Droplets className="h-3.5 w-3.5" /> Humidity
                </span>
                <span className="font-mono-num text-[14px] font-semibold">
                  {selectedZone.humidity ?? '—'}%
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1 text-[11px] text-white/75">
                  <Sparkles className="h-3.5 w-3.5" /> PM2.5
                </span>
                <span className="font-mono-num text-[14px] font-semibold">
                  {selectedZone.pm25 ?? '—'} µg/m³
                </span>
              </div>
            </div>
          </div>

          {/* Cards B–E — Clickable Liquid-Glass Zone Rows */}
          <div className="flex flex-col gap-2.5">
            {otherZones.map((zone, idx) => {
              const zCpcb = getCpcbCategory(zone.aqi);
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => onSelectZone(zone.id)}
                  style={{ animationDelay: `${0.14 + idx * 0.08}s` }}
                  className="wa-glass wa-glass-interactive wa-slide-r flex items-center justify-between gap-3 rounded-[22px] px-5 py-3.5 text-left w-full"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-white/75">
                      Bengaluru · {zone.id}
                    </div>
                    <div className="text-[16px] font-semibold text-white truncate leading-snug">
                      {zone.name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11.5px] text-white/80 mt-0.5">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: zCpcb.color }}
                      />
                      <span className="truncate">
                        {zCpcb.label} ({zone.aqi ?? 'N/A'} AQI) · {zone.weatherCondition}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-white">
                    <span className="font-mono-num text-[28px] font-medium tracking-[-0.03em] leading-none">
                      {fmtTempNum(zone.tempC, tempUnit)}°
                    </span>
                    <WeatherGlyph icon={zone.weatherIcon} className="h-5 w-5 text-white/90" />
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Grounded Quick Insight Banner */}
      {leadInsight && (
        <div className="wa-glass flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-5 py-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Sparkles className="h-4 w-4 text-[#7CE0B0] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-white truncate">
                {leadInsight.title}
              </div>
              <div className="text-[12px] text-white/80 truncate">
                {leadInsight.summary}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {overview.provenance.isStale && (
              <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-100">
                Stale live reading
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="wa-glass-tool flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold text-white whitespace-nowrap"
            >
              Reports &amp; Insights <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          BELOW-THE-FOLD: Interactive 7-Layer Map + Zone Intelligence Panel
         ══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-stretch">
        <div className="xl:col-span-8 flex flex-col">
          <BengaluruMapCard
            zones={overview.zones}
            selectedZone={selectedZone}
            mapLayer={mapLayer}
            tempUnit={tempUnit}
            forceOfflineSvg={forceOfflineSvg}
            quotaExceeded={quotaExceeded}
            provenance={overview.provenance}
            hasSharedApiProvider={hasSharedApiProvider}
            deferUntilVisible
            mapTheme={mapTheme}
            cvdSafe={cvdSafe}
            onSelectZone={onSelectZone}
            onChangeLayer={onChangeLayer}
            onToggleOfflineSvg={onToggleOfflineSvg}
            onChangeMapTheme={onChangeMapTheme}
            onToggleCvdSafe={onToggleCvdSafe}
            onToggleFullscreen={() => onNavigate('map')}
          />
        </div>

        <div className="xl:col-span-4 flex flex-col">
          <RightIntelligencePanel
            zones={overview.zones}
            selectedZone={selectedZone}
            alerts={overview.alerts}
            timeRange={timeRange}
            onChangeTimeRange={onChangeTimeRange}
            onSelectZone={onSelectZone}
            onNavigate={onNavigate}
            onOpenAssistant={onOpenAssistant}
          />
        </div>
      </div>
    </div>
  );
});
