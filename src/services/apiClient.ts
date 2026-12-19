import {
  buildDemoZones,
  buildHeatmapCollection,
  buildOverviewPayload,
  buildWinterTwinPayload,
  DEFAULT_THRESHOLDS,
} from '../data/demoDataset';
import type {
  AlertThresholdConfig,
  AssistantResponse,
  DataMode,
  EnvironmentOverviewPayload,
  HeatmapFeatureCollection,
  MapLayerParam,
  ScenarioSimulation,
  WinterTwinPayload,
} from '../types/environment';

function buildSimParams(sim: ScenarioSimulation): string {
  if (!sim.enabled) return '';
  const qs = new URLSearchParams();
  qs.set('simEnabled', 'true');
  qs.set('simAqiDelta', String(sim.aqiDelta));
  if (sim.windKmhOverride != null) qs.set('simWindKmh', String(sim.windKmhOverride));
  return qs.toString();
}

export async function fetchEnvironmentOverview(opts: {
  mode: DataMode;
  simulation: ScenarioSimulation;
  thresholds: AlertThresholdConfig;
  acknowledgedIds: string[];
  signal?: AbortSignal;
}): Promise<EnvironmentOverviewPayload & { fallbackReason?: string }> {
  const qs = new URLSearchParams();
  qs.set('mode', opts.mode);
  const simStr = buildSimParams(opts.simulation);
  const url = `/api/environment?${qs.toString()}${simStr ? `&${simStr}` : ''}`;

  try {
    const res = await fetch(url, { signal: opts.signal });
    if (!res.ok) throw new Error(`API HTTP ${res.status}`);
    const data = (await res.json()) as EnvironmentOverviewPayload & { fallbackReason?: string };
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Graceful standalone local demonstration fallback if backend is unreachable
    const baseZones = buildDemoZones();
    const fallback = buildOverviewPayload(
      baseZones,
      'demo',
      opts.thresholds,
      opts.acknowledgedIds,
      opts.simulation,
    );
    return {
      ...fallback,
      fallbackReason:
        opts.mode === 'live'
          ? err instanceof Error
            ? `Backend unreachable (${err.message}) — showing DEMO DATA`
            : 'Backend unreachable — showing DEMO DATA'
          : undefined,
    };
  }
}

export async function fetchHeatmapGeoJson(
  overview: EnvironmentOverviewPayload,
  param: MapLayerParam,
): Promise<HeatmapFeatureCollection> {
  try {
    const qs = new URLSearchParams({
      mode: overview.provenance.mode,
      param,
    });
    if (overview.simulationApplied.enabled) {
      qs.set('simEnabled', 'true');
      qs.set('simAqiDelta', String(overview.simulationApplied.aqiDelta));
      if (overview.simulationApplied.windKmhOverride != null) {
        qs.set('simWindKmh', String(overview.simulationApplied.windKmhOverride));
      }
    }
    const res = await fetch(`/api/environment/heatmap?${qs.toString()}`);
    if (!res.ok) throw new Error('Heatmap endpoint unavailable');
    return (await res.json()) as HeatmapFeatureCollection;
  } catch {
    return buildHeatmapCollection(overview.zones, param);
  }
}

export async function postAcknowledgeAlert(alertId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/environment/alerts/${encodeURIComponent(alertId)}/acknowledge`, {
      method: 'POST',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function postUpdateThresholds(thresholds: AlertThresholdConfig): Promise<void> {
  try {
    await fetch('/api/environment/thresholds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(thresholds || DEFAULT_THRESHOLDS),
    });
  } catch {
    /* local state still applies deterministically */
  }
}

export async function fetchWinterTwinExport(
  overview: EnvironmentOverviewPayload,
  param: MapLayerParam,
): Promise<WinterTwinPayload> {
  try {
    const qs = new URLSearchParams({ mode: overview.provenance.mode, param });
    if (overview.simulationApplied.enabled) {
      qs.set('simEnabled', 'true');
      qs.set('simAqiDelta', String(overview.simulationApplied.aqiDelta));
      if (overview.simulationApplied.windKmhOverride != null) {
        qs.set('simWindKmh', String(overview.simulationApplied.windKmhOverride));
      }
    }
    const res = await fetch(`/api/environment/winter-twin?${qs.toString()}`);
    if (!res.ok) throw new Error('WINTER-TWIN endpoint unavailable');
    return (await res.json()) as WinterTwinPayload;
  } catch {
    return buildWinterTwinPayload(overview, param);
  }
}

export async function queryWinterIntelligence(opts: {
  question: string;
  mode: DataMode;
  selectedZoneId: string;
  simulation: ScenarioSimulation;
}): Promise<AssistantResponse> {
  const res = await fetch('/api/environment/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    throw new Error(`Assistant request failed (HTTP ${res.status})`);
  }
  return (await res.json()) as AssistantResponse;
}
