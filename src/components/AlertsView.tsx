import { Bell, CheckCircle2, Search, ShieldAlert } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type {
  AlertThresholdConfig,
  EnvironmentalAlert,
  ZoneData,
} from '../types/environment';

interface AlertsViewProps {
  alerts: EnvironmentalAlert[];
  thresholds: AlertThresholdConfig;
  onAcknowledgeAlert: (alertId: string) => void;
  onUpdateThresholds: (next: AlertThresholdConfig) => void;
  onInspectZone: (zoneId: ZoneData['id']) => void;
}

type AlertFilter = 'all' | 'critical' | 'warning' | 'info' | 'acknowledged';

export const AlertsView = memo(function AlertsView({
  alerts,
  thresholds,
  onAcknowledgeAlert,
  onUpdateThresholds,
  onInspectZone,
}: AlertsViewProps) {
  const [filter, setFilter] = useState<AlertFilter>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return alerts.filter((a) => {
      if (filter === 'acknowledged' && !a.acknowledged) return false;
      if (filter !== 'all' && filter !== 'acknowledged') {
        if (a.acknowledged || a.severity !== filter) return false;
      }
      if (!q) return true;
      return `${a.zoneId} ${a.zoneName} ${a.category} ${a.parameter} ${a.issue} ${a.explanation}`
        .toLowerCase()
        .includes(q);
    });
  }, [alerts, filter, search]);

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Alerts &amp; Notifications
          </h1>
          <p className="mt-0.5 text-xs text-white/75">
            Deterministic advisories tied to CPCB thresholds, particulate readings, and data-availability rules
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl border border-white/20 bg-[#051822]/45 p-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'critical', label: 'Critical' },
              { id: 'warning', label: 'Warning' },
              { id: 'info', label: 'Info' },
              { id: 'acknowledged', label: 'History' },
            ] as Array<{ id: AlertFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === f.id
                  ? 'bg-white text-[#04121b] font-semibold'
                  : 'text-white/78 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Threshold Rule Bar + Filter */}
      <section className="wa-glass rounded-[18px] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 text-white/88">
            <span>Warn AQI ≥</span>
            <input
              type="number"
              min={40}
              max={300}
              value={thresholds.aqiWarn}
              onChange={(e) =>
                onUpdateThresholds({
                  ...thresholds,
                  aqiWarn: Math.max(40, Number(e.target.value) || 100),
                })
              }
              className="font-mono-num w-16 rounded-lg bg-[#061b26]/65 px-2 py-1 text-center text-white border border-white/25 focus:border-[#7CE0B0] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-white/88">
            <span>Crit AQI ≥</span>
            <input
              type="number"
              min={60}
              max={400}
              value={thresholds.aqiCrit}
              onChange={(e) =>
                onUpdateThresholds({
                  ...thresholds,
                  aqiCrit: Math.max(60, Number(e.target.value) || 150),
                })
              }
              className="font-mono-num w-16 rounded-lg bg-[#061b26]/65 px-2 py-1 text-center text-white border border-white/25 focus:border-[#7CE0B0] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-white/88">
            <span>Warn PM2.5 ≥</span>
            <input
              type="number"
              min={15}
              max={200}
              value={thresholds.pm25Warn}
              onChange={(e) =>
                onUpdateThresholds({
                  ...thresholds,
                  pm25Warn: Math.max(15, Number(e.target.value) || 40),
                })
              }
              className="font-mono-num w-16 rounded-lg bg-[#061b26]/65 px-2 py-1 text-center text-white border border-white/25 focus:border-[#7CE0B0] focus:outline-none"
            />
          </label>
        </div>

        <div className="flex items-center gap-2 rounded-xl bg-[#051822]/45 px-3 py-1.5 border border-white/20 w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-white/65" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter zone or parameter..."
            className="w-full bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none"
          />
        </div>
      </section>

      {/* Alert List */}
      <section className="wa-glass rounded-[20px] p-5">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-white/78">
            <Bell className="h-8 w-8 text-[#7CE0B0]/70 mb-2" />
            <p className="font-semibold text-white">No alerts match the current filter</p>
            <p className="mt-1 text-white/65">
              Adjust thresholds above or switch to All to review active and acknowledged advisories.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((a) => {
              const sevColor =
                a.severity === 'critical'
                  ? '#EF4444'
                  : a.severity === 'warning'
                    ? '#F97316'
                    : '#7CE0B0';
              return (
                <div
                  key={a.id}
                  className="rounded-2xl bg-[#051822]/42 p-4 border border-white/15 flex flex-col gap-3"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className="font-semibold uppercase tracking-wide flex items-center gap-1"
                          style={{ color: sevColor }}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {a.severity}
                        </span>
                        <span className="text-white/45">·</span>
                        <span className="font-semibold text-white">
                          {a.zoneId} {a.zoneName}
                        </span>
                        <span className="text-white/45">·</span>
                        <span className="text-white/75">{a.category}</span>
                        <span className="text-white/45">·</span>
                        <span className="text-white/65 font-mono-num">{a.timestamp}</span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-white">{a.issue}</div>
                      <p className="mt-0.5 text-xs text-white/82">{a.explanation}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onInspectZone((a.zoneId as ZoneData['id']) || 'BLR-001')
                        }
                        className="rounded-xl border border-white/25 bg-white/12 px-3 py-1.5 text-xs font-medium text-white hover:border-[#7CE0B0]"
                      >
                        Inspect Zone
                      </button>
                      {!a.acknowledged ? (
                        <button
                          type="button"
                          onClick={() => onAcknowledgeAlert(a.id)}
                          className="rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#04121b] hover:bg-white/90"
                        >
                          Acknowledge
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[#22C55E] font-medium px-2">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Acked
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Parameter / Value / CPCB Basis / Precaution Row */}
                  <div className="grid grid-cols-1 gap-2 border-t border-white/12 pt-2.5 text-[11px] sm:grid-cols-4">
                    <div>
                      <div className="text-white/60">Parameter</div>
                      <div className="font-semibold text-white">{a.parameter}</div>
                    </div>
                    <div>
                      <div className="text-white/60">Observed Value</div>
                      <div className="font-mono-num font-semibold text-[#7CE0B0]">
                        {a.observedValue}
                      </div>
                    </div>
                    <div>
                      <div className="text-white/60">Threshold Basis</div>
                      <div className="text-white/88">{a.thresholdBasis}</div>
                    </div>
                    <div>
                      <div className="text-white/60">Recommended Precaution</div>
                      <div className="text-white/88">{a.precaution}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});
