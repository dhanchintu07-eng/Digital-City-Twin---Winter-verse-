import { Bell, MessageSquare, RefreshCw, Thermometer } from 'lucide-react';
import { memo, useMemo } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import type {
  DataMode,
  DataProvenance,
  EnvironmentOverviewPayload,
  ZoneData,
} from '../types/environment';

interface TopBarProps {
  overview: EnvironmentOverviewPayload;
  selectedZone: ZoneData;
  provenance: DataProvenance;
  dataMode: DataMode;
  isLoading: boolean;
  tempUnit: 'C' | 'F';
  activeAlertCount: number;
  simulationActive: boolean;
  onToggleDataMode: (nextMode: DataMode) => void;
  onRefresh: () => void;
  onToggleTempUnit: () => void;
  onOpenAlerts: () => void;
  onOpenAssistant: () => void;
}

export const TopBar = memo(function TopBar({
  overview,
  selectedZone,
  provenance,
  dataMode,
  isLoading,
  tempUnit,
  activeAlertCount,
  simulationActive,
  onToggleDataMode,
  onRefresh,
  onToggleTempUnit,
  onOpenAlerts,
  onOpenAssistant,
}: TopBarProps) {
  const s = overview.citySummary;
  const cpcb = useMemo(() => getCpcbCategory(s.overallAqi), [s.overallAqi]);

  const formattedTime = useMemo(() => {
    try {
      return (
        new Date(provenance.freshnessLabel).toLocaleString('en-IN', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }) + ' IST'
      );
    } catch {
      return provenance.freshnessLabel;
    }
  }, [provenance.freshnessLabel]);

  const statusText = simulationActive
    ? 'Simulation'
    : provenance.isStale
      ? 'Stale Live'
      : provenance.classification === 'actual'
        ? 'Live Open-Meteo'
        : 'Demo Dataset';

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 pt-4 pb-1 px-4 lg:pl-[104px] lg:pr-6">
      {/* Left Brand / Welcome Lockup (Aurora Weather rhythm) */}
      <div className="wa-rise min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-normal text-white/85">
          <span>Urban Environmental Intelligence</span>
          <span className="hidden sm:inline text-white/35">·</span>
          <span className="hidden sm:inline text-white/75 font-mono-num text-[11.5px]">
            {formattedTime}
          </span>
          <span className="wa-glass-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold text-white">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: provenance.isStale
                  ? '#FACC15'
                  : provenance.classification === 'actual'
                    ? '#22C55E'
                    : '#7CE0B0',
              }}
            />
            {statusText}
          </span>
        </div>
        <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
          <span className="font-display text-[20px] font-bold tracking-[-0.02em] text-white sm:text-[22px]">
            WINTER-AIR · Bengaluru
          </span>
          <span className="text-xs font-medium text-white/75">
            City AQI{' '}
            <strong className="font-mono-num text-white">{s.overallAqi ?? 'N/A'}</strong>{' '}
            <span style={{ color: cpcb.color }}>({cpcb.label})</span>
            <span className="hidden md:inline text-white/40"> · </span>
            <span className="hidden md:inline text-white/75">
              Zone: {selectedZone.name}
            </span>
          </span>
        </div>
      </div>

      {/* Right Frosted Circular Glass Tool Controls (Aurora Weather tools row) */}
      <div className="wa-rise flex flex-wrap items-center gap-2.5" style={{ animationDelay: '0.12s' }}>
        {/* Demo / Live Segmented Liquid-Glass Pill */}
        <div
          role="group"
          aria-label="Data source mode"
          className="wa-glass-tool flex h-10 items-center rounded-full p-1"
        >
          <button
            type="button"
            onClick={() => onToggleDataMode('demo')}
            className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
              dataMode === 'demo'
                ? 'bg-white text-[#04121b] shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            Demo
          </button>
          <button
            type="button"
            onClick={() => onToggleDataMode('live')}
            className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${
              dataMode === 'live'
                ? 'bg-white text-[#04121b] shadow-sm'
                : 'text-white/80 hover:text-white'
            }`}
          >
            Live
          </button>
        </div>

        {/* Circular Temperature Unit Toggle */}
        <button
          type="button"
          onClick={onToggleTempUnit}
          title={`Switch temperature unit (current: °${tempUnit})`}
          aria-label={`Switch temperature unit from ${tempUnit}`}
          className="wa-glass-tool flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold text-white"
        >
          <span className="flex items-center font-mono-num">
            °{tempUnit}
          </span>
          <Thermometer className="sr-only" />
        </button>

        {/* Circular Refresh Button */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title="Refresh environmental data"
          aria-label="Refresh environmental data"
          className="wa-glass-tool flex h-10 w-10 items-center justify-center rounded-full text-white disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>

        {/* Circular Alerts Bell */}
        <button
          type="button"
          onClick={onOpenAlerts}
          title="Open Environmental Alerts"
          aria-label={`Alerts (${activeAlertCount} active)`}
          className="wa-glass-tool relative flex h-10 w-10 items-center justify-center rounded-full text-white"
        >
          <Bell className="h-4 w-4" />
          {activeAlertCount > 0 && (
            <span className="font-mono-num absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9.5px] font-bold text-[#04121b]">
              {activeAlertCount}
            </span>
          )}
        </button>

        {/* Assistant Trigger Chip */}
        <button
          type="button"
          onClick={onOpenAssistant}
          className="wa-glass-tool wa-sheen relative flex h-10 items-center gap-1.5 overflow-hidden rounded-full px-3.5 text-xs font-semibold text-white whitespace-nowrap"
        >
          <MessageSquare className="h-3.5 w-3.5 text-[#7CE0B0]" />
          <span className="hidden sm:inline">WINTER Intel</span>
        </button>
      </div>
    </header>
  );
});
