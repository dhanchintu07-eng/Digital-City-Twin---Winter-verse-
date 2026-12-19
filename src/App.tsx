import { APIProvider } from '@vis.gl/react-google-maps';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AtmosphericBackground } from './components/AtmosphericBackground';
import { BengaluruMapCard, type MapThemeMode } from './components/BengaluruMapCard';
import { OverviewView } from './components/OverviewView';
import { SidebarNav } from './components/SidebarNav';
import { TopBar } from './components/TopBar';
import { WinterIntelligenceDrawer } from './components/WinterIntelligenceDrawer';
import {
  buildDemoZones,
  buildOverviewPayload,
  DEFAULT_THRESHOLDS,
  hydrateZoneObservations,
  resolveVisualWeatherCondition,
} from './data/demoDataset';
import {
  fetchEnvironmentOverview,
  postAcknowledgeAlert,
  postUpdateThresholds,
} from './services/apiClient';
import type {
  AlertThresholdConfig,
  DataMode,
  EnvironmentOverviewPayload,
  MapLayerParam,
  MotionLevel,
  ScenarioSimulation,
  TimeRange,
  ViewId,
  WeatherVisualState,
  ZoneData,
} from './types/environment';

const EnvironmentalRiskView = lazy(() =>
  import('./components/EnvironmentalRiskView').then((m) => ({
    default: m.EnvironmentalRiskView,
  })),
);
const WeatherIntelligenceView = lazy(() =>
  import('./components/WeatherIntelligenceView').then((m) => ({
    default: m.WeatherIntelligenceView,
  })),
);
const ZoneAnalysisView = lazy(() =>
  import('./components/ZoneAnalysisView').then((m) => ({
    default: m.ZoneAnalysisView,
  })),
);
const HistoricalAnalyticsView = lazy(() =>
  import('./components/HistoricalAnalyticsView').then((m) => ({
    default: m.HistoricalAnalyticsView,
  })),
);
const AlertsView = lazy(() =>
  import('./components/AlertsView').then((m) => ({ default: m.AlertsView })),
);
const ReportsInsightsView = lazy(() =>
  import('./components/ReportsInsightsView').then((m) => ({
    default: m.ReportsInsightsView,
  })),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);

const PREFS_KEY = 'winter_air_platform_v3';
const DEFAULT_SIMULATION: ScenarioSimulation = {
  enabled: false,
  aqiDelta: 0,
  windKmhOverride: null,
};
const MAPS_LIBRARIES = ['marker'];

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

