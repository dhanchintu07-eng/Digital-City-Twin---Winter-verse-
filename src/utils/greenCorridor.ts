import type { ZoneData } from '../types/environment';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type RouteStrategy = 'compare' | 'green' | 'direct';

export interface HotspotZoneInfo {
  zoneId: ZoneData['id'];
  short: string;
  name: string;
  corridor: string;
  lat: number;
  lng: number;
  aqi: number;
  pm25: number | null;
  radiusMeters: number;
  severity: 'severe' | 'high' | 'elevated';
}

export interface BypassWaypoint {
  lat: number;
  lng: number;
  label: string;
  viaZoneId: ZoneData['id'];
  avoidedZoneIds: ZoneData['id'][];
}

export interface PathExposureMetrics {
  avgAqi: number | null;
  peakAqi: number | null;
  avgPm25: number | null;
  cityAvgAqi: number | null;
  exposureScore: number | null;
  traversedZones: string[];
  hotspotHits: string[];
  segmentAqis: number[];
}

export function normalizeLatLng(pt: unknown): LatLngPoint | null {
  if (!pt || typeof pt !== 'object') return null;
  const obj = pt as { lat?: number | (() => number); lng?: number | (() => number) };
  const lat = typeof obj.lat === 'function' ? obj.lat() : obj.lat;
  const lng = typeof obj.lng === 'function' ? obj.lng() : obj.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return { lat, lng };
}

export function haversineKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function computeBearingDeg(from: LatLngPoint, to: LatLngPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLon = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Identify live Bengaluru pollution hotspots dynamically from zone observations.
 * Flags zones with AQI >= 150, or if all zones are below 150, flags the highest-AQI zone
 * as an "elevated" corridor relative to the city median so green-corridor routing remains meaningful.
 */
export function detectHotspotZones(zones: ZoneData[]): HotspotZoneInfo[] {
  const withAqi = zones.filter((z) => z.aqi != null) as Array<ZoneData & { aqi: number }>;
  if (withAqi.length === 0) return [];

  const sorted = [...withAqi].sort((a, b) => b.aqi - a.aqi);
  const cityAvg = sorted.reduce((acc, z) => acc + z.aqi, 0) / sorted.length;

  const flagged = sorted.filter((z, idx) => z.aqi >= 150 || (idx === 0 && z.aqi > cityAvg + 10));
  const selected = flagged.length > 0 ? flagged.slice(0, 2) : [sorted[0]];

  return selected.map((z) => {
    const severity: HotspotZoneInfo['severity'] =
      z.aqi >= 200 ? 'severe' : z.aqi >= 150 ? 'high' : 'elevated';
    const radiusMeters = z.aqi >= 200 ? 3200 : z.aqi >= 150 ? 2700 : 2200;
    return {
      zoneId: z.id,
      short: z.short,
      name: z.name,
      corridor: z.corridor,
      lat: z.centroid.lat,
      lng: z.centroid.lon,
      aqi: z.aqi,
      pm25: z.pm25,
      radiusMeters,
      severity,
    };
  });
}

/**
 * Inverse-distance weighted (IDW) interpolation of AQI and PM2.5 at any Bengaluru coordinate.
 */
export function sampleIdwAtPoint(
  pt: LatLngPoint,
  zones: ZoneData[],
): { aqi: number | null; pm25: number | null; nearestZone: ZoneData | null; nearestDistKm: number } {
  let nearestZone: ZoneData | null = null;
  let nearestDistKm = Infinity;
  let aqiWeightSum = 0;
  let aqiValSum = 0;
  let pmWeightSum = 0;
  let pmValSum = 0;

  for (const z of zones) {
    const d = haversineKm(pt, { lat: z.centroid.lat, lng: z.centroid.lon });
    if (d < nearestDistKm) {
      nearestDistKm = d;
      nearestZone = z;
    }
    const w = 1 / Math.pow(Math.max(d, 0.35), 2);
    if (z.aqi != null) {
      aqiWeightSum += w;
      aqiValSum += z.aqi * w;
    }
    if (z.pm25 != null) {
      pmWeightSum += w;
      pmValSum += z.pm25 * w;
    }
  }

  return {
    aqi: aqiWeightSum > 0 ? Math.round(aqiValSum / aqiWeightSum) : null,
    pm25: pmWeightSum > 0 ? Number((pmValSum / pmWeightSum).toFixed(1)) : null,
    nearestZone,
    nearestDistKm,
  };
}

/**
 * Sample evenly spaced points along a polyline path.
 */
export function resamplePath(path: LatLngPoint[], count = 24): LatLngPoint[] {
  if (path.length === 0) return [];
  if (path.length === 1) return [path[0]];
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineKm(path[i - 1], path[i]);
    cum.push(total);
  }
  if (total === 0) return [path[0], path[path.length - 1]];

  const out: LatLngPoint[] = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = (i / (count - 1)) * total;
    while (seg < path.length - 2 && cum[seg + 1] < target) seg += 1;
    const segLen = Math.max(1e-9, cum[seg + 1] - cum[seg]);
    const t = Math.min(1, Math.max(0, (target - cum[seg]) / segLen));
    out.push({
      lat: path[seg].lat + (path[seg + 1].lat - path[seg].lat) * t,
      lng: path[seg].lng + (path[seg + 1].lng - path[seg].lng) * t,
    });
  }
  return out;
}

