import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMapView,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Eye,
  Globe,
  Layers,
  Leaf,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildHeatmapCollection, getCpcbCategory, getParamLayerColor } from '../data/demoDataset';
import type { DataProvenance, MapLayerParam, ZoneData } from '../types/environment';
import {
  buildCurvedCorridorPath,
  type BypassWaypoint,
  computePolylineLengthKm,
  detectHotspotZones,
  formatDurationSeconds,
  haversineKm,
  type HotspotZoneInfo,
  interpolateAlongPath,
  type LatLngPoint,
  normalizeLatLng,
  type RouteStrategy,
  sampleIdwAtPoint,
  scorePathExposure,
  selectCleanCorridorWaypoint,
} from '../utils/greenCorridor';
import {
  type ComputedRouteBundle,
  RouteNavigationPanel,
  type RouteStepSummary,
  type RouteTravelMode,
  type RouteVariantData,
  type SimTelemetry,
} from './RouteNavigationPanel';

export type MapThemeMode = 'DARK' | 'LIGHT';

interface BengaluruMapCardProps {
  zones: ZoneData[];
  selectedZone: ZoneData;
  mapLayer: MapLayerParam;
  tempUnit: 'C' | 'F';
  forceOfflineSvg: boolean;
  quotaExceeded: boolean;
  provenance?: DataProvenance;
  hasSharedApiProvider?: boolean;
  isFullscreen?: boolean;
  compact?: boolean;
  deferUntilVisible?: boolean;
  mapTheme?: MapThemeMode;
  cvdSafe?: boolean;
  onChangeMapTheme?: (theme: MapThemeMode) => void;
  onToggleCvdSafe?: () => void;
  onSelectZone: (zoneId: ZoneData['id']) => void;
  onChangeLayer: (layer: MapLayerParam) => void;
  onToggleOfflineSvg: () => void;
  onToggleFullscreen?: () => void;
}

const LAYER_OPTIONS: ReadonlyArray<{ id: MapLayerParam; label: string }> = [
  { id: 'aqi', label: 'AQI' },
  { id: 'pm25', label: 'PM2.5' },
  { id: 'pm10', label: 'PM10' },
  { id: 'temp', label: 'Temp' },
  { id: 'humidity', label: 'Humidity' },
  { id: 'wind', label: 'Wind' },
  { id: 'risk', label: 'Risk' },
];

export type MapFocusScope = 'globe' | 'india' | 'city';
export type MapBaseStyle = 'hybrid' | 'terrain' | 'roadmap';

const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };
const INDIA_CENTER = { lat: 20.5, lng: 78.9 };
const GLOBE_CENTER = { lat: 18.0, lng: 76.0 };
const SVG_BOUNDS = { minLon: 77.455, maxLon: 77.775, minLat: 12.83, maxLat: 13.14 };

const BASE_STYLE_OPTIONS: ReadonlyArray<{ id: MapBaseStyle; label: string }> = [
  { id: 'hybrid', label: 'Earth' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'roadmap', label: 'Streets' },
];

const FOCUS_SCOPE_OPTIONS: ReadonlyArray<{ id: MapFocusScope; label: string }> = [
  { id: 'globe', label: 'Globe' },
  { id: 'india', label: 'India' },
  { id: 'city', label: 'City' },
];