function ViewLoadingFallback() {
  return (
    <div className="wa-glass rounded-[24px] p-8 flex items-center justify-center min-h-[260px]">
      <div className="flex items-center gap-3 text-xs font-medium text-white/85">
        <span className="h-2.5 w-2.5 rounded-full bg-[#7CE0B0] animate-pulse" />
        Loading intelligence module…
      </div>
    </div>
  );
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const hasSharedApiProvider = Boolean(mapsApiKey);

  const [activeView, setActiveView] = useState<ViewId>('overview');
  const [selectedZoneId, setSelectedZoneId] = useState<ZoneData['id']>(
    initialPrefs.selectedZoneId || 'BLR-001',
  );
  const [mapLayer, setMapLayer] = useState<MapLayerParam>('aqi');
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [dataMode, setDataMode] = useState<DataMode>('demo');
  const [tempUnit, setTempUnit] = useState<'C' | 'F'>(initialPrefs.tempUnit || 'C');
  const [motionLevel, setMotionLevel] = useState<MotionLevel>(
    initialPrefs.motionLevel || 'full',
  );
  const [visualOverride, setVisualOverride] = useState<WeatherVisualState>('auto');
  const [forceOfflineSvg, setForceOfflineSvg] = useState<boolean>(
    Boolean(initialPrefs.forceOfflineSvg),
  );
  const [mapTheme, setMapTheme] = useState<MapThemeMode>(
    initialPrefs.mapTheme === 'LIGHT' ? 'LIGHT' : 'DARK',
  );
  const [cvdSafe, setCvdSafe] = useState<boolean>(Boolean(initialPrefs.cvdSafe));
  const [simulateMissingSensor, setSimulateMissingSensor] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [acknowledgedIds, setAcknowledgedIds] = useState<string[]>(
    Array.isArray(initialPrefs.acknowledgedIds)
      ? initialPrefs.acknowledgedIds
      : ['ALT-BLR-005-tempshift'],
  );
  const [thresholds, setThresholds] = useState<AlertThresholdConfig>(
    initialPrefs.thresholds || DEFAULT_THRESHOLDS,
  );
  const [simulation, setSimulation] = useState<ScenarioSimulation>(DEFAULT_SIMULATION);

  const [baseZonesState, setBaseZonesState] = useState<{
    zones: ZoneData[];
    resolvedMode: DataMode;
    isStale: boolean;
    fallbackReason?: string;
  }>(() => ({
    zones: buildDemoZones(),
    resolvedMode: 'demo',
    isStale: false,
  }));

  const activeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          selectedZoneId,
          tempUnit,
          motionLevel,
          forceOfflineSvg,
          mapTheme,
          cvdSafe,
          acknowledgedIds,
          thresholds,
        }),
      );
    } catch {
      /* ignore quota */
    }
  }, [
    selectedZoneId,
    tempUnit,
    motionLevel,
    forceOfflineSvg,
    mapTheme,
    cvdSafe,
    acknowledgedIds,
    thresholds,
  ]);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  /* Idle prefetch secondary views after first paint */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./components/EnvironmentalRiskView');
      void import('./components/WeatherIntelligenceView');
      void import('./components/ZoneAnalysisView');
      void import('./components/HistoricalAnalyticsView');
      void import('./components/AlertsView');
      void import('./components/ReportsInsightsView');
      void import('./components/SettingsView');
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const refreshEnvironment = useCallback(
    async (nextMode: DataMode, forceNetwork = false) => {
      if (nextMode === 'demo' && !forceNetwork) {
        activeAbortRef.current?.abort();
        setBaseZonesState({
          zones: buildDemoZones(),
          resolvedMode: 'demo',
          isStale: false,
        });
        setIsLoading(false);
        return;
      }

      activeAbortRef.current?.abort();
      const controller = new AbortController();
      activeAbortRef.current = controller;
      setIsLoading(true);
      try {
        const nextPayload = await fetchEnvironmentOverview({
          mode: nextMode,
          simulation: DEFAULT_SIMULATION,
          thresholds: DEFAULT_THRESHOLDS,
          acknowledgedIds: [],
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setBaseZonesState({
            zones: nextPayload.zones,
            resolvedMode: nextPayload.provenance.mode,
            isStale: Boolean(nextPayload.provenance.isStale),
            fallbackReason: nextPayload.provenance.fallbackReason || nextPayload.fallbackReason,
          });
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          setBaseZonesState({
            zones: buildDemoZones(),
            resolvedMode: 'demo',
            isStale: false,
            fallbackReason: 'Upstream unavailable — displaying DEMO DATA',
          });
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (dataMode === 'live') {
      void refreshEnvironment('live');
    } else {
      activeAbortRef.current?.abort();
      setBaseZonesState({
        zones: buildDemoZones(),
        resolvedMode: 'demo',
        isStale: false,
      });
      setIsLoading(false);
    }
    return () => {
      activeAbortRef.current?.abort();
    };
  }, [dataMode, refreshEnvironment]);

  const overview = useMemo<EnvironmentOverviewPayload>(() => {
    const workingZones = simulateMissingSensor
      ? baseZonesState.zones.map((z) =>
          z.id === selectedZoneId
            ? hydrateZoneObservations({
                ...z,
                aqi: null,
                pm25: null,
                visibilityKm: null,
              })
            : z,
        )
      : baseZonesState.zones;

    return buildOverviewPayload(
      workingZones,
      baseZonesState.resolvedMode,
      thresholds,
      acknowledgedIds,
      simulation,
      {
        isStale: baseZonesState.isStale,
        fallbackReason: baseZonesState.fallbackReason,
      },
    );
  }, [
    baseZonesState,
    simulateMissingSensor,
    selectedZoneId,
    thresholds,
    acknowledgedIds,
    simulation,
  ]);

  const selectedZone = useMemo(
    () => overview.zones.find((z) => z.id === selectedZoneId) || overview.zones[0],
    [overview.zones, selectedZoneId],
  );

  const activeAlertCount = useMemo(
    () => overview.alerts.filter((a) => !a.acknowledged).length,
    [overview.alerts],
  );

  const visualWeather = useMemo(
    () => resolveVisualWeatherCondition(selectedZone, visualOverride),
    [selectedZone, visualOverride],
  );

  const handleToggleTempUnit = useCallback(
    () => setTempUnit((u) => (u === 'C' ? 'F' : 'C')),
    [],
  );
  const handleToggleOfflineSvg = useCallback(
    () => setForceOfflineSvg((v) => !v),
    [],
  );
  const handleToggleCvdSafe = useCallback(() => setCvdSafe((v) => !v), []);
  const handleToggleMissingSensor = useCallback(
    () => setSimulateMissingSensor((v) => !v),
    [],
  );
  const handleOpenAlerts = useCallback(() => setActiveView('alerts'), []);
  const handleOpenAssistant = useCallback(() => setAssistantOpen(true), []);
  const handleCloseAssistant = useCallback(() => setAssistantOpen(false), []);
  const handleExitFullscreenMap = useCallback(() => setActiveView('overview'), []);
  const handleRefresh = useCallback(
    () => void refreshEnvironment(dataMode, true),
    [dataMode, refreshEnvironment],
  );

  const handleAcknowledgeAlert = useCallback((alertId: string) => {
    setAcknowledgedIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
    void postAcknowledgeAlert(alertId);
  }, []);

  const handleUpdateThresholds = useCallback((next: AlertThresholdConfig) => {
    setThresholds(next);
    void postUpdateThresholds(next);
  }, []);

  const handleInspectZoneFromAlerts = useCallback((zid: ZoneData['id']) => {
    setSelectedZoneId(zid);
    setActiveView('map');
  }, []);

  const workspaceBody = (
    <main className="relative z-10 min-h-screen px-4 pt-3 pb-24 lg:pl-[104px] lg:pr-6 lg:pt-2 lg:pb-8">
      <div className="mx-auto max-w-[1440px] flex flex-col gap-5">
        {activeView === 'overview' && (
          <OverviewView
            overview={overview}
            selectedZone={selectedZone}
            mapLayer={mapLayer}
            timeRange={timeRange}
            tempUnit={tempUnit}
            forceOfflineSvg={forceOfflineSvg}
            quotaExceeded={quotaExceeded}
            hasSharedApiProvider={hasSharedApiProvider}
            mapTheme={mapTheme}
            cvdSafe={cvdSafe}
            onSelectZone={setSelectedZoneId}
            onChangeLayer={setMapLayer}
            onChangeTimeRange={setTimeRange}
            onToggleOfflineSvg={handleToggleOfflineSvg}
            onChangeMapTheme={setMapTheme}
            onToggleCvdSafe={handleToggleCvdSafe}
            onNavigate={setActiveView}
            onOpenAssistant={handleOpenAssistant}
          />
        )}

        {activeView === 'map' && (
          <div className="wa-rise flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h1 className="font-display text-xl font-semibold text-white sm:text-2xl">
                  Live Earth &amp; Clean Navigation · Bengaluru
                </h1>
                <p className="text-xs text-white/75">
                  Full blue-green Google Earth imagery, real buildings &amp; places, 1-click Globe / India / City focus, and green-corridor routing
                </p>
              </div>
            </div>
            <BengaluruMapCard
              zones={overview.zones}
              selectedZone={selectedZone}
              mapLayer={mapLayer}
              tempUnit={tempUnit}
              forceOfflineSvg={forceOfflineSvg}
              quotaExceeded={quotaExceeded}
              provenance={overview.provenance}
              hasSharedApiProvider={hasSharedApiProvider}
              mapTheme={mapTheme}
              cvdSafe={cvdSafe}
              isFullscreen
              onSelectZone={setSelectedZoneId}
              onChangeLayer={setMapLayer}
              onToggleOfflineSvg={handleToggleOfflineSvg}
              onChangeMapTheme={setMapTheme}
              onToggleCvdSafe={handleToggleCvdSafe}
              onToggleFullscreen={handleExitFullscreenMap}
            />
          </div>
        )}

        {activeView !== 'overview' && activeView !== 'map' && (
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeView === 'risk' && (
              <EnvironmentalRiskView
                zones={overview.zones}
                selectedZone={selectedZone}
                onSelectZone={setSelectedZoneId}
              />
            )}

            {activeView === 'weather' && (
              <WeatherIntelligenceView
                zone={selectedZone}
                zones={overview.zones}
                tempUnit={tempUnit}
                visualOverride={visualOverride}
                motionLevel={motionLevel}
                onSelectZone={setSelectedZoneId}
                onChangeVisualOverride={setVisualOverride}
                onChangeMotionLevel={setMotionLevel}
              />
            )}

            {activeView === 'analytics' && (
              <HistoricalAnalyticsView
                zones={overview.zones}
                selectedZone={selectedZone}
                timeRange={timeRange}
                tempUnit={tempUnit}
                onSelectZone={setSelectedZoneId}
                onChangeTimeRange={setTimeRange}
              />
            )}

            {activeView === 'zones' && (
              <ZoneAnalysisView
                zones={overview.zones}
                selectedZone={selectedZone}
                tempUnit={tempUnit}
                onSelectZone={setSelectedZoneId}
              />
            )}

            {activeView === 'alerts' && (
              <AlertsView
                alerts={overview.alerts}
                thresholds={thresholds}
                onAcknowledgeAlert={handleAcknowledgeAlert}
                onUpdateThresholds={handleUpdateThresholds}
                onInspectZone={handleInspectZoneFromAlerts}
              />
            )}

            {activeView === 'reports' && (
              <ReportsInsightsView
                overview={overview}
                onSelectZone={handleInspectZoneFromAlerts}
              />
            )}

            {activeView === 'settings' && (
              <SettingsView
                overview={overview}
                dataMode={dataMode}
                tempUnit={tempUnit}
                motionLevel={motionLevel}
                forceOfflineSvg={forceOfflineSvg}
                simulateMissingSensor={simulateMissingSensor}
                simulation={simulation}
                mapLayer={mapLayer}
                onToggleDataMode={setDataMode}
                onToggleTempUnit={handleToggleTempUnit}
                onChangeMotionLevel={setMotionLevel}
                onToggleOfflineSvg={handleToggleOfflineSvg}
                onToggleMissingSensor={handleToggleMissingSensor}
                onChangeSimulation={setSimulation}
              />
            )}
          </Suspense>
        )}
      </div>
    </main>
  );

  return (
    <div className={`relative min-h-screen w-full ${motionLevel === 'reduced' ? 'reduce-motion' : ''}`}>
      {/* Google Maps Quota Warning Banner */}
      {quotaExceeded && (
        <div className="fixed top-0 left-0 right-0 z-[60] border-b border-amber-300/40 bg-amber-500 px-4 py-1.5 text-center text-xs font-medium text-[#04121b]">
          Google Maps Platform quota reached — offline structural vector map active.
        </div>
      )}

      {/* Dynamic Weather-Driven Atmospheric Background */}
      <AtmosphericBackground
        condition={visualWeather}
        motionLevel={motionLevel}
        windKmh={selectedZone.windKmh}
      />

      {/* Full-Width Top Intelligence Bar */}
      <TopBar
        overview={overview}
        selectedZone={selectedZone}
        provenance={overview.provenance}
        dataMode={dataMode}
        isLoading={isLoading}
        tempUnit={tempUnit}
        activeAlertCount={activeAlertCount}
        simulationActive={simulation.enabled}
        onToggleDataMode={setDataMode}
        onRefresh={handleRefresh}
        onToggleTempUnit={handleToggleTempUnit}
        onOpenAlerts={handleOpenAlerts}
        onOpenAssistant={handleOpenAssistant}
      />

      {/* Compact Left Violet Vertical Rail (9 Views) */}
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        activeAlertCount={activeAlertCount}
      />

      {hasSharedApiProvider && mapsApiKey ? (
        <APIProvider apiKey={mapsApiKey} libraries={MAPS_LIBRARIES} language="en" region="IN">
          {workspaceBody}
        </APIProvider>
      ) : (
        workspaceBody
      )}

      {/* WINTER Intelligence Slide-Over Assistant Drawer */}
      <WinterIntelligenceDrawer
        open={assistantOpen}
        dataMode={dataMode}
        selectedZone={selectedZone}
        simulation={simulation}
        onClose={handleCloseAssistant}
      />
    </div>
  );
}