/**
 * Interpolate a single vehicle position and heading bearing at progress [0..1] along a polyline.
 */
export function interpolateAlongPath(
  path: LatLngPoint[],
  progress: number,
): { point: LatLngPoint; bearingDeg: number } {
  if (path.length === 0) {
    return { point: { lat: 12.9716, lng: 77.5946 }, bearingDeg: 0 };
  }
  if (path.length === 1) {
    return { point: path[0], bearingDeg: 0 };
  }

  const clamped = Math.min(1, Math.max(0, progress));
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineKm(path[i - 1], path[i]);
    cum.push(total);
  }
  const target = clamped * total;
  let seg = 0;
  while (seg < path.length - 2 && cum[seg + 1] < target) seg += 1;
  const segLen = Math.max(1e-9, cum[seg + 1] - cum[seg]);
  const t = Math.min(1, Math.max(0, (target - cum[seg]) / segLen));
  const a = path[seg];
  const b = path[seg + 1];
  return {
    point: {
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
    },
    bearingDeg: computeBearingDeg(a, b),
  };
}

/**
 * Compute real-time air-quality exposure metrics along any polyline path.
 */
export function scorePathExposure(
  path: LatLngPoint[],
  zones: ZoneData[],
  hotspots: HotspotZoneInfo[],
): PathExposureMetrics {
  const validZones = zones.filter((z) => z.aqi != null);
  const cityAvgAqi = validZones.length
    ? Math.round(validZones.reduce((s, z) => s + (z.aqi || 0), 0) / validZones.length)
    : null;

  const samples = resamplePath(path, 18);
  if (samples.length === 0) {
    return {
      avgAqi: null,
      peakAqi: null,
      avgPm25: null,
      cityAvgAqi,
      exposureScore: null,
      traversedZones: [],
      hotspotHits: [],
      segmentAqis: [],
    };
  }

  const aqiValues: number[] = [];
  const pmValues: number[] = [];
  const zoneHitMap = new Map<string, string>();
  const hotspotHitSet = new Set<string>();

  for (const pt of samples) {
    const s = sampleIdwAtPoint(pt, zones);
    if (s.aqi != null) aqiValues.push(s.aqi);
    if (s.pm25 != null) pmValues.push(s.pm25);
    if (s.nearestZone) zoneHitMap.set(s.nearestZone.id, s.nearestZone.short);

    for (const hs of hotspots) {
      const distKm = haversineKm(pt, { lat: hs.lat, lng: hs.lng });
      if (distKm <= hs.radiusMeters / 1000) {
        hotspotHitSet.add(hs.short);
      }
    }
  }

  const avgAqi = aqiValues.length
    ? Math.round(aqiValues.reduce((s, v) => s + v, 0) / aqiValues.length)
    : null;
  const peakAqi = aqiValues.length ? Math.max(...aqiValues) : null;
  const avgPm25 = pmValues.length
    ? Number((pmValues.reduce((s, v) => s + v, 0) / pmValues.length).toFixed(1))
    : null;
  const exposureScore =
    avgAqi != null ? Math.min(100, Math.round((avgAqi / 300) * 70 + ((peakAqi ?? avgAqi) / 350) * 30)) : null;

  return {
    avgAqi,
    peakAqi,
    avgPm25,
    cityAvgAqi,
    exposureScore,
    traversedZones: Array.from(zoneHitMap.values()),
    hotspotHits: Array.from(hotspotHitSet),
    segmentAqis: aqiValues,
  };
}

/**
 * Pick a clean-air intermediate waypoint that actively steers the route away from
 * Bengaluru pollution hotspots while keeping the detour geographically realistic.
 */
