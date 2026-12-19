import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bike,
  Car,
  Crosshair,
  ExternalLink,
  Footprints,
  Leaf,
  Loader2,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Route as RouteIcon,
  ShieldCheck,
  X,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import type { ZoneData } from '../types/environment';
import type {
  BypassWaypoint,
  HotspotZoneInfo,
  LatLngPoint,
  PathExposureMetrics,
  RouteStrategy,
} from '../utils/greenCorridor';

export type RouteTravelMode = 'DRIVING' | 'WALKING' | 'BICYCLING';

export interface RouteStepSummary {
  instruction: string;
  distanceText: string;
  durationText: string;
}

export interface RouteVariantData {
  id: 'green' | 'direct';
  label: string;
  source: 'google-routes' | 'offline-estimate';
  distanceKm: number;
  durationSec: number;
  durationLabel: string;
  path: LatLngPoint[];
  exposure: PathExposureMetrics;
  steps: RouteStepSummary[];
  bypassWaypoint?: BypassWaypoint | null;
}

export interface ComputedRouteBundle {
  key: string;
  source: 'google-routes' | 'offline-estimate';
  originLabel: string;
  destLabel: string;
  originCoords: LatLngPoint;
  destCoords: LatLngPoint;
  travelMode: RouteTravelMode;
  direct: RouteVariantData;
  green: RouteVariantData;
  hotspotsAvoided: string[];
  aqiSavings: number | null;
  aqiSavingsPct: number | null;
  extraKm: number;
  extraMin: number;
  warning?: string;
}

export interface SimTelemetry {
  isPlaying: boolean;
  progress: number; // 0..1
  speed: 1 | 2 | 4;
  activeRouteId: 'green' | 'direct';
  currentAqi: number | null;
  currentPm25: number | null;
  nearestZoneLabel: string;
  currentStepIdx: number;
}

interface RouteNavigationPanelProps {
  zones: ZoneData[];
  hotspots: HotspotZoneInfo[];
  originId: string;
  destId: string;
  travelMode: RouteTravelMode;
  strategy: RouteStrategy;
  avoidHotspots: boolean;
  customOriginLabel: string | null;
  isComputing: boolean;
  errorMsg: string | null;
  routeBundle: ComputedRouteBundle | null;
  sim: SimTelemetry;
  onChangeOrigin: (id: string) => void;
  onChangeDest: (id: string) => void;
  onSwapEndpoints: () => void;
  onChangeMode: (mode: RouteTravelMode) => void;
  onChangeStrategy: (strategy: RouteStrategy) => void;
  onToggleAvoidHotspots: () => void;
  onUseMyLocation: () => void;
  onComputeRoute: () => void;
  onClearRoute: () => void;
  onToggleSimPlay: () => void;
  onResetSim: () => void;
  onChangeSimSpeed: (speed: 1 | 2 | 4) => void;
  onScrubSim: (progress: number) => void;
  onSelectActiveRoute: (id: 'green' | 'direct') => void;
  onClose: () => void;
}

const MODE_OPTIONS: ReadonlyArray<{
  id: RouteTravelMode;
  label: string;
  urlMode: string;
  icon: typeof Car;
}> = [
  { id: 'DRIVING', label: 'Drive', urlMode: 'driving', icon: Car },
  { id: 'WALKING', label: 'Walk', urlMode: 'walking', icon: Footprints },
  { id: 'BICYCLING', label: 'Cycle', urlMode: 'bicycling', icon: Bike },
];

const STRATEGY_OPTIONS: ReadonlyArray<{ id: RouteStrategy; label: string }> = [
  { id: 'compare', label: 'Compare Both' },
  { id: 'green', label: 'Green Corridor' },
  { id: 'direct', label: 'Direct Route' },
];

const SPEED_OPTIONS: ReadonlyArray<1 | 2 | 4> = [1, 2, 4];

