import { Cloud, Code2, Download, Play, RotateCcw, Server } from 'lucide-react';
import { memo, useState } from 'react';
import { fetchWinterTwinExport } from '../services/apiClient';
import type {
  DataMode,
  EnvironmentOverviewPayload,
  MapLayerParam,
  MotionLevel,
  ScenarioSimulation,
} from '../types/environment';

interface SettingsViewProps {
  overview: EnvironmentOverviewPayload;
  dataMode: DataMode;
  tempUnit: 'C' | 'F';
  motionLevel: MotionLevel;
  forceOfflineSvg: boolean;
  simulateMissingSensor: boolean;
  simulation: ScenarioSimulation;
  mapLayer: MapLayerParam;
  onToggleDataMode: (mode: DataMode) => void;
  onToggleTempUnit: () => void;
  onChangeMotionLevel: (lvl: MotionLevel) => void;
  onToggleOfflineSvg: () => void;
  onToggleMissingSensor: () => void;
  onChangeSimulation: (sim: ScenarioSimulation) => void;
}

export const SettingsView = memo(function SettingsView({
  overview,
  dataMode,
  tempUnit,
  motionLevel,
  forceOfflineSvg,
  simulateMissingSensor,
  simulation,
  mapLayer,
  onToggleDataMode,
  onToggleTempUnit,
  onChangeMotionLevel,
  onToggleOfflineSvg,
  onToggleMissingSensor,
  onChangeSimulation,
}: SettingsViewProps) {
  const [twinJson, setTwinJson] = useState<string | null>(null);
  const [apiCheckResult, setApiCheckResult] = useState<string | null>(null);

  const handleInspectTwin = async () => {
    const payload = await fetchWinterTwinExport(overview, mapLayer);
    setTwinJson(JSON.stringify(payload, null, 2));
  };

  const handleDownloadTwin = async () => {
    const payload = await fetchWinterTwinExport(overview, mapLayer);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'winter-air-twin-payload.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTestHealth = async () => {
    try {
      const res = await fetch('/api/environment/health');
      const data = await res.json();
      setApiCheckResult(JSON.stringify(data, null, 2));
    } catch {
      setApiCheckResult('Local Express server unavailable — running in standalone browser demo fallback.');
    }
  };

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white">
          Settings &amp; System Architecture
        </h1>
        <p className="mt-0.5 text-xs text-white/75">
          Control data sources, test missing-sensor safeguards, run non-destructive simulations, and inspect WINTER-TWIN integration contracts
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Data Sources & Safeguards */}
        <section className="wa-glass rounded-[20px] p-5 flex flex-col gap-4">
          <div className="flex items-center gap-2 border-b border-white/15 pb-3">
            <Cloud className="h-4 w-4 text-[#7CE0B0]" />
            <h2 className="font-display text-base font-semibold text-white">
              Data Source &amp; Accessibility
            </h2>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">Primary Telemetry Source</div>
              <div className="text-white/72">
                Active:{' '}
                {overview.provenance.isStale
                  ? 'STALE LIVE READING'
                  : overview.provenance.isDemoData
                    ? 'DEMO DATA'
                    : 'LIVE OPEN-METEO'}
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onToggleDataMode('demo')}
                className={`rounded-xl px-3 py-1.5 font-medium ${
                  dataMode === 'demo'
                    ? 'bg-white text-[#04121b] font-semibold'
                    : 'bg-[#051822]/45 border border-white/20 text-white/82'
                }`}
              >
                Demo
              </button>
              <button
                type="button"
                onClick={() => onToggleDataMode('live')}
                className={`rounded-xl px-3 py-1.5 font-medium ${
                  dataMode === 'live'
                    ? 'bg-[#22C55E] text-[#04121b] font-semibold'
                    : 'bg-[#051822]/45 border border-white/20 text-white/82'
                }`}
              >
                Live
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">Temperature Unit</div>
              <div className="text-white/72">Applied across all maps, KPIs, and forecasts</div>
            </div>
            <button
              type="button"
              onClick={onToggleTempUnit}
              className="rounded-xl border border-white/25 bg-[#051822]/45 px-3 py-1.5 font-semibold text-white hover:border-[#7CE0B0]"
            >
              {tempUnit === 'C' ? 'Celsius (°C)' : 'Fahrenheit (°F)'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">Map Rendering Engine</div>
              <div className="text-white/72">Google Maps JS API online + SVG offline fallback</div>
            </div>
            <button
              type="button"
              onClick={onToggleOfflineSvg}
              className="rounded-xl border border-white/25 bg-[#051822]/45 px-3 py-1.5 font-semibold text-white hover:border-[#7CE0B0]"
            >
              {forceOfflineSvg ? 'Forced Offline SVG' : 'Auto (Google Maps)'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">Missing-Sensor Safety Test</div>
              <div className="text-white/72">
                Verifies missing zone values produce &quot;Insufficient data&quot; instead of fake numbers
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleMissingSensor}
              className={`rounded-xl px-3 py-1.5 font-semibold ${
                simulateMissingSensor
                  ? 'bg-[#EF4444] text-white'
                  : 'border border-white/25 bg-[#051822]/45 text-white hover:border-[#7CE0B0]'
              }`}
            >
              {simulateMissingSensor ? 'Missing Test: ON' : 'Normal Sensors'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-white">Animation &amp; Motion Level</div>
              <div className="text-white/72">Respects reduced-motion preferences</div>
            </div>
            <div className="flex gap-1">
              {(['full', 'subtle', 'reduced'] as MotionLevel[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMotionLevel(m)}
                  className={`rounded-lg px-2.5 py-1 capitalize ${
                    motionLevel === m
                      ? 'bg-white text-[#04121b] font-semibold'
                      : 'border border-white/20 bg-[#051822]/45 text-white/82'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Non-Destructive Scenario Simulation */}
        <section className="wa-glass rounded-[20px] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-white/15 pb-3">
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-[#7CE0B0]" />
              <h2 className="font-display text-base font-semibold text-white">
                WINTER-TWIN Scenario Simulation
              </h2>
            </div>
            <button
              type="button"
              onClick={() =>
                onChangeSimulation({ enabled: false, aqiDelta: 0, windKmhOverride: null })
              }
              className="flex items-center gap-1 text-xs text-[#7CE0B0] hover:underline"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>

          <p className="text-xs text-white/78 leading-relaxed">
            Simulate inversion spikes or wind-clearing scenarios without overwriting underlying observations. Simulated outcomes are strictly tagged as <strong className="text-amber-300">simulated</strong>.
          </p>

          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Scenario Overlay</span>
            <button
              type="button"
              onClick={() =>
                onChangeSimulation({ ...simulation, enabled: !simulation.enabled })
              }
              className={`rounded-xl px-3.5 py-1.5 font-semibold ${
                simulation.enabled
                  ? 'bg-[#7CE0B0] text-[#04121b]'
                  : 'border border-white/25 bg-[#051822]/45 text-white/82'
              }`}
            >
              {simulation.enabled ? 'Simulation Active' : 'Enable Simulation'}
            </button>
          </div>

          <label className="flex flex-col gap-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-white/82">Simulated AQI Shift</span>
              <span className="font-mono-num font-semibold text-[#7CE0B0]">
                {simulation.aqiDelta >= 0 ? `+${simulation.aqiDelta}` : simulation.aqiDelta} AQI
              </span>
            </div>
            <input
              type="range"
              min={-50}
              max={90}
              step={5}
              value={simulation.aqiDelta}
              onChange={(e) =>
                onChangeSimulation({
                  ...simulation,
                  enabled: true,
                  aqiDelta: Number(e.target.value),
                })
              }
              className="accent-[#7CE0B0]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-white/82">Simulated Wind Override</span>
              <span className="font-mono-num font-semibold text-[#7CE0B0]">
                {simulation.windKmhOverride == null
                  ? 'Use Observed Wind'
                  : `${simulation.windKmhOverride} km/h`}
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={25}
              step={1}
              value={simulation.windKmhOverride ?? 10}
              onChange={(e) =>
                onChangeSimulation({
                  ...simulation,
                  enabled: true,
                  windKmhOverride: Number(e.target.value),
                })
              }
              className="accent-[#7CE0B0]"
            />
          </label>
        </section>

        {/* 3. WINTER-TWIN Contract */}
        <section className="wa-glass rounded-[20px] p-5 flex flex-col gap-3">
          <div className="flex items-center gap-2 border-b border-white/15 pb-3">
            <Code2 className="h-4 w-4 text-[#7CE0B0]" />
            <h2 className="font-display text-base font-semibold text-white">
              WINTER-TWIN Integration API Contract
            </h2>
          </div>
          <p className="text-xs text-white/78 leading-relaxed">
            Exposes WGS84 zone centroids, GeoJSON polygons, normalized observations, risk scores, insights, alerts, and provenance for WINTERVERSE integration.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleInspectTwin}
              className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#04121b] hover:bg-white/90"
            >
              Inspect WINTER-TWIN JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadTwin}
              className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#051822]/45 px-3.5 py-2 text-xs font-medium text-white hover:border-[#7CE0B0]"
            >
              <Download className="h-3.5 w-3.5" /> Download JSON
            </button>
          </div>
          {twinJson && (
            <pre className="mt-2 max-h-60 overflow-auto rounded-xl bg-[#04121b]/85 p-3 text-[11px] font-mono-num text-[#7CE0B0] border border-white/20">
              {twinJson}
            </pre>
          )}
        </section>

        {/* 4. Backend & AWS Serverless Endpoints */}
        <section className="wa-glass rounded-[20px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-white/15 pb-3">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-[#7CE0B0]" />
              <h2 className="font-display text-base font-semibold text-white">
                Backend &amp; AWS Serverless Architecture
              </h2>
            </div>
            <button
              type="button"
              onClick={handleTestHealth}
              className="rounded-xl border border-white/25 bg-[#051822]/45 px-3 py-1.5 text-xs font-medium text-[#7CE0B0] hover:border-[#7CE0B0]"
            >
              Check Health
            </button>
          </div>
          <p className="text-xs text-white/78 leading-relaxed">
            Runs locally via Express + Vite on port 3000 with an AWS SAM deployment package (<span className="font-mono-num text-white/90">aws_backend/template.yaml</span>) for API Gateway, Python 3.12 Lambda, DynamoDB, S3 GeoJSON, and CloudWatch.
          </p>
          <div className="grid grid-cols-1 gap-1.5 text-[11px] font-mono-num text-white/82 sm:grid-cols-2">
            <div>GET /api/environment</div>
            <div>GET /api/environment/zones</div>
            <div>GET /api/environment/heatmap</div>
            <div>GET /api/environment/insights</div>
            <div>GET /api/environment/alerts</div>
            <div>GET /api/environment/winter-twin</div>
            <div>GET /api/environment/health</div>
            <div>POST /api/environment/assistant</div>
          </div>
          {apiCheckResult && (
            <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-[#04121b]/85 p-3 text-[11px] font-mono-num text-[#7CE0B0] border border-white/20">
              {apiCheckResult}
            </pre>
          )}
        </section>
      </div>
    </div>
  );
});