function projectLonLat(lon: number, lat: number): [number, number] {
  const x = 32 + ((lon - SVG_BOUNDS.minLon) / (SVG_BOUNDS.maxLon - SVG_BOUNDS.minLon)) * 396;
  const y = 324 - ((lat - SVG_BOUNDS.minLat) / (SVG_BOUNDS.maxLat - SVG_BOUNDS.minLat)) * 288;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

const SVG_RING_POINTS_STR = [
  [77.52, 13.03],
  [77.59, 13.05],
  [77.67, 13.01],
  [77.68, 12.93],
  [77.6, 12.9],
  [77.52, 12.94],
]
  .map((p) => projectLonLat(p[0], p[1]).join(','))
  .join(' ');

function buildOfflineBundle(
  origin: LatLngPoint,
  dest: LatLngPoint,
  originLabel: string,
  destLabel: string,
  travelMode: RouteTravelMode,
  zones: ZoneData[],
  hotspots: HotspotZoneInfo[],
  avoidHotspots: boolean,
  reqKey: string,
): ComputedRouteBundle {
  const speedKmh = travelMode === 'WALKING' ? 4.8 : travelMode === 'BICYCLING' ? 14 : 24;
  const directPath = buildCurvedCorridorPath(
    origin,
    { lat: (origin.lat + dest.lat) / 2, lng: (origin.lng + dest.lng) / 2 },
    dest,
    24,
  );
  const directKm = Math.max(0.8, haversineKm(origin, dest) * 1.18);
  const directDurSec = Math.max(240, Math.round((directKm / speedKmh) * 3600));
  const directExposure = scorePathExposure(directPath, zones, hotspots);

  const bypass = avoidHotspots
    ? selectCleanCorridorWaypoint(origin, dest, zones, hotspots)
    : null;

  const greenPath = bypass
    ? buildCurvedCorridorPath(origin, { lat: bypass.lat, lng: bypass.lng }, dest, 30)
    : directPath;
  const greenKm = bypass
    ? Math.max(directKm, computePolylineLengthKm(greenPath) * 1.18)
    : directKm;
  const greenDurSec = Math.max(240, Math.round((greenKm / speedKmh) * 3600));
  const greenExposure = scorePathExposure(greenPath, zones, hotspots);

  const directHotspotSet = new Set(directExposure.hotspotHits);
  const greenHotspotSet = new Set(greenExposure.hotspotHits);
  const avoided = Array.from(directHotspotSet).filter((h) => !greenHotspotSet.has(h));
  const aqiSavings =
    directExposure.avgAqi != null && greenExposure.avgAqi != null
      ? Math.max(0, directExposure.avgAqi - greenExposure.avgAqi)
      : null;
  const aqiSavingsPct =
    aqiSavings != null && directExposure.avgAqi && directExposure.avgAqi > 0
      ? Math.round((aqiSavings / directExposure.avgAqi) * 100)
      : null;

  const directSteps: RouteStepSummary[] = [
    {
      instruction: `Depart ${originLabel} along direct arterial corridor`,
      distanceText: `${(directKm * 0.45).toFixed(1)} km`,
      durationText: formatDurationSeconds(directDurSec * 0.45),
    },
    {
      instruction:
        directExposure.hotspotHits.length > 0
          ? `Pass near elevated zone: ${directExposure.hotspotHits.join(', ')}`
          : `Continue straight toward ${destLabel}`,
      distanceText: `${(directKm * 0.55).toFixed(1)} km`,
      durationText: formatDurationSeconds(directDurSec * 0.55),
    },
  ];

  const greenSteps: RouteStepSummary[] = bypass
    ? [
        {
          instruction: `Depart ${originLabel} toward ${bypass.label}`,
          distanceText: `${(greenKm * 0.48).toFixed(1)} km`,
          durationText: formatDurationSeconds(greenDurSec * 0.48),
        },
        {
          instruction: `Bypass hotspot perimeter via lower-exposure ring road`,
          distanceText: `${(greenKm * 0.24).toFixed(1)} km`,
          durationText: formatDurationSeconds(greenDurSec * 0.24),
        },
        {
          instruction: `Approach ${destLabel} along cleaner corridor`,
          distanceText: `${(greenKm * 0.28).toFixed(1)} km`,
          durationText: formatDurationSeconds(greenDurSec * 0.28),
        },
      ]
    : directSteps;

  return {
    key: reqKey,
    source: 'offline-estimate',
    originLabel,
    destLabel,
    originCoords: origin,
    destCoords: dest,
    travelMode,
    direct: {
      id: 'direct',
      label: 'Direct Baseline',
      source: 'offline-estimate',
      distanceKm: directKm,
      durationSec: directDurSec,
      durationLabel: formatDurationSeconds(directDurSec),
      path: directPath,
      exposure: directExposure,
      steps: directSteps,
      bypassWaypoint: null,
    },
    green: {
      id: 'green',
      label: 'Clean Green Corridor',
      source: 'offline-estimate',
      distanceKm: greenKm,
      durationSec: greenDurSec,
      durationLabel: formatDurationSeconds(greenDurSec),
      path: greenPath,
      exposure: greenExposure,
      steps: greenSteps,
      bypassWaypoint: bypass,
    },
    hotspotsAvoided: avoided.length > 0 ? avoided : bypass ? bypass.avoidedZoneIds : [],
    aqiSavings,
    aqiSavingsPct,
    extraKm: Math.max(0, greenKm - directKm),
    extraMin: Math.max(0, Math.round((greenDurSec - directDurSec) / 60)),
  };
}

function formatTemp(c: number | null, unit: 'C' | 'F'): string {
  if (c == null) return 'N/A';
  const v = unit === 'C' ? c : (c * 9) / 5 + 32;
  return `${v.toFixed(1)}°${unit}`;
}

function formatMarkerNumber(zone: ZoneData, layer: MapLayerParam, unit: 'C' | 'F'): string {
  if (layer === 'aqi') return zone.aqi == null ? '—' : `${zone.aqi}`;
  if (layer === 'pm25') return zone.pm25 == null ? '—' : `${Math.round(zone.pm25)}`;
  if (layer === 'pm10') return zone.pm10 == null ? '—' : `${Math.round(zone.pm10)}`;
  if (layer === 'temp') {
    if (zone.tempC == null) return '—';
    const v = unit === 'C' ? zone.tempC : (zone.tempC * 9) / 5 + 32;
    return `${Math.round(v)}°`;
  }
  if (layer === 'humidity') return zone.humidity == null ? '—' : `${Math.round(zone.humidity)}%`;
  if (layer === 'wind') return zone.windKmh == null ? '—' : `${Math.round(zone.windKmh)}`;
  return zone.risk.score == null ? '—' : `${zone.risk.score}`;
}

function formatLayerValue(zone: ZoneData, layer: MapLayerParam, unit: 'C' | 'F'): string {
  if (layer === 'aqi') return zone.aqi == null ? 'N/A' : `${zone.aqi} AQI`;
  if (layer === 'pm25') return zone.pm25 == null ? 'N/A' : `${zone.pm25} µg/m³`;
  if (layer === 'pm10') return zone.pm10 == null ? 'N/A' : `${zone.pm10} µg/m³`;
  if (layer === 'temp') return formatTemp(zone.tempC, unit);
  if (layer === 'humidity') return zone.humidity == null ? 'N/A' : `${zone.humidity}%`;
  if (layer === 'wind') return zone.windKmh == null ? 'N/A' : `${zone.windKmh} km/h ${zone.windDirLabel}`;
  return zone.risk.score == null ? 'Insufficient data' : `${zone.risk.score}/100`;
}

/* Colorblind-safe (Okabe-Ito inspired) uniform band mapping for ethical accessibility */
function getAccessibleLayerStyle(
  zone: ZoneData,
  layer: MapLayerParam,
  cvdSafe: boolean,
): ReturnType<typeof getParamLayerColor> {
  const base = getParamLayerColor(zone, layer);
  if (!cvdSafe || base.value == null) return base;

  const v = base.value;
  let ratio = 0.25;
  if (layer === 'aqi') ratio = Math.min(1, Math.max(0, v / 350));
  else if (layer === 'pm25') ratio = Math.min(1, Math.max(0, (v - 10) / 80));
  else if (layer === 'pm10') ratio = Math.min(1, Math.max(0, (v - 30) / 140));
  else if (layer === 'temp') ratio = Math.min(1, Math.max(0, (v - 14) / 14));
  else if (layer === 'humidity') ratio = Math.min(1, Math.max(0, (v - 45) / 50));
  else if (layer === 'wind') ratio = Math.min(1, Math.max(0, 1 - (v - 3) / 18));
  else ratio = Math.min(1, Math.max(0, v / 100));

  if (ratio >= 0.72) return { ...base, color: '#D55E00', fillRgba: 'rgba(213, 94, 0, 0.36)' };
  if (ratio >= 0.48) return { ...base, color: '#E69F00', fillRgba: 'rgba(230, 159, 0, 0.34)' };
  if (ratio >= 0.26) return { ...base, color: '#56B4E9', fillRgba: 'rgba(86, 180, 233, 0.32)' };
  return { ...base, color: '#0072B2', fillRgba: 'rgba(0, 114, 178, 0.32)' };
}

function getLegendConfig(layer: MapLayerParam, tempUnit: 'C' | 'F', cvdSafe: boolean): {
  minLabel: string;
  midLabel: string;
  maxLabel: string;
  gradient: string;
  note: string;
} {
  if (cvdSafe) {
    return {
      minLabel: layer === 'wind' ? 'Brisk' : 'Lower',
      midLabel: 'Moderate',
      maxLabel: layer === 'wind' ? 'Calm' : 'Higher',
      gradient: 'linear-gradient(90deg, #0072B2 0%, #56B4E9 35%, #E69F00 70%, #D55E00 100%)',
      note: 'CVD-Safe Uniform Scale',
    };
  }
  if (layer === 'aqi') {
    return {
      minLabel: '0 Good',
      midLabel: '150 Moderate',
      maxLabel: '500 Severe',
      gradient: 'linear-gradient(90deg, #22C55E 0%, #84CC16 20%, #FACC15 40%, #F97316 62%, #EF4444 82%, #991B1B 100%)',
      note: 'Indian CPCB AQI (0–500)',
    };
  }
  if (layer === 'wind') {
    return {
      minLabel: 'Calm (≤6)',
      midLabel: '10 km/h',
      maxLabel: '18+ km/h',
      gradient: 'linear-gradient(90deg, #F97316 0%, #FACC15 35%, #22C55E 70%, #7CE0B0 100%)',
      note: 'Surface Dispersion Wind',
    };
  }
  if (layer === 'pm25') {
    return {
      minLabel: '0',
      midLabel: '45 µg/m³',
      maxLabel: '90+ µg/m³',
      gradient: 'linear-gradient(90deg, #22C55E 0%, #FACC15 40%, #F97316 70%, #EF4444 100%)',
      note: 'PM2.5 Fine Particulates',
    };
  }
  if (layer === 'pm10') {
    return {
      minLabel: '0',
      midLabel: '90 µg/m³',
      maxLabel: '180+ µg/m³',
      gradient: 'linear-gradient(90deg, #22C55E 0%, #FACC15 40%, #F97316 70%, #EF4444 100%)',
      note: 'PM10 Coarse Dust',
    };
  }
  if (layer === 'temp') {
    return {
      minLabel: tempUnit === 'C' ? '14°C' : '57°F',
      midLabel: tempUnit === 'C' ? '20°C' : '68°F',
      maxLabel: tempUnit === 'C' ? '28°C' : '82°F',
      gradient: 'linear-gradient(90deg, #7CE0B0 0%, #22C55E 35%, #FACC15 70%, #EF4444 100%)',
      note: 'Ambient Temperature',
    };
  }
  if (layer === 'humidity') {
    return {
      minLabel: '45%',
      midLabel: '72%',
      maxLabel: '95%',
      gradient: 'linear-gradient(90deg, #22C55E 0%, #7CE0B0 45%, #8BC9E8 78%, #0284C7 100%)',
      note: 'Relative Humidity',
    };
  }
  return {
    minLabel: '0 Low',
    midLabel: '50 High',
    maxLabel: '100 V. High',
    gradient: 'linear-gradient(90deg, #22C55E 0%, #FACC15 40%, #F97316 68%, #EF4444 100%)',
    note: 'App-Defined Risk Score',
  };
}

/* ── Modern Google Routes API Dual-Corridor Controller (NO legacy DirectionsService!) ── */
interface RouteApiResponseShape {
  routes?: Array<{
    path?: unknown[];
    distanceMeters?: number;
    durationMillis?: number;
    viewport?: unknown;
    legs?: Array<{
      steps?: Array<{
        instructions?: string;
        localizedValues?: { distance?: string; staticDuration?: string };
      }>;
    }>;
    createPolylines?: (opts?: Record<string, unknown>) => Array<{
      setMap: (m: unknown) => void;
      setOptions?: (o: Record<string, unknown>) => void;
    }>;
  }>;
}

function parseRouteVariant(
  route: NonNullable<RouteApiResponseShape['routes']>[number],
  id: 'green' | 'direct',
  origin: LatLngPoint,
  dest: LatLngPoint,
  travelMode: RouteTravelMode,
  zones: ZoneData[],
  hotspots: HotspotZoneInfo[],
  bypassWaypoint: BypassWaypoint | null,
): RouteVariantData {
  const normalizedPath = (route.path || [])
    .map(normalizeLatLng)
    .filter((p): p is LatLngPoint => p != null);
  const fallbackPath =
    normalizedPath.length >= 2
      ? normalizedPath
      : bypassWaypoint
        ? buildCurvedCorridorPath(origin, { lat: bypassWaypoint.lat, lng: bypassWaypoint.lng }, dest, 26)
        : [origin, dest];

  const distKm =
    route.distanceMeters != null
      ? route.distanceMeters / 1000
      : computePolylineLengthKm(fallbackPath);
  const speedKmh = travelMode === 'WALKING' ? 4.8 : travelMode === 'BICYCLING' ? 14 : 24;
  const durationSec =
    route.durationMillis != null
      ? Math.max(60, Math.round(route.durationMillis / 1000))
      : Math.max(180, Math.round((distKm / speedKmh) * 3600));

  const steps: RouteStepSummary[] = [];
  for (const leg of route.legs || []) {
    for (const s of leg.steps || []) {
      if (s.instructions) {
        steps.push({
          instruction: String(s.instructions),
          distanceText: s.localizedValues?.distance || '',
          durationText: s.localizedValues?.staticDuration || '',
        });
      }
    }
  }

  return {
    id,
    label: id === 'green' ? 'Clean Green Corridor' : 'Direct Baseline',
    source: 'google-routes',
    distanceKm: distKm,
    durationSec,
    durationLabel: formatDurationSeconds(durationSec),
    path: fallbackPath,
    exposure: scorePathExposure(fallbackPath, zones, hotspots),
    steps,
    bypassWaypoint,
  };
}

const GoogleRoutesController = memo(function GoogleRoutesController({
  requestSeq,
  requestKey,
  originLat,
  originLng,
  destLat,
  destLng,
  originLabel,
  destLabel,
  travelMode,
  avoidHotspots,
  strategy,
  activeRouteId,
  mapTheme,
  cvdSafe,
  zones,
  hotspots,
  renderedBundle,
  onResult,
  onError,
  onDone,
}: {
  requestSeq: number;
  requestKey: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  originLabel: string;
  destLabel: string;
  travelMode: RouteTravelMode;
  avoidHotspots: boolean;
  strategy: RouteStrategy;
  activeRouteId: 'green' | 'direct';
  mapTheme: MapThemeMode;
  cvdSafe: boolean;
  zones: ZoneData[];
  hotspots: HotspotZoneInfo[];
  renderedBundle: ComputedRouteBundle | null;
  onResult: (bundle: ComputedRouteBundle | null) => void;
  onError: (msg: string | null) => void;
  onDone: () => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as {
    Route?: {
      computeRoutes: (req: Record<string, unknown>) => Promise<RouteApiResponseShape>;
    };
  } | null;

  const polylinesRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);
  const circlesRef = useRef<Array<{ setMap: (m: unknown) => void }>>([]);
  const cacheRef = useRef<Record<string, ComputedRouteBundle>>({});
  const inFlightRef = useRef<{ key: string } | null>(null);

  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const hotspotsRef = useRef(hotspots);
  hotspotsRef.current = hotspots;
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const clearPolylines = useCallback(() => {
    for (const p of polylinesRef.current) p.setMap(null);
    polylinesRef.current = [];
  }, []);

  const clearCircles = useCallback(() => {
    for (const c of circlesRef.current) c.setMap(null);
    circlesRef.current = [];
  }, []);

  /* Draw pollution hotspot avoidance rings when green-corridor routing is active */
  useEffect(() => {
    clearCircles();
    if (!map || !avoidHotspots) return;
    const win = window as unknown as {
      google?: {
        maps?: {
          Circle?: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
        };
      };
    };
    if (!win.google?.maps?.Circle) return;
    const created = hotspots.map(
      (hs) =>
        new win.google!.maps!.Circle!({
          map,
          center: { lat: hs.lat, lng: hs.lng },
          radius: hs.radiusMeters,
          strokeColor: cvdSafe ? '#D55E00' : hs.severity === 'severe' ? '#EF4444' : '#F97316',
          strokeOpacity: 0.8,
          strokeWeight: 1.8,
          fillColor: cvdSafe ? '#D55E00' : hs.severity === 'severe' ? '#EF4444' : '#F97316',
          fillOpacity: mapTheme === 'LIGHT' ? 0.14 : 0.18,
          clickable: false,
          zIndex: 2,
        }),
    );
    circlesRef.current = created;
    return () => clearCircles();
  }, [map, hotspots, avoidHotspots, mapTheme, cvdSafe, clearCircles]);

  /* Paint polylines for the currently computed bundle + active strategy */
  useEffect(() => {
    clearPolylines();
    if (!map || !renderedBundle) return;
    const win = window as unknown as {
      google?: {
        maps?: {
          Polyline?: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
        };
      };
    };
    const PolylineCtor = win.google?.maps?.Polyline;
    if (!PolylineCtor) return;

    const greenColor = cvdSafe
      ? '#0072B2'
      : mapTheme === 'LIGHT'
        ? '#059669'
        : '#22C55E';
    const greenHalo = cvdSafe
      ? 'rgba(0, 114, 178, 0.25)'
      : mapTheme === 'LIGHT'
        ? 'rgba(16, 185, 129, 0.26)'
        : 'rgba(124, 224, 176, 0.32)';
    const directColor = cvdSafe ? '#E69F00' : '#F59E0B';

    const lines: Array<{ setMap: (m: unknown) => void }> = [];

    if ((strategy === 'compare' || strategy === 'direct') && renderedBundle.direct.path.length >= 2) {
      const isFocused = activeRouteId === 'direct' || strategy === 'direct';
      lines.push(
        new PolylineCtor({
          path: renderedBundle.direct.path,
          strokeColor: directColor,
          strokeOpacity: 0,
          strokeWeight: isFocused ? 4 : 3,
          icons: [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: isFocused ? 0.92 : 0.65,
                strokeColor: directColor,
                scale: isFocused ? 3.2 : 2.6,
              },
              offset: '0',
              repeat: '12px',
            },
          ],
          map,
          zIndex: isFocused ? 14 : 6,
        }),
      );
    }

    if ((strategy === 'compare' || strategy === 'green') && renderedBundle.green.path.length >= 2) {
      const isFocused = activeRouteId === 'green' || strategy === 'green';
      // Wide luminous corridor halo
      lines.push(
        new PolylineCtor({
          path: renderedBundle.green.path,
          strokeColor: greenHalo,
          strokeOpacity: isFocused ? 0.9 : 0.5,
          strokeWeight: isFocused ? 13 : 9,
          map,
          zIndex: isFocused ? 12 : 7,
        }),
      );
      // Crisp primary green-corridor line
      lines.push(
        new PolylineCtor({
          path: renderedBundle.green.path,
          strokeColor: greenColor,
          strokeOpacity: isFocused ? 0.98 : 0.72,
          strokeWeight: isFocused ? 5 : 3.5,
          map,
          zIndex: isFocused ? 15 : 8,
        }),
      );
    }

    polylinesRef.current = lines;
    return () => clearPolylines();
  }, [map, renderedBundle, strategy, activeRouteId, mapTheme, cvdSafe, clearPolylines]);

  /* Compute direct + clean green corridor routes using modern Route.computeRoutes() */
  useEffect(() => {
    if (!map || requestSeq === 0) return;

    const cached = cacheRef.current[requestKey];
    if (cached) {
      onErrorRef.current(null);
      onResultRef.current(cached);
      onDoneRef.current();
      return;
    }

    if (!routesLib?.Route?.computeRoutes) return;
    if (inFlightRef.current?.key === requestKey) return;

    let cancelled = false;
    inFlightRef.current = { key: requestKey };
    const origin: LatLngPoint = { lat: originLat, lng: originLng };
    const dest: LatLngPoint = { lat: destLat, lng: destLng };
    const curZones = zonesRef.current;
    const curHotspots = hotspotsRef.current;
    const bypass = avoidHotspots
      ? selectCleanCorridorWaypoint(origin, dest, curZones, curHotspots)
      : null;

    const computePromise = (async (): Promise<ComputedRouteBundle> => {
      const baseResp = await routesLib.Route!.computeRoutes({
        origin,
        destination: dest,
        travelMode,
        computeAlternativeRoutes: true,
        fields: ['path', 'legs', 'distanceMeters', 'durationMillis', 'viewport'],
      });

      const baseRoutes = baseResp?.routes || [];
      if (baseRoutes.length === 0) {
        throw new Error('NO_ROUTE');
      }

      const directVariant = parseRouteVariant(
        baseRoutes[0],
        'direct',
        origin,
        dest,
        travelMode,
        curZones,
        curHotspots,
        null,
      );

      let greenVariant: RouteVariantData | null = null;

      // Pick the cleanest alternative returned directly by Google Routes
      if (baseRoutes.length > 1) {
        const altVariants = baseRoutes
          .slice(1)
          .map((r) => parseRouteVariant(r, 'green', origin, dest, travelMode, curZones, curHotspots, null));
        altVariants.sort((a, b) => (a.exposure.avgAqi ?? 999) - (b.exposure.avgAqi ?? 999));
        if ((altVariants[0].exposure.avgAqi ?? 999) <= (directVariant.exposure.avgAqi ?? 999)) {
          greenVariant = altVariants[0];
        }
      }

      // If hotspot avoidance is ON and we have a clean bypass waypoint, request a true detour route
      if (avoidHotspots && bypass) {
        try {
          const greenResp = await routesLib.Route!.computeRoutes({
            origin,
            destination: dest,
            intermediates: [{ location: { lat: bypass.lat, lng: bypass.lng }, via: true }],
            travelMode,
            fields: ['path', 'legs', 'distanceMeters', 'durationMillis', 'viewport'],
          });
          const gRoute = greenResp?.routes?.[0];
          if (gRoute) {
            const candidateGreen = parseRouteVariant(
              gRoute,
              'green',
              origin,
              dest,
              travelMode,
              curZones,
              curHotspots,
              bypass,
            );
            const curBestAqi = greenVariant?.exposure.avgAqi ?? directVariant.exposure.avgAqi ?? 999;
            if ((candidateGreen.exposure.avgAqi ?? 999) <= curBestAqi + 2 || !greenVariant) {
              greenVariant = candidateGreen;
            }
          }
        } catch {
          // Graceful fallback if intermediates `via` is restricted on this key/mode
        }
      }

      const finalGreen: RouteVariantData = greenVariant || {
        ...directVariant,
        id: 'green',
        label: 'Clean Green Corridor',
        bypassWaypoint: null,
      };

      const directHits = new Set(directVariant.exposure.hotspotHits);
      const greenHits = new Set(finalGreen.exposure.hotspotHits);
      const avoided = Array.from(directHits).filter((h) => !greenHits.has(h));
      const aqiSavings =
        directVariant.exposure.avgAqi != null && finalGreen.exposure.avgAqi != null
          ? Math.max(0, directVariant.exposure.avgAqi - finalGreen.exposure.avgAqi)
          : null;
      const aqiSavingsPct =
        aqiSavings != null && directVariant.exposure.avgAqi && directVariant.exposure.avgAqi > 0
          ? Math.round((aqiSavings / directVariant.exposure.avgAqi) * 100)
          : null;

      return {
        key: requestKey,
        source: 'google-routes',
        originLabel,
        destLabel,
        originCoords: origin,
        destCoords: dest,
        travelMode,
        direct: directVariant,
        green: finalGreen,
        hotspotsAvoided: avoided.length > 0 ? avoided : finalGreen.bypassWaypoint ? finalGreen.bypassWaypoint.avoidedZoneIds : [],
        aqiSavings,
        aqiSavingsPct,
        extraKm: Math.max(0, finalGreen.distanceKm - directVariant.distanceKm),
        extraMin: Math.max(0, Math.round((finalGreen.durationSec - directVariant.durationSec) / 60)),
      };
    })();

    void computePromise
      .then((bundle) => {
        if (cancelled) return;
        cacheRef.current[requestKey] = bundle;
        onErrorRef.current(null);
        onResultRef.current(bundle);
        onDoneRef.current();
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onErrorRef.current(
          'Live Routes API unavailable for this key — displaying simulated green-corridor geometry.',
        );
        onResultRef.current(
          buildOfflineBundle(
            origin,
            dest,
            originLabel,
            destLabel,
            travelMode,
            curZones,
            curHotspots,
            avoidHotspots,
            requestKey,
          ),
        );
        onDoneRef.current();
      })
      .finally(() => {
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    map,
    routesLib,
    requestSeq,
    requestKey,
    originLat,
    originLng,
    destLat,
    destLng,
    originLabel,
    destLabel,
    travelMode,
    avoidHotspots,
  ]);

  useEffect(
    () => () => {
      clearPolylines();
      clearCircles();
    },
    [clearPolylines, clearCircles],
  );

  return null;
});

/* ── Google Maps Data Layer + Basemap Style + Direct Camera Controller ── */
const GoogleMapLayerController = memo(function GoogleMapLayerController({
  zones,
  selectedZone,
  mapLayer,
  mapTheme,
  mapBaseStyle,
  cvdSafe,
  scope,
  cameraCommand,
  onSelectZone,
}: {
  zones: ZoneData[];
  selectedZone: ZoneData;
  mapLayer: MapLayerParam;
  mapTheme: MapThemeMode;
  mapBaseStyle: MapBaseStyle;
  cvdSafe: boolean;
  scope: MapFocusScope;
  cameraCommand: { seq: number; type: 'zoomIn' | 'zoomOut' | 'reset' | 'scope' };
  onSelectZone: (zoneId: ZoneData['id']) => void;
}) {
  const map = useMap();
  const dataLoadedRef = useRef(false);
  const prevZoneIdRef = useRef<ZoneData['id']>(selectedZone.id);
  const onSelectRef = useRef(onSelectZone);
  onSelectRef.current = onSelectZone;

  const zoneLookup = useMemo(() => {
    const rec: Record<string, ZoneData> = {};
    for (const z of zones) rec[z.id] = z;
    return rec;
  }, [zones]);

  useEffect(() => {
    if (!map) return;

    if (!dataLoadedRef.current) {
      const geo = buildHeatmapCollection(zones, mapLayer);
      map.data.addGeoJson(geo as unknown as object);
      dataLoadedRef.current = true;
    }

    const clickListener = map.data.addListener(
      'click',
      (ev: { feature: { getProperty: (name: string) => unknown } }) => {
        const zid = ev.feature.getProperty('zoneId') as ZoneData['id'] | undefined;
        if (zid) onSelectRef.current(zid);
      },
    );

    return () => {
      clickListener.remove();
    };
  }, [map]);

  /* Sync Google Maps basemap type (Earth hybrid / Terrain / Streets roadmap) smoothly */
  useEffect(() => {
    if (!map) return;
    if (typeof (map as { setMapTypeId?: (id: string) => void }).setMapTypeId === 'function') {
      (map as { setMapTypeId: (id: string) => void }).setMapTypeId(mapBaseStyle);
    }
  }, [map, mapBaseStyle]);

  useEffect(() => {
    if (!map) return;
    const isSatelliteOrTerrain = mapBaseStyle === 'hybrid' || mapBaseStyle === 'terrain';
    map.data.setStyle((feature: { getProperty: (name: string) => unknown }) => {
      const zid = feature.getProperty('zoneId') as string;
      const zone = zoneLookup[zid];
      if (!zone) return {};
      const style = getAccessibleLayerStyle(zone, mapLayer, cvdSafe);
      const isSelected = zid === selectedZone.id;
      // Keep polygons subtly translucent over Earth/Terrain so real buildings, parks & water shine through
      const fillOpacity = isSatelliteOrTerrain
        ? isSelected ? 0.24 : 0.13
        : mapTheme === 'LIGHT'
          ? isSelected ? 0.28 : 0.15
          : isSelected ? 0.34 : 0.19;
      return {
        fillColor: style.color,
        fillOpacity,
        strokeColor: isSelected
          ? isSatelliteOrTerrain ? '#7CE0B0' : mapTheme === 'LIGHT' ? '#0F172A' : '#7CE0B0'
          : style.color,
        strokeWeight: isSelected ? 2.6 : 1.25,
        strokeOpacity: isSelected ? 0.95 : 0.7,
      };
    });
  }, [map, zoneLookup, mapLayer, mapTheme, mapBaseStyle, cvdSafe, selectedZone.id]);

  useEffect(() => {
    if (!map) return;
    if (prevZoneIdRef.current !== selectedZone.id) {
      prevZoneIdRef.current = selectedZone.id;
      if (scope === 'city') {
        map.panTo({ lat: selectedZone.centroid.lat, lng: selectedZone.centroid.lon });
        const curZoom = map.getZoom() || 11.8;
        if (curZoom < 11.8) map.setZoom(12.2);
      }
    }
  }, [map, scope, selectedZone.id, selectedZone.centroid.lat, selectedZone.centroid.lon]);

  useEffect(() => {
    if (!map || cameraCommand.seq === 0) return;

    if (cameraCommand.type === 'zoomIn') {
      const cur = map.getZoom() || 11.8;
      map.setZoom(Math.min(18, cur + 1));
    } else if (cameraCommand.type === 'zoomOut') {
      const cur = map.getZoom() || 11.8;
      map.setZoom(Math.max(2, cur - 1));
    } else if (cameraCommand.type === 'reset') {
      map.panTo(BENGALURU_CENTER);
      map.setZoom(12);
    } else if (cameraCommand.type === 'scope') {
      if (scope === 'globe') {
        map.panTo(GLOBE_CENTER);
        map.setZoom(2.8);
      } else if (scope === 'india') {
        map.panTo(INDIA_CENTER);
        map.setZoom(5);
      } else {
        map.panTo(BENGALURU_CENTER);
        map.setZoom(12);
      }
    }
  }, [map, cameraCommand, scope]);

  return null;
});

/* ── Artistic Concentric Ring Marker & Selected Teardrop Pin (Dark/Light aware) ── */
const ZoneCentroidMarker = memo(function ZoneCentroidMarker({
  zone,
  layerColor,
  mapLayer,
  mapTheme,
  markerNumber,
  formattedValue,
  isSelected,
  infoOpen,
  onSelectMarker,
  onCloseInfo,
}: {
  zone: ZoneData;
  layerColor: string;
  mapLayer: MapLayerParam;
  mapTheme: MapThemeMode;
  markerNumber: string;
  formattedValue: string;
  isSelected: boolean;
  infoOpen: boolean;
  onSelectMarker: (zoneId: ZoneData['id']) => void;
  onCloseInfo: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const handleClick = useCallback(() => {
    onSelectMarker(zone.id);
  }, [onSelectMarker, zone.id]);

  const windDeg = zone.windDirDeg ?? 0;
  const isLight = mapTheme === 'LIGHT';
  const pinFill = isLight ? '#FFFFFF' : '#061a24';
  const pinText = isLight ? '#0F172A' : '#FFFFFF';
  const chipBg = isLight
    ? 'bg-white/95 text-slate-900 border-slate-300/80 shadow-sm'
    : 'bg-[#061b26]/90 text-white border-white/15 shadow-md';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: zone.centroid.lat, lng: zone.centroid.lon }}
        title={`${zone.id} ${zone.name} · ${formattedValue}`}
        zIndex={isSelected ? 30 : 12}
        onClick={handleClick}
      >
        {isSelected ? (
          <div className="relative flex flex-col items-center cursor-pointer select-none">
            <div
              className="absolute bottom-[-8px] h-14 w-14 rounded-full pointer-events-none"
              style={{
                background: `radial-gradient(circle, ${layerColor}50 0%, ${layerColor}18 52%, transparent 74%)`,
              }}
            />
            {mapLayer === 'wind' && zone.windDirDeg != null && (
              <div
                className="wa-map-wind-arrow pointer-events-none absolute -top-6 flex items-center justify-center"
                style={{ transform: `rotate(${windDeg}deg)`, color: isLight ? '#0284C7' : '#7CE0B0' }}
                aria-hidden="true"
              >
                <Navigation className="h-4 w-4 fill-current opacity-85" />
              </div>
            )}
            <svg width="46" height="58" viewBox="0 0 46 58" className="drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]">
              <path
                d="M23 2C11.95 2 3 10.95 3 22c0 14.2 17.1 30.8 18.6 32.2a2 2 0 0 0 2.8 0C25.9 52.8 43 36.2 43 22 43 10.95 34.05 2 23 2Z"
                fill={pinFill}
                stroke={layerColor}
                strokeWidth="3"
              />
              <circle
                cx="23"
                cy="21"
                r="14"
                fill="none"
                stroke={isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.22)'}
                strokeWidth="1.2"
              />
              <text
                x="23"
                y="26"
                textAnchor="middle"
                fill={pinText}
                fontSize="13"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {markerNumber}
              </text>
            </svg>
            <span className={`mt-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${chipBg}`}>
              {zone.short}
            </span>
          </div>
        ) : (
          <div className="relative flex flex-col items-center cursor-pointer select-none group">
            <div className="relative flex h-[72px] w-[72px] items-center justify-center transition-transform duration-150 group-hover:scale-105">
              <span className="absolute inset-0 rounded-full" style={{ backgroundColor: `${layerColor}24` }} />
              <span className="absolute inset-[10px] rounded-full" style={{ backgroundColor: `${layerColor}38` }} />
              <span
                className="absolute inset-[19px] rounded-full border"
                style={{
                  borderColor: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.32)',
                  backgroundColor: `${layerColor}D6`,
                  boxShadow: `0 0 14px ${layerColor}55`,
                }}
              />
              <span className="relative z-10 font-mono-num text-[12.5px] font-bold text-[#04121b]">
                {markerNumber}
              </span>
              {mapLayer === 'wind' && zone.windDirDeg != null && (
                <span
                  className="wa-map-wind-arrow absolute -top-2 flex items-center justify-center"
                  style={{ transform: `rotate(${windDeg}deg)`, color: isLight ? '#0284C7' : '#7CE0B0' }}
                  aria-hidden="true"
                >
                  <Navigation className="h-3.5 w-3.5 fill-current opacity-80" />
                </span>
              )}
            </div>
            <span className={`-mt-2 rounded border px-1.5 py-0.5 text-[9.5px] font-medium whitespace-nowrap ${chipBg}`}>
              {zone.short}
            </span>
          </div>
        )}
      </AdvancedMarker>

      {infoOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo}>
          <div className="min-w-[210px] text-xs text-[#04121b] leading-relaxed">
            <div className="font-bold">
              {zone.id} · {zone.name}
            </div>
            <div className="text-[11px] text-slate-600">{zone.corridor}</div>
            <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-num font-bold">
              <span>{formattedValue}</span>
              <span className="text-[10px] font-semibold uppercase text-slate-700">
                CPCB {getCpcbCategory(zone.aqi).label}
              </span>
            </div>
            <div className="mt-1 text-[10px] text-slate-600">
              PM2.5: {zone.pm25 ?? 'N/A'} µg/m³ · Wind: {zone.windKmh ?? 'N/A'} km/h {zone.windDirLabel}
            </div>
            <div className="mt-1 border-t border-slate-200 pt-1 text-[10px] text-slate-500">
              Completeness: {zone.risk.completenessPct}% ·{' '}
              {zone.classification === 'actual'
                ? 'Live observation'
                : zone.classification === 'stale'
                  ? 'Stale last-known live'
                  : 'DEMO DATA'}
              <br />
              Logical corridor centroid (not exact residence).
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
});

