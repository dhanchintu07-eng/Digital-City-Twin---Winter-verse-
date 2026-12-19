import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  Sun,
  Wind,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  MotionLevel,
  WeatherVisualState,
  ZoneData,
} from '../types/environment';

interface WeatherIntelligenceViewProps {
  zone: ZoneData;
  zones: ZoneData[];
  tempUnit: 'C' | 'F';
  visualOverride: WeatherVisualState;
  motionLevel: MotionLevel;
  onSelectZone: (id: ZoneData['id']) => void;
  onChangeVisualOverride: (state: WeatherVisualState) => void;
  onChangeMotionLevel: (lvl: MotionLevel) => void;
}

function WeatherGlyph({ icon, className }: { icon: ZoneData['weatherIcon']; className?: string }) {
  if (icon === 'storm') return <CloudLightning className={className} />;
  if (icon === 'rain') return <CloudRain className={className} />;
  if (icon === 'mist') return <CloudFog className={className} />;
  if (icon === 'sun') return <Sun className={className} />;
  return <Cloud className={className} />;
}

function fmtT(c: number | null, unit: 'C' | 'F'): string {
  if (c == null) return 'N/A';
  return (unit === 'C' ? c : (c * 9) / 5 + 32).toFixed(1);
}

export const WeatherIntelligenceView = memo(function WeatherIntelligenceView({
  zone,
  zones,
  tempUnit,
  visualOverride,
  motionLevel,
  onSelectZone,
  onChangeVisualOverride,
  onChangeMotionLevel,
}: WeatherIntelligenceViewProps) {
  const hourlyChartData = useMemo(
    () =>
      zone.hourlyForecast.map((h) => ({
        time: h.time,
        temp: h.tempC == null ? null : Number(fmtT(h.tempC, tempUnit)),
        humidity: h.humidity,
        wind: h.windKmh,
      })),
    [zone.hourlyForecast, tempUnit],
  );

  const visualStates: Array<{ id: WeatherVisualState; label: string }> = [
    { id: 'auto', label: 'Auto (From Data)' },
    { id: 'clear', label: 'Clear Sky' },
    { id: 'cloudy', label: 'Clouds' },
    { id: 'fog', label: 'Fog / Mist' },
    { id: 'haze', label: 'Haze / Smoke' },
    { id: 'rain', label: 'Rain' },
    { id: 'thunderstorm', label: 'Storm' },
  ];

  return (
    <div className="wa-rise flex flex-col gap-4">
      {/* Header + Zone Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Weather Intelligence · {zone.name}
          </h1>
          <p className="mt-0.5 text-xs text-white/75">
            Source: {zone.dataSource} ·{' '}
            {zone.classification === 'actual'
              ? 'Live Observations'
              : zone.classification === 'stale'
                ? 'Stale Last-Known Live'
                : 'DEMO DATA'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-white/20 bg-[#051822]/45 p-1">
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                z.id === zone.id
                  ? 'bg-white text-[#04121b] font-semibold'
                  : 'text-white/78 hover:text-white hover:bg-white/10'
              }`}
            >
              {z.short}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Atmospheric Condition Card + Visual Atmosphere Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="wa-glass rounded-[20px] p-5 lg:col-span-7 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/12 border border-white/25">
                <WeatherGlyph icon={zone.weatherIcon} className="h-9 w-9 text-[#7CE0B0]" />
              </div>
              <div>
                <div className="font-mono-num text-4xl font-semibold text-white">
                  {fmtT(zone.tempC, tempUnit)}°{tempUnit}
                </div>
                <div className="text-sm font-medium text-[#7CE0B0] mt-0.5">
                  {zone.weatherCondition}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs">
              <div className="flex items-center gap-2 text-white/88">
                <Droplets className="h-4 w-4 text-[#7CE0B0]" />
                <span>Humidity: <strong className="font-mono-num text-white">{zone.humidity ?? 'N/A'}%</strong></span>
              </div>
              <div className="flex items-center gap-2 text-white/88">
                <Wind className="h-4 w-4 text-[#22C55E]" />
                <span>Wind: <strong className="font-mono-num text-white">{zone.windKmh ?? 'N/A'} km/h</strong></span>
              </div>
              <div className="flex items-center gap-2 text-white/88">
                <Compass className="h-4 w-4 text-[#7CE0B0]" />
                <span>Direction: <strong className="font-mono-num text-white">{zone.windDirLabel} ({zone.windDirDeg ?? '--'}°)</strong></span>
              </div>
              <div className="flex items-center gap-2 text-white/88">
                <Cloud className="h-4 w-4 text-[#8BC9E8]" />
                <span>Cloud Cover: <strong className="font-mono-num text-white">{zone.cloudCoverPct ?? 'N/A'}%</strong></span>
              </div>
              <div className="flex items-center gap-2 text-white/88">
                <CloudRain className="h-4 w-4 text-[#7CE0B0]" />
                <span>Precipitation: <strong className="font-mono-num text-white">{zone.precipMm != null ? `${zone.precipMm} mm` : 'N/A'}</strong></span>
              </div>
              <div className="flex items-center gap-2 text-white/88">
                <Eye className="h-4 w-4 text-white/72" />
                <span>
                  Visibility:{' '}
                  <strong className="font-mono-num text-white">
                    {zone.visibilityKm != null ? `${zone.visibilityKm} km` : 'Unavailable'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-white/15 pt-3 text-xs text-white/75">
            {zone.visibilityKm == null
              ? 'Visibility & fog sensors are shown only when reliable measurements are provided (never invented in Demo mode).'
              : `Measured surface visibility is ${zone.visibilityKm} km under current winter air conditions.`}
          </div>
        </section>

        {/* Atmospheric Visual & Motion Controls */}
        <section className="wa-glass rounded-[20px] p-5 lg:col-span-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              Atmospheric Overlay Preview
            </h2>
            <p className="mt-1 text-xs text-white/75">
              Preview weather overlays or reduce background motion. Visual previews never modify sensor data.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {visualStates.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onChangeVisualOverride(st.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    visualOverride === st.id
                      ? 'bg-[#7CE0B0] text-[#04121b] font-semibold'
                      : 'bg-[#051822]/42 text-white/82 border border-white/15 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 border-t border-white/15 pt-3 flex items-center justify-between gap-2">
            <span className="text-xs text-white/82">Animation Motion</span>
            <div className="flex gap-1 rounded-xl bg-[#051822]/45 p-1 border border-white/15">
              {(['full', 'subtle', 'reduced'] as MotionLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => onChangeMotionLevel(lvl)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize ${
                    motionLevel === lvl
                      ? 'bg-white text-[#04121b] font-semibold'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Hourly Forecast Trajectory & 5-Day Outlook */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="wa-glass rounded-[20px] p-5 lg:col-span-7">
          <div className="flex items-center justify-between pb-3 border-b border-white/15">
            <h2 className="font-display text-sm font-semibold text-white">
              Hourly Temperature Progression
            </h2>
            <span className="text-xs text-white/68">
              {zone.classification === 'actual' ? 'Open-Meteo Forecast' : 'Sample Diurnal Cycle'}
            </span>
          </div>

          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hourlyChartData}>
                <defs>
                  <linearGradient id="wxTempGradV2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7CE0B0" stopOpacity={0.48} />
                    <stop offset="95%" stopColor="#7CE0B0" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.14)" />
                <XAxis dataKey="time" stroke="rgba(226,232,240,0.65)" fontSize={11} />
                <YAxis stroke="rgba(226,232,240,0.65)" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'rgba(6, 26, 36, 0.92)',
                    borderColor: 'rgba(255,255,255,0.4)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#fff',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="temp"
                  name={`Temp (°${tempUnit})`}
                  stroke="#7CE0B0"
                  strokeWidth={2.5}
                  fill="url(#wxTempGradV2)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {zone.hourlyForecast.map((h) => (
              <div
                key={h.time}
                className="rounded-xl bg-[#051822]/42 p-2.5 text-center border border-white/15"
              >
                <div className="font-mono-num text-[11px] text-white/72">{h.time}</div>
                <WeatherGlyph icon={h.icon} className="mx-auto my-1.5 h-4 w-4 text-[#7CE0B0]" />
                <div className="font-mono-num text-xs font-semibold text-white">
                  {fmtT(h.tempC, tempUnit)}°
                </div>
                <div className="text-[10px] text-white/65">
                  Rain {h.precipProb ?? 0}%
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="wa-glass rounded-[20px] p-5 lg:col-span-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/15">
            <h2 className="font-display text-sm font-semibold text-white">
              5-Day Weather Outlook
            </h2>
            <span className="text-xs text-white/68">Bengaluru {zone.short}</span>
          </div>

          <div className="mt-3 flex flex-col divide-y divide-white/12">
            {zone.dailyForecast.map((d) => (
              <div
                key={d.day}
                className="flex items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="w-14 font-semibold text-white">{d.day}</div>
                <div className="flex items-center gap-2 text-white/88 flex-1 min-w-0">
                  <WeatherGlyph icon={d.icon} className="h-4 w-4 shrink-0 text-[#7CE0B0]" />
                  <span className="truncate">{d.condition}</span>
                </div>
                <div className="font-mono-num text-[11px] text-[#7CE0B0] shrink-0">
                  {d.precipProb ?? 0}% rain
                </div>
                <div className="font-mono-num text-right text-white shrink-0">
                  <span className="text-white/65">{fmtT(d.minTempC, tempUnit)}°</span>
                  <span className="mx-1 text-white/45">/</span>
                  <span className="font-semibold">{fmtT(d.maxTempC, tempUnit)}°</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
});