export const RouteNavigationPanel = memo(function RouteNavigationPanel({
  zones,
  hotspots,
  originId,
  destId,
  travelMode,
  strategy,
  avoidHotspots,
  customOriginLabel,
  isComputing,
  errorMsg,
  routeBundle,
  sim,
  onChangeOrigin,
  onChangeDest,
  onSwapEndpoints,
  onChangeMode,
  onChangeStrategy,
  onToggleAvoidHotspots,
  onUseMyLocation,
  onComputeRoute,
  onClearRoute,
  onToggleSimPlay,
  onResetSim,
  onChangeSimSpeed,
  onScrubSim,
  onSelectActiveRoute,
  onClose,
}: RouteNavigationPanelProps) {
  const activeVariant = routeBundle
    ? sim.activeRouteId === 'green'
      ? routeBundle.green
      : routeBundle.direct
    : null;

  const navDeepLink = useMemo(() => {
    if (!routeBundle || !activeVariant) return null;
    const modeObj =
      MODE_OPTIONS.find((m) => m.id === routeBundle.travelMode) || MODE_OPTIONS[0];
    const params = new URLSearchParams({
      api: '1',
      origin: `${routeBundle.originCoords.lat},${routeBundle.originCoords.lng}`,
      destination: `${routeBundle.destCoords.lat},${routeBundle.destCoords.lng}`,
      travelmode: modeObj.urlMode,
    });
    if (activeVariant.id === 'green' && activeVariant.bypassWaypoint) {
      params.set(
        'waypoints',
        `${activeVariant.bypassWaypoint.lat},${activeVariant.bypassWaypoint.lng}`,
      );
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [routeBundle, activeVariant]);

  const currentStep = useMemo(() => {
    if (!activeVariant || activeVariant.steps.length === 0) return null;
    const idx = Math.min(activeVariant.steps.length - 1, Math.max(0, sim.currentStepIdx));
    return activeVariant.steps[idx];
  }, [activeVariant, sim.currentStepIdx]);

  const simCpcb = getCpcbCategory(sim.currentAqi);
  const greenCpcb = getCpcbCategory(routeBundle?.green.exposure.avgAqi ?? null);
  const directCpcb = getCpcbCategory(routeBundle?.direct.exposure.avgAqi ?? null);

  return (
    <div
      className="wa-glass-dark rounded-2xl p-3 text-xs text-white flex flex-col gap-2.5 border border-white/25"
      aria-label="Clean Green-Corridor Route & Navigation Simulator"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <Leaf className="h-3.5 w-3.5 text-[#7CE0B0]" />
            <span>Clean Green-Corridor Navigation</span>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-black/25 p-0.5">
            {STRATEGY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeStrategy(opt.id)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors ${
                  strategy === opt.id
                    ? 'bg-[#7CE0B0] text-[#04121b] font-semibold'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close route planner"
          className="rounded-lg p-1 text-white/70 hover:text-white hover:bg-white/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Live Hotspot Status Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#04121b]/55 px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <AlertTriangle className="h-3 w-3 text-amber-300 shrink-0" />
          <span className="text-white/75 font-medium">Detected hotspots:</span>
          {hotspots.length === 0 ? (
            <span className="text-white/55">None above threshold</span>
          ) : (
            hotspots.map((hs) => (
              <span
                key={hs.zoneId}
                className="rounded-md border px-1.5 py-0.5 font-mono-num text-[10px] font-semibold"
                style={{
                  borderColor:
                    hs.severity === 'severe'
                      ? 'rgba(239,68,68,0.5)'
                      : 'rgba(249,115,22,0.45)',
                  backgroundColor:
                    hs.severity === 'severe'
                      ? 'rgba(239,68,68,0.18)'
                      : 'rgba(249,115,22,0.16)',
                  color: hs.severity === 'severe' ? '#FCA5A5' : '#FDBA74',
                }}
              >
                {hs.short} · AQI {hs.aqi}
              </span>
            ))
          )}
        </div>

        <label className="inline-flex items-center gap-1.5 cursor-pointer text-[10.5px] font-medium text-white/90 select-none">
          <input
            type="checkbox"
            checked={avoidHotspots}
            onChange={onToggleAvoidHotspots}
            className="h-3.5 w-3.5 accent-[#7CE0B0] rounded cursor-pointer"
          />
          <span>Auto-bypass hotspots</span>
        </label>
      </div>

      {/* Route Controls Row */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
        <div className="sm:col-span-4 flex items-center gap-1">
          <select
            aria-label="Origin location"
            value={originId}
            onChange={(e) => onChangeOrigin(e.target.value)}
            className="w-full rounded-xl border border-white/20 bg-[#04121b]/80 px-2.5 py-1.5 text-[11.5px] text-white focus:border-[#7CE0B0] focus:outline-none"
          >
            {customOriginLabel && (
              <option value="MY_LOCATION">{customOriginLabel}</option>
            )}
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                From: {z.short} ({z.aqi ?? 'N/A'})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onUseMyLocation}
            title="Use current GPS location (explicit consent, never stored)"
            aria-label="Use my current location"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-[#04121b]/80 text-white/80 hover:text-[#7CE0B0] hover:border-[#7CE0B0]"
          >
            <Crosshair className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onSwapEndpoints}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-[#04121b]/80 text-white/80 hover:text-[#7CE0B0] hover:border-[#7CE0B0]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="sm:col-span-3">
          <select
            aria-label="Destination zone"
            value={destId}
            onChange={(e) => onChangeDest(e.target.value)}
            className="w-full rounded-xl border border-white/20 bg-[#04121b]/80 px-2.5 py-1.5 text-[11.5px] text-white focus:border-[#7CE0B0] focus:outline-none"
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                To: {z.short} ({z.aqi ?? 'N/A'})
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3 flex items-center gap-0.5 rounded-xl border border-white/20 bg-[#04121b]/70 p-0.5">
          {MODE_OPTIONS.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeMode(m.id)}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-medium transition-colors ${
                  travelMode === m.id
                    ? 'bg-white text-[#04121b] font-semibold'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden xl:inline">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="sm:col-span-2 flex items-center gap-1">
          <button
            type="button"
            disabled={isComputing}
            onClick={onComputeRoute}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#7CE0B0] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#04121b] hover:bg-[#95ebc2] disabled:opacity-55 whitespace-nowrap"
          >
            {isComputing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Navigation className="h-3.5 w-3.5" />
            )}
            Route
          </button>
          {routeBundle && (
            <button
              type="button"
              onClick={onClearRoute}
              title="Clear active routes"
              className="rounded-xl border border-white/20 px-2 py-1.5 text-[11px] text-white/75 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-amber-300/35 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-100">
          {errorMsg}
        </div>
      )}

      {/* Side-by-Side Comparison Cards + Live Simulation */}
      {routeBundle && activeVariant && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-white/15 bg-[#04121b]/65 p-2.5">
          {/* Summary Top Line */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <span className="font-semibold text-white">{routeBundle.originLabel}</span>
              <ArrowRight className="h-3 w-3 text-[#7CE0B0]" />
              <span className="font-semibold text-white">{routeBundle.destLabel}</span>
              {routeBundle.aqiSavings != null && routeBundle.aqiSavings > 0 && (
                <span className="rounded-md border border-[#7CE0B0]/40 bg-[#7CE0B0]/18 px-1.5 py-0.5 text-[10px] font-semibold text-[#7CE0B0]">
                  -{routeBundle.aqiSavings} AQI ({routeBundle.aqiSavingsPct}% cleaner)
                </span>
              )}
              {routeBundle.hotspotsAvoided.length > 0 && (
                <span className="text-[10.5px] text-white/75">
                  · Avoids {routeBundle.hotspotsAvoided.join(', ')}
                </span>
              )}
            </div>

            {navDeepLink && (
              <a
                href={navDeepLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[#7CE0B0]/45 bg-[#7CE0B0]/15 px-2.5 py-1 text-[10.5px] font-semibold text-[#7CE0B0] hover:bg-[#7CE0B0]/25 whitespace-nowrap"
              >
                Open in Google Maps
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* Comparison Cards */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {/* Green Corridor Card */}
            <button
              type="button"
              onClick={() => onSelectActiveRoute('green')}
              className={`text-left rounded-xl border p-2.5 transition-colors ${
                sim.activeRouteId === 'green'
                  ? 'border-[#7CE0B0] bg-[#7CE0B0]/14'
                  : 'border-white/15 bg-white/5 hover:border-[#7CE0B0]/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7CE0B0]">
                  <Leaf className="h-3 w-3" />
                  Clean Green Corridor
                </span>
                <span className="font-mono-num text-[10.5px] text-white/90">
                  {routeBundle.green.distanceKm.toFixed(1)} km · {routeBundle.green.durationLabel}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                <span className="font-semibold" style={{ color: greenCpcb.color }}>
                  Avg AQI {routeBundle.green.exposure.avgAqi ?? 'N/A'}
                </span>
                <span className="text-white/65">
                  Peak {routeBundle.green.exposure.peakAqi ?? 'N/A'}
                </span>
                <span className="text-white/65">
                  PM2.5 {routeBundle.green.exposure.avgPm25 ?? 'N/A'} µg/m³
                </span>
              </div>
              <div className="mt-1 text-[10px] text-white/65 truncate">
                {routeBundle.green.bypassWaypoint
                  ? routeBundle.green.bypassWaypoint.label
                  : 'Cleanest available road path'}
                {routeBundle.extraKm > 0.2
                  ? ` (+${routeBundle.extraKm.toFixed(1)} km / +${routeBundle.extraMin}m)`
                  : ''}
              </div>
            </button>

            {/* Direct Baseline Card */}
            <button
              type="button"
              onClick={() => onSelectActiveRoute('direct')}
              className={`text-left rounded-xl border p-2.5 transition-colors ${
                sim.activeRouteId === 'direct'
                  ? 'border-amber-300 bg-amber-400/14'
                  : 'border-white/15 bg-white/5 hover:border-amber-300/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                  <RouteIcon className="h-3 w-3" />
                  Direct Baseline
                </span>
                <span className="font-mono-num text-[10.5px] text-white/90">
                  {routeBundle.direct.distanceKm.toFixed(1)} km · {routeBundle.direct.durationLabel}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                <span className="font-semibold" style={{ color: directCpcb.color }}>
                  Avg AQI {routeBundle.direct.exposure.avgAqi ?? 'N/A'}
                </span>
                <span className="text-white/65">
                  Peak {routeBundle.direct.exposure.peakAqi ?? 'N/A'}
                </span>
                <span className="text-white/65">
                  PM2.5 {routeBundle.direct.exposure.avgPm25 ?? 'N/A'} µg/m³
                </span>
              </div>
              <div className="mt-1 text-[10px] text-white/65 truncate">
                {routeBundle.direct.exposure.hotspotHits.length > 0
                  ? `Passes hotspot: ${routeBundle.direct.exposure.hotspotHits.join(', ')}`
                  : 'Standard shortest road corridor'}
              </div>
            </button>
          </div>

          {/* Real-Time Vehicle Navigation Simulator */}
          <div className="rounded-xl border border-white/15 bg-black/30 p-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSimPlay}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#04121b] hover:bg-white/90"
                >
                  {sim.isPlaying ? (
                    <>
                      <Pause className="h-3 w-3" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" /> {sim.progress > 0 && sim.progress < 1 ? 'Resume' : 'Simulate'}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onResetSim}
                  title="Reset simulation"
                  aria-label="Reset simulation"
                  className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/20 text-white/80 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
                <div className="flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/5 p-0.5">
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => onChangeSimSpeed(sp)}
                      className={`rounded px-1.5 py-0.5 font-mono-num text-[9.5px] font-semibold ${
                        sim.speed === sp ? 'bg-[#7CE0B0] text-[#04121b]' : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                <span className="text-white/65">
                  Live @ <strong className="text-white">{sim.nearestZoneLabel}</strong>
                </span>
                <span
                  className="rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold bg-white/10"
                  style={{ color: simCpcb.color }}
                >
                  AQI {sim.currentAqi ?? '—'}
                </span>
                <span className="font-mono-num text-[10px] text-white/80">
                  PM2.5 {sim.currentPm25 ?? '—'}
                </span>
                <span className="font-mono-num text-[10px] text-[#7CE0B0]">
                  {Math.round(sim.progress * 100)}%
                </span>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(sim.progress * 100)}
              onChange={(e) => onScrubSim(Number(e.target.value) / 100)}
              aria-label="Route simulation progress"
              className="w-full h-1.5 accent-[#7CE0B0] cursor-pointer"
            />

            {currentStep && (
              <div className="flex items-center justify-between gap-2 text-[10.5px] text-white/85">
                <span className="truncate">
                  <strong className="text-[#7CE0B0]">Next:</strong> {currentStep.instruction}
                </span>
                <span className="font-mono-num text-white/60 shrink-0">
                  {currentStep.distanceText}
                </span>
              </div>
            )}
          </div>

          {/* Provenance & Compliance Disclosures */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/65">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-[#7CE0B0]" />
              {routeBundle.source === 'google-routes'
                ? 'Live Google Routes API calculation with IDW air-quality scoring'
                : 'Simulated curved corridor preview (switch to Google Maps for road network)'}
            </span>
            <span className="text-white/55">
              {routeBundle.travelMode === 'WALKING'
                ? 'Walking routes are beta and may omit sidewalks · '
                : ''}
              Planning guidance only (not emergency routing)
            </span>
          </div>

          {/* Collapsible Turn-by-Turn Steps */}
          {activeVariant.steps.length > 0 && (
            <details className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5">
              <summary className="cursor-pointer text-[11px] font-medium text-white/85">
                Turn-by-turn steps · {activeVariant.label} ({activeVariant.steps.length})
              </summary>
              <ol className="mt-1.5 max-h-32 overflow-y-auto space-y-1 pr-1 text-[10.5px] text-white/80 list-decimal list-inside">
                {activeVariant.steps.slice(0, 14).map((step, idx) => (
                  <li
                    key={idx}
                    className={
                      idx === sim.currentStepIdx ? 'text-[#7CE0B0] font-semibold' : ''
                    }
                  >
                    <span>{step.instruction}</span>{' '}
                    <span className="font-mono-num text-white/55">
                      ({step.distanceText}
                      {step.durationText ? `, ${step.durationText}` : ''})
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </div>
  );
});