export function selectCleanCorridorWaypoint(
  origin: LatLngPoint,
  dest: LatLngPoint,
  zones: ZoneData[],
  hotspots: HotspotZoneInfo[],
): BypassWaypoint | null {
  if (hotspots.length === 0 || zones.length < 2) return null;

  const mid: LatLngPoint = {
    lat: (origin.lat + dest.lat) / 2,
    lng: (origin.lng + dest.lng) / 2,
  };
  const directKm = Math.max(0.5, haversineKm(origin, dest));

  // Identify hotspots that either sit near the direct corridor or at midpoint
  const directSamples = resamplePath([origin, dest], 12);
  const threatenedHotspots = hotspots.filter((hs) => {
    const hsPt = { lat: hs.lat, lng: hs.lng };
    const distFromOrigin = haversineKm(origin, hsPt);
    const distFromDest = haversineKm(dest, hsPt);
    // Avoid trying to bypass the user's own start/end zone itself
    if (distFromOrigin < 1.3 || distFromDest < 1.3) return false;
    return directSamples.some((pt) => haversineKm(pt, hsPt) < hs.radiusMeters / 1000 + 1.4);
  });

  // Candidate cleaner zones (not flagged as hotspots and not identical to origin/dest)
  const hotspotIds = new Set(hotspots.map((h) => h.zoneId));
  const candidates = zones
    .filter((z) => {
      if (z.aqi == null || hotspotIds.has(z.id)) return false;
      const zPt = { lat: z.centroid.lat, lng: z.centroid.lon };
      return haversineKm(origin, zPt) > 1.2 && haversineKm(dest, zPt) > 1.2;
    })
    .sort((a, b) => (a.aqi ?? 999) - (b.aqi ?? 999));

  // Choose the best cleaner corridor candidate minimizing (AQI weight + detour distance)
  let bestCandidate: { pt: LatLngPoint; label: string; zoneId: ZoneData['id']; cost: number } | null = null;
  for (const cand of candidates) {
    const cPt = { lat: cand.centroid.lat, lng: cand.centroid.lon };
    const viaDist = haversineKm(origin, cPt) + haversineKm(cPt, dest);
    if (viaDist > Math.max(directKm * 2.6, 28)) continue;

    // Blend midpoint 75% toward cleaner zone centroid for smooth natural road detours
    const wp: LatLngPoint = {
      lat: Number((mid.lat * 0.25 + cPt.lat * 0.75).toFixed(5)),
      lng: Number((mid.lng * 0.25 + cPt.lng * 0.75).toFixed(5)),
    };

    const nearHotspot = threatenedHotspots.some(
      (hs) => haversineKm(wp, { lat: hs.lat, lng: hs.lng }) < hs.radiusMeters / 1000,
    );
    const detourPenalty = (viaDist - directKm) * 5.5;
    const cost = (cand.aqi ?? 100) + detourPenalty + (nearHotspot ? 90 : 0);

    if (!bestCandidate || cost < bestCandidate.cost) {
      bestCandidate = {
        pt: wp,
        label: `Clean Bypass via ${cand.short}`,
        zoneId: cand.id,
        cost,
      };
    }
  }

  // Fallback perpendicular deflection away from the worst hotspot if all clean zones are terminal
  if (!bestCandidate && threatenedHotspots.length > 0) {
    const worst = threatenedHotspots[0];
    const dx = dest.lng - origin.lng;
    const dy = dest.lat - origin.lat;
    const len = Math.max(1e-6, Math.hypot(dx, dy));
    // Perpendicular unit vector
    const px = -dy / len;
    const py = dx / len;
    const candA = { lat: mid.lat + py * 0.042, lng: mid.lng + px * 0.042 };
    const candB = { lat: mid.lat - py * 0.042, lng: mid.lng - px * 0.042 };
    const hsPt = { lat: worst.lat, lng: worst.lng };
    const chosen = haversineKm(candA, hsPt) >= haversineKm(candB, hsPt) ? candA : candB;
    const nearest = sampleIdwAtPoint(chosen, zones).nearestZone;
    return {
      lat: Number(chosen.lat.toFixed(5)),
      lng: Number(chosen.lng.toFixed(5)),
      label: `Clean Bypass (${nearest ? `near ${nearest.short}` : 'Outer Ring'})`,
      viaZoneId: nearest?.id || zones[0].id,
      avoidedZoneIds: threatenedHotspots.map((h) => h.zoneId),
    };
  }

  if (!bestCandidate) return null;

  return {
    lat: bestCandidate.pt.lat,
    lng: bestCandidate.pt.lng,
    label: bestCandidate.label,
    viaZoneId: bestCandidate.zoneId,
    avoidedZoneIds: (threatenedHotspots.length > 0 ? threatenedHotspots : hotspots).map((h) => h.zoneId),
  };
}

/**
 * Generate a smooth quadratic Bezier detour path for offline vector rendering or fallback mode.
 */
export function buildCurvedCorridorPath(
  origin: LatLngPoint,
  control: LatLngPoint,
  dest: LatLngPoint,
  segments = 28,
): LatLngPoint[] {
  const out: LatLngPoint[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const inv = 1 - t;
    out.push({
      lat: inv * inv * origin.lat + 2 * inv * t * control.lat + t * t * dest.lat,
      lng: inv * inv * origin.lng + 2 * inv * t * control.lng + t * t * dest.lng,
    });
  }
  return out;
}

export function computePolylineLengthKm(path: LatLngPoint[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += haversineKm(path[i - 1], path[i]);
  }
  return total;
}

export function formatDurationSeconds(sec: number): string {
  const mins = Math.max(1, Math.round(sec / 60));
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hrs}h ${rem}m` : `${hrs}h`;
}

/**
 * Map AQI integer to a crisp accessible color for route segment highlighting.
 */
export function getAqiSegmentColor(aqi: number, cvdSafe = false): string {
  if (cvdSafe) {
    if (aqi >= 200) return '#D55E00';
    if (aqi >= 150) return '#E69F00';
    if (aqi >= 90) return '#56B4E9';
    return '#0072B2';
  }
  if (aqi >= 200) return '#EF4444';
  if (aqi >= 150) return '#F97316';
  if (aqi >= 100) return '#FACC15';
  return '#22C55E';
}
