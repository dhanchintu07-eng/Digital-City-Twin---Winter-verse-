import { memo, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computeCpcbDistribution } from '../data/demoDataset';
import type { TimeRange, ZoneData } from '../types/environment';

interface HistoricalAnalyticsViewProps {
  zones: ZoneData[];
  selectedZone: ZoneData;
  timeRange: TimeRange;
  tempUnit: 'C' | 'F';
  onSelectZone: (id: ZoneData['id']) => void;
  onChangeTimeRange: (range: TimeRange) => void;
}

type HistoryMetric = 'aqi' | 'pm25' | 'pm10' | 'temp' | 'humidity' | 'wind' | 'compare';

export const HistoricalAnalyticsView = memo(function HistoricalAnalyticsView({
  zones,
  selectedZone,
  timeRange,
  tempUnit,
  onSelectZone,
  onChangeTimeRange,
}: HistoricalAnalyticsViewProps) {
  const [metric, setMetric] = useState<HistoryMetric>('aqi');
  const series = selectedZone.series[timeRange];

  const chartData = useMemo(
    () =>
      series.labels.map((label, idx) => ({
        label,
        aqi: series.aqi[idx],
        pm25: series.pm25[idx],
        pm10: series.pm10[idx],
        temp:
          series.temp[idx] == null
            ? null
            : tempUnit === 'C'
              ? series.temp[idx]
              : Number((((series.temp[idx] as number) * 9) / 5 + 32).toFixed(1)),
        humidity: series.humidity[idx],
        wind: series.wind[idx],
      })),
    [series, tempUnit],
  );

  const cpcbDist = useMemo(() => computeCpcbDistribution(series.aqi), [series.aqi]);

  const compareData = useMemo(
    () =>
      zones.map((z) => ({
        zone: z.short,
        aqi: z.aqi ?? 0,
        pm25: z.pm25 ?? 0,
        pm10: z.pm10 ?? 0,
      })),
    [zones],
  );

  const metricLabel =
    metric === 'aqi'
      ? 'Air Quality Index (CPCB AQI)'
      : metric === 'pm25'
        ? 'PM2.5 (µg/m³)'
        : metric === 'pm10'
          ? 'PM10 (µg/m³)'
          : metric === 'temp'
            ? `Temperature (°${tempUnit})`
            : metric === 'humidity'
              ? 'Relative Humidity (% RH)'
              : metric === 'wind'
                ? 'Wind Speed (km/h)'
                : 'Five-Zone Pollutant Comparison';

  const hasValidPoints = chartData.some((row) =>
    metric === 'compare' ? true : row[metric as keyof typeof row] != null,
  );

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Historical Analytics · {selectedZone.name}
          </h1>
          <p className="mt-0.5 text-xs text-white/75">
            Provenance:{' '}
            <strong className={series.isSimulated ? 'text-amber-300' : 'text-[#22C55E]'}>
              {series.isSimulated
                ? 'Simulated Historical Dataset (DEMO DATA)'
                : 'Actual Open-Meteo 24h Observations'}
            </strong>
          </p>
        </div>

        <div className="flex rounded-xl border border-white/20 bg-[#051822]/45 p-1">
          {(['24h', '7d', '30d'] as TimeRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeTimeRange(r)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                timeRange === r
                  ? 'bg-white text-[#04121b] font-semibold'
                  : 'text-white/78 hover:text-white'
              }`}
            >
              {r === '24h' ? '24 Hours' : r === '7d' ? '7 Days' : '30 Days'}
            </button>
          ))}
        </div>
      </div>

      {/* CPCB Distribution Stacked Strip */}
      <section className="wa-glass rounded-[18px] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
          <span className="font-semibold text-white">CPCB Category Distribution ({timeRange})</span>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {cpcbDist.map((b) => (
              <span key={b.label} className="flex items-center gap-1 text-white/82">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: b.color }} />
                {b.label} <strong className="font-mono-num text-white">{b.pct}%</strong>
              </span>
            ))}
          </div>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#061b26]/65">
          {cpcbDist.map((b) =>
            b.pct > 0 ? (
              <div
                key={b.label}
                style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                title={`${b.label}: ${b.pct}%`}
              />
            ) : null,
          )}
        </div>
      </section>

      {/* Metric Tabs + Zone Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'aqi', label: 'AQI' },
              { id: 'pm25', label: 'PM2.5' },
              { id: 'pm10', label: 'PM10' },
              { id: 'temp', label: 'Temp' },
              { id: 'humidity', label: 'Humidity' },
              { id: 'wind', label: 'Wind' },
              { id: 'compare', label: 'Zone Compare' },
            ] as Array<{ id: HistoryMetric; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMetric(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors border ${
                metric === tab.id
                  ? 'bg-white/22 text-white border-[#7CE0B0]'
                  : 'bg-[#051822]/42 text-white/78 border-white/15 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-white/20 bg-[#051822]/45 p-1">
          {zones.map((z) => (
            <button
              key={z.id}
              type="button"
              onClick={() => onSelectZone(z.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                z.id === selectedZone.id
                  ? 'bg-[#7CE0B0] text-[#04121b] font-semibold'
                  : 'text-white/78 hover:text-white'
              }`}
            >
              {z.short}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Chart + Log */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <section className="wa-glass rounded-[20px] p-5 lg:col-span-7">
          <div className="flex items-center justify-between pb-3 border-b border-white/15">
            <h2 className="font-display text-base font-semibold text-white">
              {metricLabel}
            </h2>
            <span className="text-xs text-white/68">
              {timeRange === '24h' ? '24-Hour Window' : timeRange === '7d' ? '7-Day Trajectory' : '30-Day Trend'}
            </span>
          </div>

          <div className="mt-4 h-72 w-full">
            {!hasValidPoints ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/25 text-xs text-white/75">
                No historical telemetry available for the selected window.
              </div>
            ) : metric === 'compare' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={compareData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.14)" />
                  <XAxis dataKey="zone" stroke="rgba(226,232,240,0.7)" fontSize={12} />
                  <YAxis stroke="rgba(226,232,240,0.7)" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(6, 26, 36, 0.92)',
                      borderColor: 'rgba(255,255,255,0.45)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#fff',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="aqi" name="AQI (CPCB)" fill="#7CE0B0" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="pm25" name="PM2.5 (µg/m³)" fill="#7CE0B0" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="pm10" name="PM10 (µg/m³)" fill="#8BC9E8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="waHistGradV2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#7CE0B0" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#7CE0B0" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.14)" />
                  <XAxis dataKey="label" stroke="rgba(226,232,240,0.7)" fontSize={12} />
                  <YAxis stroke="rgba(226,232,240,0.7)" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(6, 26, 36, 0.92)',
                      borderColor: 'rgba(255,255,255,0.45)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#fff',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={metric}
                    name={metricLabel}
                    stroke="#7CE0B0"
                    strokeWidth={2.5}
                    fill="url(#waHistGradV2)"
                    connectNulls
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="wa-glass rounded-[20px] p-5 lg:col-span-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/15">
            <h2 className="font-display text-base font-semibold text-white">
              Period Readout Log
            </h2>
            <span className="text-xs text-white/68">Tabular Metrics</span>
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/15 text-[10.5px] uppercase tracking-wider text-white/65">
                  <th className="py-2">Window</th>
                  <th className="py-2 text-right">AQI</th>
                  <th className="py-2 text-right">PM2.5</th>
                  <th className="py-2 text-right">Temp</th>
                  <th className="py-2 text-right">Wind</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {chartData.map((row) => (
                  <tr key={row.label} className="hover:bg-white/5">
                    <td className="py-2.5 font-semibold text-white">{row.label}</td>
                    <td className="py-2.5 text-right font-mono-num">{row.aqi ?? 'N/A'}</td>
                    <td className="py-2.5 text-right font-mono-num">{row.pm25 ?? 'N/A'}</td>
                    <td className="py-2.5 text-right font-mono-num">
                      {row.temp != null ? `${row.temp}°` : 'N/A'}
                    </td>
                    <td className="py-2.5 text-right font-mono-num">
                      {row.wind != null ? `${row.wind} km/h` : 'N/A'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
});