/* ── Fast Offline Structural Vector Fallback SVG (Rich Blue-Green Globe + City Corridor) ── */
const OfflineVectorMap = memo(function OfflineVectorMap({
  zones,
  hotspots,
  selectedZoneId,
  mapLayer,
  mapTheme,
  cvdSafe,
  scope,
  zoom,
  tempUnit,
  routeBundle,
  strategy,
  avoidHotspots,
  activeRouteId,
  vehiclePos,
  onSelectZone,
  onFocusCity,
}: {
  zones: ZoneData[];
  hotspots: HotspotZoneInfo[];
  selectedZoneId: ZoneData['id'];
  mapLayer: MapLayerParam;
  mapTheme: MapThemeMode;
  cvdSafe: boolean;
  scope: MapFocusScope;
  zoom: number;
  tempUnit: 'C' | 'F';
  routeBundle: ComputedRouteBundle | null;
  strategy: RouteStrategy;
  avoidHotspots: boolean;
  activeRouteId: 'green' | 'direct';
  vehiclePos: { point: LatLngPoint; bearingDeg: number } | null;
  onSelectZone: (zoneId: ZoneData['id']) => void;
  onFocusCity: () => void;
}) {
  const isLight = mapTheme === 'LIGHT';
  const bgFill = isLight ? '#EEF4F7' : '#051a24';
  const gridStroke = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)';
  const labelFill = isLight ? '#0F172A' : '#FFFFFF';
  const roadStroke = isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.28)';

  const projectedVectors = useMemo(
    () =>
      zones.map((z) => {
        const pointsStr = z.polygon.map((c) => projectLonLat(c[0], c[1]).join(',')).join(' ');
        const [cx, cy] = projectLonLat(z.centroid.lon, z.centroid.lat);
        return { id: z.id, short: z.short, pointsStr, cx, cy, zone: z };
      }),
    [zones],
  );

  const layerStyles = useMemo(() => {
    const map: Record<string, ReturnType<typeof getParamLayerColor>> = {};
    for (const z of zones) {
      map[z.id] = getAccessibleLayerStyle(z, mapLayer, cvdSafe);
    }
    return map;
  }, [zones, mapLayer, cvdSafe]);

  const directPolyStr = useMemo(() => {
    if (!routeBundle) return null;
    return routeBundle.direct.path
      .map((p) => projectLonLat(p.lng, p.lat).join(','))
      .join(' ');
  }, [routeBundle]);

  const greenPolyStr = useMemo(() => {
    if (!routeBundle) return null;
    return routeBundle.green.path
      .map((p) => projectLonLat(p.lng, p.lat).join(','))
      .join(' ');
  }, [routeBundle]);

  const bypassSvgPt = useMemo(() => {
    const bp = routeBundle?.green.bypassWaypoint;
    if (!bp) return null;
    const [x, y] = projectLonLat(bp.lng, bp.lat);
    return { x, y, label: bp.label };
  }, [routeBundle]);

  const vehicleSvg = useMemo(() => {
    if (!vehiclePos) return null;
    const [x, y] = projectLonLat(vehiclePos.point.lng, vehiclePos.point.lat);
    return { x, y, bearingDeg: vehiclePos.bearingDeg };
  }, [vehiclePos]);

  const zoomGroupStyle = useMemo(
    () => ({
      transform: `scale(${zoom})`,
      transformOrigin: '230px 175px',
      transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
      willChange: 'transform',
    }),
    [zoom],
  );

  if (scope === 'globe' || scope === 'india') {
    const isIndiaFocus = scope === 'india';
    return (
      <svg
        viewBox="0 0 460 350"
        className="h-full w-full"
        shapeRendering="geometricPrecision"
        aria-label={isIndiaFocus ? 'India Regional Earth View' : 'Global Blue and Green Earth View'}
      >
        <defs>
          <radialGradient id="waSpaceBackdrop" cx="50%" cy="48%" r="65%">
            <stop offset="0%" stopColor={isLight ? '#dbeafe' : '#082c42'} />
            <stop offset="100%" stopColor={isLight ? '#eff6ff' : '#030e17'} />
          </radialGradient>
          <radialGradient id="waOceanSphere" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="42%" stopColor="#0284c7" />
            <stop offset="82%" stopColor="#075985" />
            <stop offset="100%" stopColor="#082f49" />
          </radialGradient>
          <linearGradient id="waLandGreen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4ade80" />
            <stop offset="55%" stopColor="#16a34a" />
            <stop offset="100%" stopColor="#166534" />
          </linearGradient>
          <linearGradient id="waLandWarm" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#86efac" />
            <stop offset="52%" stopColor="#22c55e" />
            <stop offset="100%" stopColor="#15803d" />
          </linearGradient>
          <radialGradient id="waAtmoGlow" cx="50%" cy="50%" r="54%">
            <stop offset="76%" stopColor="#38bdf8" stopOpacity="0" />
            <stop offset="93%" stopColor="#7dd3fc" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
          <clipPath id="waGlobeClip">
            <circle cx="230" cy="175" r="142" />
          </clipPath>
        </defs>

        <rect width="460" height="350" fill="url(#waSpaceBackdrop)" />

        <g
          style={{
            ...zoomGroupStyle,
            transform: isIndiaFocus ? `scale(${zoom * 1.95}) translate(-14px, 4px)` : zoomGroupStyle.transform,
          }}
        >
          {/* Soft Blue Atmospheric Rim */}
          <circle cx="230" cy="175" r="162" fill="url(#waAtmoGlow)" pointerEvents="none" />

          {/* Vivid Blue Ocean Sphere */}
          <circle cx="230" cy="175" r="142" fill="url(#waOceanSphere)" />

          <g clipPath="url(#waGlobeClip)">
            {/* Subtle Ocean Latitude / Longitude Graticule */}
            {[-90, -45, 0, 45, 90].map((dy) => (
              <ellipse
                key={`lat-${dy}`}
                cx="230"
                cy={175 + dy * 0.92}
                rx="142"
                ry={Math.max(10, 42 - Math.abs(dy) * 0.25)}
                fill="none"
                stroke="rgba(224,242,254,0.16)"
                strokeWidth="0.7"
              />
            ))}
            {[46, 94, 134].map((rx) => (
              <ellipse
                key={`lon-${rx}`}
                cx="230"
                cy="175"
                rx={rx}
                ry="142"
                fill="none"
                stroke="rgba(224,242,254,0.14)"
                strokeWidth="0.7"
              />
            ))}

            {/* Africa & Arabian Peninsula (Lush Green Landmass) */}
            <path
              d="M84,126 L128,118 L156,138 L150,168 L174,198 L156,248 L138,284 L118,266 L108,224 L92,190 L82,158 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.45)"
              strokeWidth="0.8"
            />
            <path
              d="M150,136 L186,128 L208,148 L194,174 L168,176 L154,158 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.4)"
              strokeWidth="0.8"
            />
            {/* Madagascar */}
            <path
              d="M174,242 L182,236 L184,262 L172,268 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.4)"
              strokeWidth="0.6"
            />

            {/* Europe & Eurasia */}
            <path
              d="M98,86 L138,54 L208,42 L286,52 L348,80 L358,114 L322,126 L284,120 L254,132 L212,126 L176,126 L146,118 L112,110 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.45)"
              strokeWidth="0.8"
            />

            {/* India Subcontinent (Highlighted Emerald Green) */}
            <path
              d="M214,124 L256,118 L278,138 L272,164 L256,198 L244,214 L232,192 L222,158 Z"
              fill="url(#waLandWarm)"
              stroke="#dcfce7"
              strokeWidth="1.25"
            />
            {/* Sri Lanka */}
            <ellipse cx="251" cy="222" rx="4.2" ry="6.2" fill="#22c55e" stroke="#dcfce7" strokeWidth="0.7" />

            {/* Southeast Asia & Indonesia Archipelago */}
            <path
              d="M278,142 L314,146 L332,172 L318,196 L300,192 L292,168 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.42)"
              strokeWidth="0.8"
            />
            <path
              d="M306,204 L326,214 L344,216 L354,224 L334,228 L302,216 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.4)"
              strokeWidth="0.7"
            />

            {/* Australia */}
            <path
              d="M312,248 L352,242 L370,268 L356,294 L320,290 L304,268 Z"
              fill="url(#waLandGreen)"
              stroke="rgba(220,252,231,0.42)"
              strokeWidth="0.8"
            />

            {/* Soft sunlit cloud/atmosphere highlight */}
            <ellipse cx="182" cy="112" rx="68" ry="22" fill="#ffffff" fillOpacity="0.1" transform="rotate(-16 182 112)" />
            <ellipse cx="290" cy="238" rx="48" ry="12" fill="#ffffff" fillOpacity="0.08" transform="rotate(10 290 238)" />
          </g>

          {/* Subtle Sphere Border */}
          <circle cx="230" cy="175" r="142" fill="none" stroke="rgba(186,230,253,0.55)" strokeWidth="1.2" />

          {/* Ocean Labels for Geographic Clarity */}
          {!isIndiaFocus && (
            <>
              <text x="192" y="214" textAnchor="middle" fill="rgba(224,242,254,0.75)" fontSize="7.5" fontWeight="600" letterSpacing="0.08em">
                ARABIAN SEA
              </text>
              <text x="278" y="206" textAnchor="middle" fill="rgba(224,242,254,0.75)" fontSize="7" fontWeight="600" letterSpacing="0.06em">
                BAY OF BENGAL
              </text>
              <text x="242" y="262" textAnchor="middle" fill="rgba(224,242,254,0.68)" fontSize="8" fontWeight="600" letterSpacing="0.1em">
                INDIAN OCEAN
              </text>
            </>
          )}

          {/* Clickable Bengaluru Beacon */}
          <g
            onClick={onFocusCity}
            className="cursor-pointer"
            role="button"
            tabIndex={0}
            aria-label="Zoom into Bengaluru city view"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onFocusCity();
              }
            }}
          >
            <circle cx="243" cy="190" r="16" fill="#7CE0B0" fillOpacity="0.32" />
            <circle cx="243" cy="190" r="9" fill="#7CE0B0" fillOpacity="0.55" />
            <circle cx="243" cy="190" r="4.8" fill="#FFFFFF" stroke="#04121b" strokeWidth="1.4" />
            <rect x="252" y="178" width="96" height="22" rx="7" fill="rgba(4,18,27,0.86)" stroke="rgba(124,224,176,0.65)" strokeWidth="0.8" />
            <text x="300" y="192.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.2" fontWeight="700">
              Bengaluru · Tap
            </text>
          </g>
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 460 350"
      className="h-full w-full"
      shapeRendering="geometricPrecision"
      aria-label="Bengaluru Monitoring Zones Structural Map"
    >
      <defs>
        <pattern id={`waMapGrid-${mapTheme}`} width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke={gridStroke} strokeWidth="0.7" />
        </pattern>
        {projectedVectors.map((pv) => {
          const st = layerStyles[pv.id];
          return (
            <radialGradient key={pv.id} id={`heatV3-${pv.id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={st.color} stopOpacity={isLight ? '0.42' : '0.56'} />
              <stop offset="55%" stopColor={st.color} stopOpacity="0.16" />
              <stop offset="100%" stopColor={st.color} stopOpacity="0" />
            </radialGradient>
          );
        })}
      </defs>
      <rect width="460" height="350" fill={bgFill} />
      <rect width="460" height="350" fill={`url(#waMapGrid-${mapTheme})`} />
      <g style={zoomGroupStyle}>
        <polygon
          points={SVG_RING_POINTS_STR}
          fill="none"
          stroke={roadStroke}
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        {projectedVectors.map((pv) => {
          const style = layerStyles[pv.id];
          const isSel = pv.id === selectedZoneId;
          const isStaleOrMissing =
            pv.zone.classification === 'stale' || pv.zone.risk.completenessPct < 100;
          return (
            <g key={`poly-${pv.id}`}>
              <polygon
                points={pv.pointsStr}
                fill={style.fillRgba}
                stroke={isSel ? (isLight ? '#0F172A' : '#7CE0B0') : isLight ? 'rgba(15,23,42,0.3)' : 'rgba(255,255,255,0.4)'}
                strokeWidth={isSel ? 2.2 : 1.0}
                strokeDasharray={isStaleOrMissing ? '4 3' : undefined}
              />
              <circle cx={pv.cx} cy={pv.cy} r="68" fill={`url(#heatV3-${pv.id})`} pointerEvents="none" />
            </g>
          );
        })}

        {/* Active Pollution Hotspot Exclusion Rings */}
        {avoidHotspots &&
          hotspots.map((hs) => {
            const [hx, hy] = projectLonLat(hs.lng, hs.lat);
            const rPx = hs.severity === 'severe' ? 42 : 34;
            const ringCol = cvdSafe ? '#D55E00' : hs.severity === 'severe' ? '#EF4444' : '#F97316';
            return (
              <g key={`hs-${hs.zoneId}`} pointerEvents="none">
                <circle
                  cx={hx}
                  cy={hy}
                  r={rPx}
                  fill={ringCol}
                  fillOpacity="0.14"
                  stroke={ringCol}
                  strokeWidth="1.6"
                  strokeDasharray="5 3"
                />
                <text
                  x={hx}
                  y={hy - rPx - 4}
                  textAnchor="middle"
                  fill={ringCol}
                  fontSize="8.2"
                  fontWeight="700"
                  letterSpacing="0.06em"
                >
                  HOTSPOT · AVOID
                </text>
              </g>
            );
          })}

        {/* Direct Route Baseline (Dashed) */}
        {directPolyStr && (strategy === 'compare' || strategy === 'direct') && (
          <g pointerEvents="none">
            <polyline
              points={directPolyStr}
              fill="none"
              stroke={cvdSafe ? '#E69F00' : '#F59E0B'}
              strokeWidth={activeRouteId === 'direct' || strategy === 'direct' ? '3.4' : '2.4'}
              strokeOpacity={activeRouteId === 'direct' || strategy === 'direct' ? '0.95' : '0.68'}
              strokeDasharray="6 4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Clean Green Corridor Route (Glowing Emerald Curve) */}
        {greenPolyStr && (strategy === 'compare' || strategy === 'green') && (
          <g pointerEvents="none">
            <polyline
              points={greenPolyStr}
              fill="none"
              stroke={cvdSafe ? '#0072B2' : '#22C55E'}
              strokeOpacity="0.28"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={greenPolyStr}
              fill="none"
              stroke={cvdSafe ? '#0072B2' : isLight ? '#059669' : '#7CE0B0'}
              strokeWidth={activeRouteId === 'green' || strategy === 'green' ? '3.8' : '2.8'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {/* Clean Bypass Waypoint Badge */}
        {bypassSvgPt && (strategy === 'compare' || strategy === 'green') && (
          <g pointerEvents="none">
            <circle cx={bypassSvgPt.x} cy={bypassSvgPt.y} r="5.5" fill="#22C55E" stroke="#FFFFFF" strokeWidth="1.5" />
            <text
              x={bypassSvgPt.x}
              y={bypassSvgPt.y - 9}
              textAnchor="middle"
              fill={isLight ? '#065F46' : '#7CE0B0'}
              fontSize="8.5"
              fontWeight="700"
            >
              CLEAN BYPASS
            </text>
          </g>
        )}

        {/* Simulated Live Vehicle Arrow */}
        {vehicleSvg && (
          <g
            transform={`translate(${vehicleSvg.x}, ${vehicleSvg.y}) rotate(${vehicleSvg.bearingDeg})`}
            pointerEvents="none"
          >
            <circle r="11" fill="#7CE0B0" fillOpacity="0.3" />
            <path d="M0,-8 L6,6 L0,3 L-6,6 Z" fill="#FFFFFF" stroke="#04121b" strokeWidth="1.2" />
          </g>
        )}

        {projectedVectors.map((pv) => {
          const style = layerStyles[pv.id];
          const isSel = pv.id === selectedZoneId;
          const markerNum = formatMarkerNumber(pv.zone, mapLayer, tempUnit);
          const windDeg = pv.zone.windDirDeg ?? 0;

          return (
            <g
              key={pv.id}
              onClick={() => onSelectZone(pv.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectZone(pv.id);
                }
              }}
            >
              {mapLayer === 'wind' && pv.zone.windDirDeg != null && (
                <g transform={`translate(${pv.cx}, ${pv.cy}) rotate(${windDeg})`}>
                  <path
                    d="M0,-34 L5,-22 L0,-25 L-5,-22 Z"
                    fill={isLight ? '#0284C7' : '#7CE0B0'}
                    opacity="0.92"
                    className="wa-map-wind-arrow"
                  />
                  <line
                    x1="0"
                    y1="-25"
                    x2="0"
                    y2="-16"
                    stroke={isLight ? '#0284C7' : '#7CE0B0'}
                    strokeWidth="1.5"
                    opacity="0.7"
                  />
                </g>
              )}

              {isSel ? (
                <g transform={`translate(${pv.cx - 19}, ${pv.cy - 44})`}>
                  <path
                    d="M19 2C10.2 2 3 9.2 3 18c0 11.4 13.7 24.4 14.9 25.5a1.6 1.6 0 0 0 2.2 0C21.3 42.4 35 29.4 35 18 35 9.2 27.8 2 19 2Z"
                    fill={isLight ? '#FFFFFF' : '#061a24'}
                    stroke={style.color}
                    strokeWidth="2.6"
                  />
                  <circle
                    cx="19"
                    cy="17.5"
                    r="11.5"
                    fill="none"
                    stroke={isLight ? 'rgba(15,23,42,0.16)' : 'rgba(255,255,255,0.22)'}
                    strokeWidth="1"
                  />
                  <text
                    x="19"
                    y="21.5"
                    textAnchor="middle"
                    fill={isLight ? '#0F172A' : '#FFFFFF'}
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {markerNum}
                  </text>
                </g>
              ) : (
                <>
                  <circle cx={pv.cx} cy={pv.cy} r="28" fill={style.color} fillOpacity="0.18" />
                  <circle cx={pv.cx} cy={pv.cy} r="20" fill={style.color} fillOpacity="0.32" />
                  <circle
                    cx={pv.cx}
                    cy={pv.cy}
                    r="13"
                    fill={style.color}
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                  />
                  <text
                    x={pv.cx}
                    y={pv.cy + 3.8}
                    textAnchor="middle"
                    fill="#04121b"
                    fontSize="9.8"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {markerNum}
                  </text>
                </>
              )}

              <text
                x={pv.cx}
                y={isSel ? pv.cy + 15 : pv.cy + 37}
                textAnchor="middle"
                fill={labelFill}
                fontSize="10"
                fontWeight="600"
              >
                {pv.id} · {pv.short}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
});

const MAP_CONTAINER_STYLE = { width: '100%', height: '100%', minHeight: '340px' } as const;
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export const BengaluruMapCard = memo(function BengaluruMapCard({
  zones,
  selectedZone,
  mapLayer,
  tempUnit,
  forceOfflineSvg,
  quotaExceeded,
  provenance,
  hasSharedApiProvider = false,
  isFullscreen = false,
  compact = false,
  deferUntilVisible = false,
  mapTheme: controlledTheme,
  cvdSafe: controlledCvd,
  onChangeMapTheme,
  onToggleCvdSafe,
  onSelectZone,
  onChangeLayer,
  onToggleOfflineSvg,
  onToggleFullscreen,
}: BengaluruMapCardProps) {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [localTheme, setLocalTheme] = useState<MapThemeMode>('DARK');
  const [localCvd, setLocalCvd] = useState(false);
  const mapTheme = controlledTheme ?? localTheme;
  const cvdSafe = controlledCvd ?? localCvd;

  const [scope, setScope] = useState<MapFocusScope>('city');
  const [mapBaseStyle, setMapBaseStyle] = useState<MapBaseStyle>('hybrid');
  const [svgZoom, setSvgZoom] = useState(1);
  const [infoZoneId, setInfoZoneId] = useState<ZoneData['id'] | null>(null);
  const [showFairness, setShowFairness] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [showRouter, setShowRouter] = useState(Boolean(isFullscreen));
  const [hasEnteredViewport, setHasEnteredViewport] = useState(!deferUntilVisible);

  /* Route Planner & Green-Corridor Simulation State */
  const hotspots = useMemo(() => detectHotspotZones(zones), [zones]);

  const [routeOriginId, setRouteOriginId] = useState<string>(selectedZone.id);
  const [routeDestId, setRouteDestId] = useState<string>(
    selectedZone.id === 'BLR-003' ? 'BLR-004' : 'BLR-003',
  );
  const [travelMode, setTravelMode] = useState<RouteTravelMode>('DRIVING');
  const [strategy, setStrategy] = useState<RouteStrategy>('compare');
  const [avoidHotspots, setAvoidHotspots] = useState<boolean>(true);
  const [customOrigin, setCustomOrigin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [routeRequest, setRouteRequest] = useState<{
    seq: number;
    key: string;
    origin: LatLngPoint;
    dest: LatLngPoint;
    originLabel: string;
    destLabel: string;
    travelMode: RouteTravelMode;
    avoidHotspots: boolean;
  } | null>(null);
  const [routeBundle, setRouteBundle] = useState<ComputedRouteBundle | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeComputing, setRouteComputing] = useState(false);

  /* Live Vehicle Navigation Simulation State */
  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(2);
  const [activeRouteId, setActiveRouteId] = useState<'green' | 'direct'>('green');

  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [cameraCommand, setCameraCommand] = useState<{
    seq: number;
    type: 'zoomIn' | 'zoomOut' | 'reset' | 'scope';
  }>({ seq: 0, type: 'reset' });

  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  /* Defer Google Maps JS hydration until card scrolls near viewport (massive initial load speedup!) */
  useEffect(() => {
    if (!deferUntilVisible || hasEnteredViewport) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setHasEnteredViewport(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasEnteredViewport(true);
          io.disconnect();
        }
      },
      { rootMargin: '280px 0px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [deferUntilVisible, hasEnteredViewport]);

  const useGoogleMaps =
    isOnline &&
    Boolean(mapsApiKey) &&
    !forceOfflineSvg &&
    !quotaExceeded &&
    hasEnteredViewport;

  const activeLayerColor = useMemo(
    () => getAccessibleLayerStyle(selectedZone, mapLayer, cvdSafe),
    [selectedZone, mapLayer, cvdSafe],
  );

  const legend = useMemo(
    () => getLegendConfig(mapLayer, tempUnit, cvdSafe),
    [mapLayer, tempUnit, cvdSafe],
  );

  const timestampLabel = useMemo(() => {
    const raw = provenance?.freshnessLabel || selectedZone.lastUpdated;
    try {
      return (
        new Date(raw).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }) + ' IST'
      );
    } catch {
      return raw;
    }
  }, [provenance?.freshnessLabel, selectedZone.lastUpdated]);

  const markerItems = useMemo(
    () =>
      zones.map((z) => ({
        zone: z,
        color: getAccessibleLayerStyle(z, mapLayer, cvdSafe).color,
        markerNumber: formatMarkerNumber(z, mapLayer, tempUnit),
        formattedValue: formatLayerValue(z, mapLayer, tempUnit),
      })),
    [zones, mapLayer, tempUnit, cvdSafe],
  );

  const handleToggleTheme = useCallback(() => {
    const next: MapThemeMode = mapTheme === 'DARK' ? 'LIGHT' : 'DARK';
    if (onChangeMapTheme) onChangeMapTheme(next);
    else setLocalTheme(next);
  }, [mapTheme, onChangeMapTheme]);

  const handleToggleCvd = useCallback(() => {
    if (onToggleCvdSafe) onToggleCvdSafe();
    else setLocalCvd((v) => !v);
  }, [onToggleCvdSafe]);

  const handleSelectMarker = useCallback(
    (zoneId: ZoneData['id']) => {
      onSelectZone(zoneId);
      setInfoZoneId(zoneId);
    },
    [onSelectZone],
  );

  const handleCloseInfo = useCallback(() => setInfoZoneId(null), []);

  const handleZoomIn = useCallback(() => {
    if (useGoogleMaps) {
      setCameraCommand((c) => ({ seq: c.seq + 1, type: 'zoomIn' }));
    } else {
      setSvgZoom((z) => Math.min(2, Number((z + 0.2).toFixed(2))));
    }
  }, [useGoogleMaps]);

  const handleZoomOut = useCallback(() => {
    if (useGoogleMaps) {
      setCameraCommand((c) => ({ seq: c.seq + 1, type: 'zoomOut' }));
    } else {
      setSvgZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(2))));
    }
  }, [useGoogleMaps]);

  const handleResetView = useCallback(() => {
    setScope('city');
    setSvgZoom(1);
    setCameraCommand((c) => ({ seq: c.seq + 1, type: 'reset' }));
  }, []);

  const handleSetScope = useCallback((next: MapFocusScope) => {
    setScope(next);
    setSvgZoom(1);
    setCameraCommand((c) => ({ seq: c.seq + 1, type: 'scope' }));
  }, []);

  const handleFocusCity = useCallback(() => {
    setScope('city');
    setSvgZoom(1);
    setCameraCommand((c) => ({ seq: c.seq + 1, type: 'scope' }));
  }, []);

  const handleUseMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setRouteError('Geolocation is not supported in this browser.');
      return;
    }
    setRouteError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomOrigin({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'My Location (Device GPS)',
        });
        setRouteOriginId('MY_LOCATION');
      },
      () => {
        setRouteError('Location permission denied — select a Bengaluru zone instead.');
      },
      { enableHighAccuracy: false, timeout: 7000 },
    );
  }, []);

  /* Smooth real-time navigation animation loop */
  useEffect(() => {
    if (!simPlaying || !routeBundle) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setSimProgress((prev) => {
        const next = prev + dtSec * 0.045 * simSpeed;
        if (next >= 1) {
          setSimPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simPlaying, simSpeed, routeBundle]);

  const activeVariant = useMemo(() => {
    if (!routeBundle) return null;
    if (strategy === 'direct') return routeBundle.direct;
    if (strategy === 'green') return routeBundle.green;
    return activeRouteId === 'direct' ? routeBundle.direct : routeBundle.green;
  }, [routeBundle, strategy, activeRouteId]);

  const vehiclePos = useMemo(() => {
    if (!activeVariant || activeVariant.path.length < 2) return null;
    return interpolateAlongPath(activeVariant.path, simProgress);
  }, [activeVariant, simProgress]);

  const simTelemetry = useMemo<SimTelemetry>(() => {
    if (!vehiclePos || !activeVariant) {
      return {
        isPlaying: simPlaying,
        progress: simProgress,
        speed: simSpeed,
        activeRouteId: strategy === 'direct' ? 'direct' : activeRouteId,
        currentAqi: null,
        currentPm25: null,
        nearestZoneLabel: selectedZone.short,
        currentStepIdx: 0,
      };
    }
    const sample = sampleIdwAtPoint(vehiclePos.point, zones);
    const stepCount = activeVariant.steps.length;
    const currentStepIdx =
      stepCount > 0 ? Math.min(stepCount - 1, Math.floor(simProgress * stepCount)) : 0;
    return {
      isPlaying: simPlaying,
      progress: simProgress,
      speed: simSpeed,
      activeRouteId: activeVariant.id,
      currentAqi: sample.aqi,
      currentPm25: sample.pm25,
      nearestZoneLabel: sample.nearestZone?.short || selectedZone.short,
      currentStepIdx,
    };
  }, [vehiclePos, activeVariant, simPlaying, simProgress, simSpeed, strategy, activeRouteId, zones, selectedZone.short]);

  const handleSwapEndpoints = useCallback(() => {
    if (routeOriginId === 'MY_LOCATION') return;
    const prevOrigin = routeOriginId;
    setRouteOriginId(routeDestId);
    setRouteDestId(prevOrigin);
  }, [routeOriginId, routeDestId]);

  const handleComputeRoute = useCallback(() => {
    const destZone = zones.find((z) => z.id === routeDestId) || zones[0];
    const originZone = zones.find((z) => z.id === routeOriginId);

    const origin: LatLngPoint =
      routeOriginId === 'MY_LOCATION' && customOrigin
        ? { lat: customOrigin.lat, lng: customOrigin.lng }
        : originZone
          ? { lat: originZone.centroid.lat, lng: originZone.centroid.lon }
          : { lat: selectedZone.centroid.lat, lng: selectedZone.centroid.lon };

    const originLabel =
      routeOriginId === 'MY_LOCATION' && customOrigin
        ? 'My Location'
        : originZone?.short || selectedZone.short;

    const dest: LatLngPoint = { lat: destZone.centroid.lat, lng: destZone.centroid.lon };
    const destLabel = destZone.short;

    if (Math.abs(origin.lat - dest.lat) < 0.0005 && Math.abs(origin.lng - dest.lng) < 0.0005) {
      setRouteError('Choose two different locations to calculate a corridor route.');
      return;
    }

    const reqKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}|${dest.lat.toFixed(4)},${dest.lng.toFixed(4)}|${travelMode}|avoid:${avoidHotspots ? 1 : 0}|hs:${hotspots.map((h) => `${h.zoneId}:${h.aqi}`).join(',')}`;

    setRouteError(null);
    setSimPlaying(false);
    setSimProgress(0);
    setActiveRouteId(strategy === 'direct' ? 'direct' : 'green');

    if (!useGoogleMaps) {
      setRouteBundle(
        buildOfflineBundle(
          origin,
          dest,
          originLabel,
          destLabel,
          travelMode,
          zones,
          hotspots,
          avoidHotspots,
          reqKey,
        ),
      );
      setRouteRequest(null);
      return;
    }

    setRouteComputing(true);
    setRouteRequest((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      key: reqKey,
      origin,
      dest,
      originLabel,
      destLabel,
      travelMode,
      avoidHotspots,
    }));
  }, [
    zones,
    hotspots,
    routeOriginId,
    routeDestId,
    customOrigin,
    selectedZone,
    travelMode,
    avoidHotspots,
    strategy,
    useGoogleMaps,
  ]);

  const handleClearRoute = useCallback(() => {
    setRouteRequest(null);
    setRouteBundle(null);
    setRouteError(null);
    setRouteComputing(false);
    setSimPlaying(false);
    setSimProgress(0);
  }, []);

  const handleRouteDone = useCallback(() => setRouteComputing(false), []);

  const handleToggleSimPlay = useCallback(() => {
    setSimPlaying((prev) => {
      if (!prev && simProgress >= 1) {
        setSimProgress(0);
      }
      return !prev;
    });
  }, [simProgress]);

  const handleResetSim = useCallback(() => {
    setSimPlaying(false);
    setSimProgress(0);
  }, []);

  const handleScrubSim = useCallback((p: number) => {
    setSimProgress(Math.min(1, Math.max(0, p)));
  }, []);

  const handleSelectActiveRoute = useCallback((id: 'green' | 'direct') => {
    setActiveRouteId(id);
    if (strategy !== 'compare') setStrategy(id);
  }, [strategy]);

  const googleMapElement = (
    <GoogleMapView
      key={mapTheme}
      mapId="DEMO_MAP_ID"
      defaultCenter={BENGALURU_CENTER}
      defaultZoom={12}
      mapTypeId={mapBaseStyle}
      colorScheme={mapTheme}
      gestureHandling="greedy"
      disableDefaultUI
      internalUsageAttributionIds={ATTRIBUTION_IDS}
      style={MAP_CONTAINER_STYLE}
    >
      <GoogleMapLayerController
        zones={zones}
        selectedZone={selectedZone}
        mapLayer={mapLayer}
        mapTheme={mapTheme}
        mapBaseStyle={mapBaseStyle}
        cvdSafe={cvdSafe}
        scope={scope}
        cameraCommand={cameraCommand}
        onSelectZone={onSelectZone}
      />
      {(routeRequest || routeBundle || showRouter) && (
        <GoogleRoutesController
          requestSeq={routeRequest?.seq ?? 0}
          requestKey={routeRequest?.key ?? ''}
          originLat={routeRequest?.origin.lat ?? BENGALURU_CENTER.lat}
          originLng={routeRequest?.origin.lng ?? BENGALURU_CENTER.lng}
          destLat={routeRequest?.dest.lat ?? BENGALURU_CENTER.lat}
          destLng={routeRequest?.dest.lng ?? BENGALURU_CENTER.lng}
          originLabel={routeRequest?.originLabel ?? ''}
          destLabel={routeRequest?.destLabel ?? ''}
          travelMode={routeRequest?.travelMode ?? travelMode}
          avoidHotspots={avoidHotspots}
          strategy={strategy}
          activeRouteId={simTelemetry.activeRouteId}
          mapTheme={mapTheme}
          cvdSafe={cvdSafe}
          zones={zones}
          hotspots={hotspots}
          renderedBundle={routeBundle}
          onResult={setRouteBundle}
          onError={setRouteError}
          onDone={handleRouteDone}
        />
      )}
      {routeBundle?.green.bypassWaypoint && (strategy === 'compare' || strategy === 'green') && (
        <AdvancedMarker
          position={{
            lat: routeBundle.green.bypassWaypoint.lat,
            lng: routeBundle.green.bypassWaypoint.lng,
          }}
          title={routeBundle.green.bypassWaypoint.label}
          zIndex={34}
        >
          <div className="flex flex-col items-center pointer-events-none select-none">
            <span className="rounded-md border border-[#7CE0B0]/70 bg-[#04121b]/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#7CE0B0] shadow-md whitespace-nowrap">
              {routeBundle.green.bypassWaypoint.label}
            </span>
            <span className="mt-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#22C55E] shadow" />
          </div>
        </AdvancedMarker>
      )}
      {vehiclePos && (
        <AdvancedMarker
          position={vehiclePos.point}
          title={`Simulated Vehicle · ${simTelemetry.nearestZoneLabel}`}
          zIndex={45}
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#04121b] bg-[#7CE0B0] shadow-[0_0_16px_rgba(124,224,176,0.75)]"
            style={{ transform: `rotate(${vehiclePos.bearingDeg}deg)` }}
          >
            <Navigation className="h-4 w-4 fill-[#04121b] text-[#04121b]" />
          </div>
        </AdvancedMarker>
      )}
      {markerItems.map((item) => (
        <ZoneCentroidMarker
          key={item.zone.id}
          zone={item.zone}
          layerColor={item.color}
          mapLayer={mapLayer}
          mapTheme={mapTheme}
          markerNumber={item.markerNumber}
          formattedValue={item.formattedValue}
          isSelected={item.zone.id === selectedZone.id}
          infoOpen={infoZoneId === item.zone.id}
          onSelectMarker={handleSelectMarker}
          onCloseInfo={handleCloseInfo}
        />
      ))}
    </GoogleMapView>
  );

  return (
    <section
      ref={containerRef}
      aria-label="Interactive Bengaluru Environmental Digital Map"
      className={`wa-glass relative flex flex-col overflow-visible rounded-[24px] p-3.5 ${
        isFullscreen ? 'min-h-[620px]' : compact ? 'min-h-[460px]' : 'min-h-[580px] h-full'
      }`}
    >
      {/* Clean, Minimal Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/15">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="h-4 w-4 text-[#7CE0B0] shrink-0" />
            <h2 className="font-display text-sm font-semibold text-white truncate">
              Bengaluru Live Earth &amp; Map
            </h2>
            <span className="hidden sm:inline-block rounded-md border border-white/20 bg-white/12 px-1.5 py-0.5 text-[10px] font-medium text-[#7CE0B0] whitespace-nowrap">
              {useGoogleMaps
                ? `Google Maps · ${mapBaseStyle === 'hybrid' ? 'Earth' : mapBaseStyle === 'terrain' ? 'Terrain' : 'Streets'}`
                : 'Blue-Green Earth Preview'}
            </span>
          </div>
          <p className="text-[11px] text-white/65 mt-0.5 truncate">
            Real satellite terrain, buildings &amp; places · Tap Globe, India, or City to explore
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 relative">
          {/* Quick View Focus: Globe / India / City */}
          <div
            role="group"
            aria-label="Map view focus"
            className="flex items-center gap-0.5 rounded-lg border border-white/20 bg-[#051822]/55 p-0.5"
          >
            {FOCUS_SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSetScope(opt.id)}
                className={`rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors whitespace-nowrap ${
                  scope === opt.id
                    ? 'bg-white text-[#04121b] font-semibold shadow-sm'
                    : 'text-white/80 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowRouter((v) => !v)}
            aria-expanded={showRouter}
            className={`flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-medium transition-colors ${
              showRouter
                ? 'border-[#7CE0B0] bg-[#7CE0B0] text-[#04121b] font-semibold'
                : 'wa-glass-dark text-[#7CE0B0] hover:border-[#7CE0B0]'
            }`}
          >
            <Leaf className="h-3 w-3" />
            <span>Green Route</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            aria-expanded={showOptions}
            title="Map options (theme, accessibility, fairness, offline mode)"
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
              showOptions
                ? 'border-white bg-white text-[#04121b]'
                : 'wa-glass-dark text-white/85 hover:border-[#7CE0B0]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          {/* Compact Options Popover */}
          {showOptions && (
            <div className="wa-glass-dark absolute right-0 top-9 z-30 w-56 rounded-xl border border-white/25 p-2 shadow-xl flex flex-col gap-1 text-[11px] text-white">
              <button
                type="button"
                onClick={handleToggleTheme}
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-white/10 transition-colors"
              >
                <span className="flex items-center gap-2">
                  {mapTheme === 'DARK' ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-[#8BC9E8]" />}
                  Street theme
                </span>
                <span className="font-mono-num text-[10px] text-[#7CE0B0]">{mapTheme}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleCvd}
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-white/10 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Eye className="h-3.5 w-3.5 text-[#56B4E9]" />
                  CVD-Safe palette
                </span>
                <span className="font-mono-num text-[10px] text-[#7CE0B0]">{cvdSafe ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setHasEnteredViewport(true);
                  onToggleOfflineSvg();
                }}
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-white/10 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-[#7CE0B0]" />
                  Offline globe
                </span>
                <span className="font-mono-num text-[10px] text-[#7CE0B0]">{forceOfflineSvg ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFairness((v) => !v);
                  setShowOptions(false);
                }}
                className="flex items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-white/10 transition-colors border-t border-white/10 mt-0.5 pt-2"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#7CE0B0]" />
                  Ethics &amp; fairness
                </span>
                <span className="text-[10px] text-white/60">Info</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 7-Layer Selector Row */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Environmental map layer"
          className="flex flex-wrap items-center gap-0.5 rounded-xl border border-white/20 bg-[#051822]/45 p-1"
        >
          {LAYER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeLayer(opt.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                mapLayer === opt.id
                  ? 'bg-white text-[#04121b] font-semibold shadow-sm'
                  : 'text-white/78 hover:text-white hover:bg-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {!hasEnteredViewport && (
          <button
            type="button"
            onClick={() => setHasEnteredViewport(true)}
            className="text-[11px] font-medium text-[#7CE0B0] hover:underline"
          >
            Load Google Maps now
          </button>
        )}
      </div>

      {/* Collapsible Clean Green-Corridor Route & Navigation Simulator */}
      {showRouter && (
        <div className="mt-2">
          <RouteNavigationPanel
            zones={zones}
            hotspots={hotspots}
            originId={routeOriginId}
            destId={routeDestId}
            travelMode={travelMode}
            strategy={strategy}
            avoidHotspots={avoidHotspots}
            customOriginLabel={customOrigin?.label || null}
            isComputing={routeComputing}
            errorMsg={routeError}
            routeBundle={routeBundle}
            sim={simTelemetry}
            onChangeOrigin={setRouteOriginId}
            onChangeDest={setRouteDestId}
            onSwapEndpoints={handleSwapEndpoints}
            onChangeMode={setTravelMode}
            onChangeStrategy={setStrategy}
            onToggleAvoidHotspots={() => setAvoidHotspots((v) => !v)}
            onUseMyLocation={handleUseMyLocation}
            onComputeRoute={handleComputeRoute}
            onClearRoute={handleClearRoute}
            onToggleSimPlay={handleToggleSimPlay}
            onResetSim={handleResetSim}
            onChangeSimSpeed={setSimSpeed}
            onScrubSim={handleScrubSim}
            onSelectActiveRoute={handleSelectActiveRoute}
            onClose={() => setShowRouter(false)}
          />
        </div>
      )}

      {/* Map Fairness & Ethics Disclosure Panel */}
      {showFairness && (
        <div className="wa-glass-dark mt-2 rounded-2xl p-3 text-[11px] text-white/85 border border-white/25 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#7CE0B0]" />
              Map Fairness, Accessibility &amp; Attribution
            </span>
            <button
              type="button"
              onClick={() => setShowFairness(false)}
              aria-label="Close fairness panel"
              className="text-white/65 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 list-disc list-inside text-white/80">
            <li><strong>Uniform scale:</strong> Identical Indian CPCB thresholds (0–500) applied to all 5 zones — no exaggerated color stretching.</li>
            <li><strong>Spatial honesty:</strong> Logical corridor polygons &amp; centroids are not official municipal borders or street-level sensors.</li>
            <li><strong>Uncertainty shown:</strong> Stale or incomplete zones render dashed outlines in vector mode and show completeness %.</li>
            <li><strong>Privacy &amp; consent:</strong> Device GPS is requested only when you click the crosshair button and is never stored.</li>
            <li><strong>Accessible colors:</strong> Enable <em>CVD-Safe</em> for a perceptually uniform colorblind-friendly palette.</li>
            <li><strong>Attribution preserved:</strong> Google Maps logo and legal terms remain unobstructed at the bottom map edge.</li>
          </ul>
        </div>
      )}

      {/* Main Map Canvas */}
      <div
        className={`relative mt-2.5 flex-1 min-h-[340px] overflow-hidden rounded-2xl border border-white/20 ${
          mapTheme === 'LIGHT' ? 'bg-[#EEF4F7]' : 'bg-[#051822]'
        }`}
      >
        {useGoogleMaps && mapsApiKey ? (
          hasSharedApiProvider ? (
            googleMapElement
          ) : (
            <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="en" region="IN">
              {googleMapElement}
            </APIProvider>
          )
        ) : (
          <OfflineVectorMap
            zones={zones}
            hotspots={hotspots}
            selectedZoneId={selectedZone.id}
            mapLayer={mapLayer}
            mapTheme={mapTheme}
            cvdSafe={cvdSafe}
            scope={scope}
            zoom={svgZoom}
            tempUnit={tempUnit}
            routeBundle={routeBundle}
            strategy={strategy}
            avoidHotspots={avoidHotspots}
            activeRouteId={simTelemetry.activeRouteId}
            vehiclePos={vehiclePos}
            onSelectZone={onSelectZone}
            onFocusCity={handleFocusCity}
          />
        )}

        {/* Top-Left: Simple Basemap Style Switcher (Earth / Terrain / Streets) or Active Route Legend */}
        <div className="absolute left-3 top-3 z-10 flex flex-col gap-1.5 items-start">
          {useGoogleMaps && (
            <div
              role="group"
              aria-label="Map imagery style"
              className="wa-glass-dark flex items-center gap-0.5 rounded-xl p-1 border border-white/20"
            >
              {BASE_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMapBaseStyle(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
                    mapBaseStyle === opt.id
                      ? 'bg-[#7CE0B0] text-[#04121b] font-semibold'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {routeBundle && (
            <div className="wa-glass-dark flex flex-wrap items-center gap-2 rounded-xl px-2.5 py-1.5 text-[10px] font-medium text-white border border-white/20">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-4 rounded-full" style={{ backgroundColor: cvdSafe ? '#0072B2' : '#22C55E' }} />
                Green ({routeBundle.green.exposure.avgAqi ?? '—'} AQI)
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-0.5 w-4 border-t-2 border-dashed" style={{ borderColor: cvdSafe ? '#E69F00' : '#F59E0B' }} />
                Direct ({routeBundle.direct.exposure.avgAqi ?? '—'} AQI)
              </span>
              {avoidHotspots && hotspots.length > 0 && (
                <span className="inline-flex items-center gap-1 text-rose-300">
                  <span className="h-2 w-2 rounded-full border border-dashed border-rose-400" />
                  Hotspot Avoided
                </span>
              )}
            </div>
          )}
        </div>

        {/* Map Controls (Top Right) */}
        <div className="absolute right-3 top-3 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            title="Zoom in"
            onClick={handleZoomIn}
            className="wa-glass-dark flex h-8 w-8 items-center justify-center rounded-lg text-white hover:border-[#7CE0B0]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Zoom out"
            onClick={handleZoomOut}
            className="wa-glass-dark flex h-8 w-8 items-center justify-center rounded-lg text-white hover:border-[#7CE0B0]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Center on Bengaluru"
            onClick={handleResetView}
            className="wa-glass-dark flex h-8 w-8 items-center justify-center rounded-lg text-white hover:border-[#7CE0B0]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {onToggleFullscreen && (
            <button
              type="button"
              title={isFullscreen ? 'Exit fullscreen map' : 'Open fullscreen map'}
              onClick={onToggleFullscreen}
              className="wa-glass-dark flex h-8 w-8 items-center justify-center rounded-lg text-white hover:border-[#7CE0B0]"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>

        {/* Bottom-Left Timestamp & Engine Toggle — offset above Google Maps legal footer (bottom-8) */}
        <div className="wa-glass-dark absolute bottom-8 left-3 z-10 flex flex-wrap items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] font-medium">
          <span className="font-mono-num text-white">{timestampLabel}</span>
          <span className="h-3 w-px bg-white/25" />
          <span
            className={
              provenance?.isStale
                ? 'text-amber-300'
                : provenance?.classification === 'actual'
                  ? 'text-[#22C55E]'
                  : 'text-[#7CE0B0]'
            }
          >
            {provenance?.isStale
              ? 'STALE LIVE'
              : provenance?.classification === 'actual'
                ? 'LIVE'
                : 'DEMO'}
          </span>
          <span className="h-3 w-px bg-white/25" />
          <button
            type="button"
            onClick={() => {
              setHasEnteredViewport(true);
              onToggleOfflineSvg();
            }}
            className="text-white/82 hover:text-[#7CE0B0] transition-colors whitespace-nowrap"
          >
            {forceOfflineSvg ? 'Google Maps' : 'Offline Vector'}
          </button>
        </div>

        {/* Bottom-Right Horizontal Gradient Legend — offset above Google Maps legal footer (bottom-8) */}
        <div className="wa-glass-dark absolute bottom-8 right-3 z-10 w-[205px] sm:w-[245px] rounded-xl px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-medium text-white/85 mb-1">
            <span>{legend.note}</span>
            {mapLayer === 'wind' && <span className="text-[#7CE0B0]">→ Dir</span>}
          </div>
          <div
            className="h-2 w-full rounded-full"
            style={{ background: legend.gradient }}
            aria-hidden="true"
          />
          <div className="mt-1 flex items-center justify-between font-mono-num text-[9.5px] text-white/85">
            <span>{legend.minLabel}</span>
            <span>{legend.midLabel}</span>
            <span>{legend.maxLabel}</span>
          </div>
        </div>
      </div>

      {/* Selected Zone Quick Telemetry Strip */}
      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-xl border border-white/15 bg-[#051822]/42 p-2.5 sm:grid-cols-4 xl:grid-cols-7">
        <div className="col-span-2 sm:col-span-4 xl:col-span-2 min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-white/65">Selected Zone</div>
          <div className="font-semibold text-[13px] text-white truncate">
            {selectedZone.id} · {selectedZone.name}
          </div>
          <div className="text-[10.5px] text-white/65 truncate">{selectedZone.corridor}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/65">CPCB AQI</div>
          <div className="font-mono-num text-[13px] font-semibold text-white">
            {selectedZone.aqi ?? 'N/A'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/65">PM2.5 / PM10</div>
          <div className="font-mono-num text-[13px] font-semibold text-white">
            {selectedZone.pm25 ?? 'N/A'} / {selectedZone.pm10 ?? 'N/A'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/65">Temp · RH</div>
          <div className="font-mono-num text-[13px] font-semibold text-white">
            {formatTemp(selectedZone.tempC, tempUnit)} · {selectedZone.humidity ?? 'N/A'}%
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/65">Wind</div>
          <div className="font-mono-num text-[13px] font-semibold text-white">
            {selectedZone.windKmh ?? 'N/A'} km/h {selectedZone.windDirLabel}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-white/65">App Risk</div>
          <div
            className="font-mono-num text-[13px] font-semibold"
            style={{ color: activeLayerColor.color }}
          >
            {selectedZone.risk.score == null
              ? 'Insufficient'
              : `${selectedZone.risk.score}/100`}
          </div>
        </div>
      </div>
    </section>
  );
});
