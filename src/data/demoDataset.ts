import type {
  AlertThresholdConfig,
  CpcbBandInfo,
  CpcbCategoryLabel,
  DataClassification,
  DataMode,
  DataProvenance,
  EnvironmentalAlert,
  EnvironmentOverviewPayload,
  HeatmapFeatureCollection,
  IntelligenceInsight,
  MapLayerParam,
  ObservationField,
  RiskBreakdown,
  ScenarioSimulation,
  WeatherVisualState,
  WinterTwinPayload,
  ZoneData,
} from '../types/environment.ts';

export const DEFAULT_THRESHOLDS: AlertThresholdConfig = {
  aqiWarn: 100,
  aqiCrit: 150,
  pm25Warn: 40,
  pm25Crit: 60,
  rhInfo: 79,
  windCalmInfo: 9,
};

export function degToCompass(deg: number | null): string {
  if (deg == null || Number.isNaN(deg)) return 'N/A';
  const dirs = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
  ];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

export function getRiskBand(score: number | null): {
  category: RiskBreakdown['category'];
  color: string;
} {
  if (score == null || Number.isNaN(score)) {
    return { category: 'Insufficient data', color: '#94A3B8' };
  }
  if (score >= 75) return { category: 'Very High', color: '#C94B45' };
  if (score >= 50) return { category: 'High', color: '#E6A23C' };
  if (score >= 25) return { category: 'Moderate', color: '#7CE0B0' };
  return { category: 'Low', color: '#247C68' };
}

/**
 * Official Indian CPCB (Central Pollution Control Board) AQI breakpoints & precautions.
 */
export function getCpcbCategory(aqi: number | null): CpcbBandInfo {
  if (aqi == null || Number.isNaN(aqi)) {
    return {
      label: 'Unavailable',
      color: '#94A3B8',
      range: 'N/A',
      precaution: 'Verify sensor availability before planning extended outdoor activity.',
    };
  }
  if (aqi <= 50) {
    return {
      label: 'Good',
      color: '#22C55E',
      range: '0–50',
      precaution: 'Minimal impact; suitable for normal outdoor activities.',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Satisfactory',
      color: '#84CC16',
      range: '51–100',
      precaution: 'Minor breathing discomfort possible for unusually sensitive people.',
    };
  }
  if (aqi <= 200) {
    return {
      label: 'Moderate',
      color: '#FACC15',
      range: '101–200',
      precaution: 'Breathing discomfort to people with lung, asthma, or heart conditions.',
    };
  }
  if (aqi <= 300) {
    return {
      label: 'Poor',
      color: '#F97316',
      range: '201–300',
      precaution: 'Reduce prolonged outdoor exertion; sensitive groups should stay indoors.',
    };
  }
  if (aqi <= 400) {
    return {
      label: 'Very Poor',
      color: '#EF4444',
      range: '301–400',
      precaution: 'Respiratory illness risk on prolonged exposure; consider wearing an N95 mask outdoors.',
    };
  }
  return {
    label: 'Severe',
    color: '#991B1B',
    range: '401–500',
    precaution: 'Avoid outdoor physical activity; keep indoor spaces filtered and sealed.',
  };
}

export function getAqiCategory(aqi: number | null): {
  label: CpcbCategoryLabel;
  color: string;
} {
  const cpcb = getCpcbCategory(aqi);
  return { label: cpcb.label, color: cpcb.color };
}

export function computeCpcbDistribution(aqiValues: Array<number | null>): Array<{
  label: CpcbCategoryLabel;
  color: string;
  count: number;
  pct: number;
}> {
  const buckets: Array<{ label: CpcbCategoryLabel; color: string; count: number }> = [
    { label: 'Good', color: '#22C55E', count: 0 },
    { label: 'Satisfactory', color: '#84CC16', count: 0 },
    { label: 'Moderate', color: '#FACC15', count: 0 },
    { label: 'Poor', color: '#F97316', count: 0 },
    { label: 'Very Poor', color: '#EF4444', count: 0 },
  ];
  const valid = aqiValues.filter((v): v is number => v != null && Number.isFinite(v));
  for (const v of valid) {
    if (v <= 50) buckets[0].count += 1;
    else if (v <= 100) buckets[1].count += 1;
    else if (v <= 200) buckets[2].count += 1;
    else if (v <= 300) buckets[3].count += 1;
    else buckets[4].count += 1;
  }
  const total = valid.length || 1;
  return buckets.map((b) => ({
    ...b,
    pct: valid.length ? Math.round((b.count / total) * 100) : 0,
  }));
}

/**
 * Application-defined non-double-counted Environmental Risk Scorer (0-100).
 * Combines:
 *  - Fine Particle Burden (PM2.5) [0-58 pts]
 *  - Coarse Dust Differential (max(0, PM10 - PM2.5)) [0-14 pts] (never double-counting PM2.5 inside PM10 or AQI)
 *  - Wind Trapping Factor (calm winds trap winter exhaust) [0-18 pts]
 *  - Cool-Mist Thermal Inversion Factor (cool temp + high humidity) [0-10 pts]
 * Explicitly NOT an official government standard.
 */
export function computeZoneRisk(input: {
  pm25: number | null;
  pm10: number | null;
  tempC: number | null;
  humidity: number | null;
  windKmh: number | null;
}): RiskBreakdown {
  const coreFields = [input.pm25, input.pm10, input.tempC, input.humidity, input.windKmh];
  const presentCount = coreFields.filter((v) => v != null && Number.isFinite(v)).length;
  const completenessPct = Math.round((presentCount / coreFields.length) * 100);

  if (input.pm25 == null || input.pm10 == null || input.tempC == null || input.humidity == null || input.windKmh == null) {
    return {
      score: null,
      category: 'Insufficient data',
      color: '#94A3B8',
      completenessPct,
      confidence: 'Insufficient',
      topDriver: 'Missing sensor readings',
      explanation: 'Insufficient data: required particulate or weather readings are currently unavailable.',
      isOfficialStandard: false,
      factors: [],
    };
  }

  const finePts = Number(Math.min(58, Math.max(0, (input.pm25 / 72) * 58)).toFixed(1));
  const coarseExcess = Math.max(0, input.pm10 - input.pm25);
  const coarsePts = Number(Math.min(14, (coarseExcess / 70) * 14).toFixed(1));
  const windPts = Number(Math.min(18, Math.max(0, ((16 - input.windKmh) / 10) * 18)).toFixed(1));
  const inversionPts = Number(
    (
      input.tempC <= 18.5 && input.humidity >= 70
        ? Math.min(10, (19.5 - input.tempC) * 1.8 + (input.humidity - 68) * 0.22)
        : 2.0
    ).toFixed(1),
  );

  const score = Math.round(Math.min(100, Math.max(0, finePts + coarsePts + windPts + inversionPts)));
  const band = getRiskBand(score);

  let topDriver = 'PM2.5 + Light Breeze';
  let explanation = 'Cool winter air and mild wind slow down natural particle clearing.';
  if (finePts >= 42 && windPts >= 11) {
    topDriver = 'High PM2.5 + Calm Air';
    explanation = 'Elevated fine particulates combined with calm air keep street-level haze lingering.';
  } else if (coarsePts >= 9.5) {
    topDriver = 'PM2.5 + Coarse Corridor Dust';
    explanation = 'Both fine combustion particles and coarse roadside dust elevate local risk.';
  } else if (score < 45) {
    topDriver = 'Open Airflow Dispersion';
    explanation = 'Steady airflow helps dilute emissions despite cool morning humidity.';
  }

  return {
    score,
    category: band.category,
    color: band.color,
    completenessPct,
    confidence: completenessPct === 100 ? 'High' : 'Moderate',
    topDriver,
    explanation,
    isOfficialStandard: false,
    factors: [
      {
        label: 'Fine Particles (PM2.5)',
        points: finePts,
        maxPoints: 58,
        detail: `${input.pm25} µg/m³ primary combustion & smoke load`,
      },
      {
        label: 'Coarse Dust Excess (PM10 - PM2.5)',
        points: coarsePts,
        maxPoints: 14,
        detail: `${Math.round(coarseExcess)} µg/m³ non-overlapping road dust differential`,
      },
      {
        label: 'Low Wind Trapping',
        points: windPts,
        maxPoints: 18,
        detail: `${input.windKmh} km/h horizontal dispersion capacity`,
      },
      {
        label: 'Cool-Mist Retention',
        points: inversionPts,
        maxPoints: 10,
        detail: `${input.tempC.toFixed(1)}°C with ${input.humidity}% relative humidity`,
      },
    ],
  };
}

function makeObs<T>(
  value: T | null,
  unit: string,
  timestamp: string,
  zoneId: string,
  source: string,
  classification: DataClassification,
): ObservationField<T> {
  return {
    value,
    unit,
    timestamp,
    zoneId,
    source,
    status: value == null ? 'missing' : 'valid',
    classification,
  };
}

export function hydrateZoneObservations(zone: ZoneData): ZoneData {
  const ts = zone.lastUpdated;
  const src = zone.dataSource;
  const cls = zone.classification;
  const risk = computeZoneRisk({
    pm25: zone.pm25,
    pm10: zone.pm10,
    tempC: zone.tempC,
    humidity: zone.humidity,
    windKmh: zone.windKmh,
  });

  const missingCore = zone.aqi == null || zone.pm25 == null || zone.tempC == null;
  const dataStatus: ZoneData['dataStatus'] = missingCore
    ? 'partial'
    : zone.visibilityKm == null
      ? 'partial'
      : 'ok';

  return {
    ...zone,
    windDirLabel: degToCompass(zone.windDirDeg),
    dataStatus: zone.aqi == null && zone.pm25 == null ? 'missing' : dataStatus,
    risk,
    observations: {
      aqi: makeObs(zone.aqi, 'US AQI', ts, zone.id, src, cls),
      pm25: makeObs(zone.pm25, 'µg/m³', ts, zone.id, src, cls),
      pm10: makeObs(zone.pm10, 'µg/m³', ts, zone.id, src, cls),
      temperature: makeObs(zone.tempC, '°C', ts, zone.id, src, cls),
      humidity: makeObs(zone.humidity, '% RH', ts, zone.id, src, cls),
      windSpeed: makeObs(zone.windKmh, 'km/h', ts, zone.id, src, cls),
      visibility: makeObs(zone.visibilityKm, 'km', ts, zone.id, src, cls),
    },
  };
}

const DEMO_TIMESTAMP = '2026-12-18T05:39:00+05:30';
const DEMO_SOURCE = 'WINTER-AIR Illustrative Bengaluru Dataset (DEMO DATA)';

const RAW_DEMO_ZONES: Array<Omit<ZoneData, 'risk' | 'observations' | 'dataStatus' | 'windDirLabel'>> = [
  {
    id: 'BLR-001',
    name: 'Central Bengaluru',
    short: 'Central',
    corridor: 'Majestic · MG Road · Cubbon Canopy',
    centroid: { lat: 12.976, lon: 77.592 },
    polygon: [
      [77.554, 13.008],
      [77.632, 13.004],
      [77.638, 12.952],
      [77.574, 12.944],
      [77.548, 12.976],
    ],
    anchorLocations: [
      { name: 'Central Transit Node', lat: 12.976, lon: 77.572, note: 'Logical zone estimate anchor' },
      { name: 'Cubbon Park Edge', lat: 12.978, lon: 77.598, note: 'Logical zone estimate anchor' },
    ],
    aqi: 118,
    pm25: 44,
    pm10: 84,
    tempC: 17.6,
    humidity: 78,
    windKmh: 11,
    windDirDeg: 78,
    cloudCoverPct: 44,
    precipMm: 0,
    precipProbPct: 10,
    visibilityKm: null, // Never invent visibility/fog measurements
    weatherCondition: 'Cool Morning Mist',
    weatherIcon: 'mist',
    lastUpdated: DEMO_TIMESTAMP,
    dataSource: DEMO_SOURCE,
    classification: 'simulated',
    hourlyWind: [
      { hour: '00:00', speedKmh: 7, dirDeg: 65, dirLabel: 'ENE' },
      { hour: '03:00', speedKmh: 6, dirDeg: 58, dirLabel: 'ENE' },
      { hour: '06:00', speedKmh: 5, dirDeg: 72, dirLabel: 'ENE' },
      { hour: '09:00', speedKmh: 9, dirDeg: 85, dirLabel: 'E' },
      { hour: '12:00', speedKmh: 14, dirDeg: 102, dirLabel: 'ESE' },
      { hour: '15:00', speedKmh: 16, dirDeg: 112, dirLabel: 'ESE' },
      { hour: '18:00', speedKmh: 12, dirDeg: 94, dirLabel: 'E' },
      { hour: '21:00', speedKmh: 11, dirDeg: 78, dirLabel: 'ENE' },
    ],
    hourlyForecast: [
      { time: '06:00', tempC: 16.4, humidity: 84, windKmh: 6, precipProb: 10, cloudCover: 52, condition: 'Mist Haze', icon: 'mist' },
      { time: '09:00', tempC: 18.8, humidity: 74, windKmh: 9, precipProb: 10, cloudCover: 46, condition: 'Partly Cloudy', icon: 'cloud' },
      { time: '12:00', tempC: 23.6, humidity: 54, windKmh: 14, precipProb: 5, cloudCover: 28, condition: 'Bright Daylight', icon: 'sun' },
      { time: '15:00', tempC: 24.4, humidity: 51, windKmh: 16, precipProb: 5, cloudCover: 22, condition: 'Clear Afternoon', icon: 'sun' },
      { time: '18:00', tempC: 20.6, humidity: 64, windKmh: 12, precipProb: 10, cloudCover: 36, condition: 'Mild Dusk', icon: 'cloud' },
      { time: '21:00', tempC: 17.6, humidity: 78, windKmh: 11, precipProb: 12, cloudCover: 44, condition: 'Cooling Air', icon: 'mist' },
    ],
    dailyForecast: [
      { day: 'Today', minTempC: 15.8, maxTempC: 24.6, precipProb: 10, condition: 'Morning Mist', icon: 'mist' },
      { day: 'Sat', minTempC: 15.4, maxTempC: 25.1, precipProb: 5, condition: 'Sunny Breeze', icon: 'sun' },
      { day: 'Sun', minTempC: 16.1, maxTempC: 24.8, precipProb: 15, condition: 'Scattered Clouds', icon: 'cloud' },
      { day: 'Mon', minTempC: 16.5, maxTempC: 23.9, precipProb: 25, condition: 'Light Showers', icon: 'rain' },
      { day: 'Tue', minTempC: 15.9, maxTempC: 24.4, precipProb: 10, condition: 'Partly Cloudy', icon: 'cloud' },
    ],
    series: {
      '24h': {
        labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'],
        peakIdx: 2,
        aqi: [108, 114, 134, 112, 102, 118],
        pm25: [40, 42, 52, 41, 37, 44],
        pm10: [76, 80, 96, 78, 71, 84],
        temp: [16.5, 15.8, 17.6, 24.2, 23.4, 19.1],
        humidity: [84, 88, 78, 52, 56, 71],
        wind: [7, 6, 9, 14, 16, 11],
        windDir: [65, 58, 85, 102, 112, 78],
        isSimulated: true,
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        peakIdx: 4,
        aqi: [102, 108, 115, 121, 126, 118],
        pm25: [37, 40, 43, 46, 48, 44],
        pm10: [72, 76, 81, 87, 90, 84],
        temp: [18.4, 18.1, 17.9, 17.8, 17.4, 17.6],
        humidity: [74, 76, 75, 79, 80, 78],
        wind: [13, 12, 11, 10, 9, 11],
        windDir: [65, 72, 84, 90, 78, 78],
        isSimulated: true,
      },
      '30d': {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
        peakIdx: 4,
        aqi: [88, 96, 104, 112, 122, 118],
        pm25: [31, 35, 38, 41, 46, 44],
        pm10: [64, 69, 75, 80, 88, 84],
        temp: [20.1, 19.4, 18.8, 18.2, 17.9, 17.6],
        humidity: [69, 72, 74, 76, 79, 78],
        wind: [15, 14, 13, 12, 11, 11],
        windDir: [92, 88, 82, 78, 74, 78],
        isSimulated: true,
      },
    },
  },
  {
    id: 'BLR-002',
    name: 'East Bengaluru',
    short: 'East',
    corridor: 'Whitefield · KR Puram · Marathahalli',
    centroid: { lat: 12.985, lon: 77.716 },
    polygon: [
      [77.638, 13.028],
      [77.762, 13.022],
      [77.768, 12.942],
      [77.694, 12.912],
      [77.642, 12.952],
    ],
    anchorLocations: [
      { name: 'Whitefield IT Corridor', lat: 12.969, lon: 77.749, note: 'Logical zone estimate anchor' },
      { name: 'KR Puram Junction', lat: 13.008, lon: 77.696, note: 'Logical zone estimate anchor' },
    ],
    aqi: 156,
    pm25: 62,
    pm10: 118,
    tempC: 17.1,
    humidity: 82,
    windKmh: 8,
    windDirDeg: 88,
    cloudCoverPct: 58,
    precipMm: 0,
    precipProbPct: 15,
    visibilityKm: null,
    weatherCondition: 'Calm Winter Inversion',
    weatherIcon: 'mist',
    lastUpdated: DEMO_TIMESTAMP,
    dataSource: DEMO_SOURCE,
    classification: 'simulated',
    hourlyWind: [
      { hour: '00:00', speedKmh: 6, dirDeg: 74, dirLabel: 'ENE' },
      { hour: '03:00', speedKmh: 5, dirDeg: 68, dirLabel: 'ENE' },
      { hour: '06:00', speedKmh: 5, dirDeg: 80, dirLabel: 'E' },
      { hour: '09:00', speedKmh: 8, dirDeg: 92, dirLabel: 'E' },
      { hour: '12:00', speedKmh: 12, dirDeg: 108, dirLabel: 'ESE' },
      { hour: '15:00', speedKmh: 14, dirDeg: 118, dirLabel: 'ESE' },
      { hour: '18:00', speedKmh: 10, dirDeg: 102, dirLabel: 'ESE' },
      { hour: '21:00', speedKmh: 8, dirDeg: 88, dirLabel: 'E' },
    ],
    hourlyForecast: [
      { time: '06:00', tempC: 15.6, humidity: 89, windKmh: 5, precipProb: 15, cloudCover: 64, condition: 'Dense Haze', icon: 'mist' },
      { time: '09:00', tempC: 17.9, humidity: 80, windKmh: 8, precipProb: 12, cloudCover: 56, condition: 'Cloudy Mist', icon: 'cloud' },
      { time: '12:00', tempC: 23.1, humidity: 58, windKmh: 12, precipProb: 10, cloudCover: 34, condition: 'Filtered Sun', icon: 'sun' },
      { time: '15:00', tempC: 23.8, humidity: 55, windKmh: 14, precipProb: 10, cloudCover: 30, condition: 'Mild Breeze', icon: 'cloud' },
      { time: '18:00', tempC: 19.6, humidity: 70, windKmh: 10, precipProb: 15, cloudCover: 48, condition: 'Evening Mist', icon: 'mist' },
      { time: '21:00', tempC: 17.1, humidity: 82, windKmh: 8, precipProb: 15, cloudCover: 58, condition: 'Stagnant Air', icon: 'mist' },
    ],
    dailyForecast: [
      { day: 'Today', minTempC: 15.1, maxTempC: 23.9, precipProb: 15, condition: 'Calm Inversion', icon: 'mist' },
      { day: 'Sat', minTempC: 15.0, maxTempC: 24.4, precipProb: 10, condition: 'Partly Cloudy', icon: 'cloud' },
      { day: 'Sun', minTempC: 15.6, maxTempC: 24.1, precipProb: 20, condition: 'Light Rain', icon: 'rain' },
      { day: 'Mon', minTempC: 16.0, maxTempC: 23.4, precipProb: 35, condition: 'Passing Showers', icon: 'rain' },
      { day: 'Tue', minTempC: 15.5, maxTempC: 24.2, precipProb: 10, condition: 'Clearing Skies', icon: 'sun' },
    ],
    series: {
      '24h': {
        labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'],
        peakIdx: 2,
        aqi: [142, 152, 168, 138, 129, 156],
        pm25: [55, 60, 68, 52, 48, 62],
        pm10: [104, 112, 126, 98, 92, 118],
        temp: [15.9, 15.1, 17.1, 23.8, 22.9, 18.4],
        humidity: [86, 91, 82, 55, 59, 76],
        wind: [6, 5, 8, 12, 14, 8],
        windDir: [74, 68, 92, 108, 118, 88],
        isSimulated: true,
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        peakIdx: 5,
        aqi: [134, 139, 146, 149, 152, 156],
        pm25: [51, 53, 56, 58, 60, 62],
        pm10: [98, 102, 107, 111, 114, 118],
        temp: [17.8, 17.6, 17.4, 17.3, 17.0, 17.1],
        humidity: [78, 79, 81, 80, 83, 82],
        wind: [11, 10, 9, 9, 8, 8],
        windDir: [74, 78, 82, 86, 84, 88],
        isSimulated: true,
      },
      '30d': {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
        peakIdx: 5,
        aqi: [108, 119, 131, 140, 149, 156],
        pm25: [39, 44, 50, 54, 58, 62],
        pm10: [76, 86, 95, 104, 112, 118],
        temp: [19.6, 18.9, 18.2, 17.7, 17.4, 17.1],
        humidity: [72, 74, 77, 79, 81, 82],
        wind: [14, 13, 11, 10, 9, 8],
        windDir: [96, 92, 88, 84, 86, 88],
        isSimulated: true,
      },
    },
  },
  {
    id: 'BLR-003',
    name: 'West Bengaluru',
    short: 'West',
    corridor: 'Peenya Industrial · Rajajinagar · Yeshwanthpur',
    centroid: { lat: 13.004, lon: 77.522 },
    polygon: [
      [77.468, 13.066],
      [77.548, 13.046],
      [77.552, 12.968],
      [77.516, 12.942],
      [77.468, 12.974],
    ],
    anchorLocations: [
      { name: 'Peenya Estate', lat: 13.028, lon: 77.519, note: 'Logical zone estimate anchor' },
      { name: 'Rajajinagar Corridor', lat: 12.991, lon: 77.551, note: 'Logical zone estimate anchor' },
    ],
    aqi: 164,
    pm25: 68,
    pm10: 126,
    tempC: 16.9,
    humidity: 80,
    windKmh: 7,
    windDirDeg: 70,
    cloudCoverPct: 62,
    precipMm: 0,
    precipProbPct: 12,
    visibilityKm: null,
    weatherCondition: 'Stagnant Haze Layer',
    weatherIcon: 'mist',
    lastUpdated: DEMO_TIMESTAMP,
    dataSource: DEMO_SOURCE,
    classification: 'simulated',
    hourlyWind: [
      { hour: '00:00', speedKmh: 5, dirDeg: 52, dirLabel: 'NE' },
      { hour: '03:00', speedKmh: 4, dirDeg: 48, dirLabel: 'NE' },
      { hour: '06:00', speedKmh: 4, dirDeg: 60, dirLabel: 'ENE' },
      { hour: '09:00', speedKmh: 7, dirDeg: 75, dirLabel: 'ENE' },
      { hour: '12:00', speedKmh: 11, dirDeg: 94, dirLabel: 'E' },
      { hour: '15:00', speedKmh: 13, dirDeg: 105, dirLabel: 'ESE' },
      { hour: '18:00', speedKmh: 9, dirDeg: 86, dirLabel: 'E' },
      { hour: '21:00', speedKmh: 7, dirDeg: 70, dirLabel: 'ENE' },
    ],
    hourlyForecast: [
      { time: '06:00', tempC: 15.2, humidity: 88, windKmh: 4, precipProb: 10, cloudCover: 68, condition: 'Stagnant Mist', icon: 'mist' },
      { time: '09:00', tempC: 17.4, humidity: 79, windKmh: 7, precipProb: 12, cloudCover: 60, condition: 'Overcast Haze', icon: 'cloud' },
      { time: '12:00', tempC: 22.8, humidity: 56, windKmh: 11, precipProb: 8, cloudCover: 38, condition: 'Hazy Sun', icon: 'sun' },
      { time: '15:00', tempC: 23.6, humidity: 52, windKmh: 13, precipProb: 8, cloudCover: 34, condition: 'Partly Cloudy', icon: 'cloud' },
      { time: '18:00', tempC: 19.3, humidity: 68, windKmh: 9, precipProb: 12, cloudCover: 52, condition: 'Cool Evening', icon: 'cloud' },
      { time: '21:00', tempC: 16.9, humidity: 80, windKmh: 7, precipProb: 12, cloudCover: 62, condition: 'Trapped Surface Air', icon: 'mist' },
    ],
    dailyForecast: [
      { day: 'Today', minTempC: 14.9, maxTempC: 23.7, precipProb: 12, condition: 'Calm & Hazy', icon: 'mist' },
      { day: 'Sat', minTempC: 14.8, maxTempC: 24.3, precipProb: 8, condition: 'Partly Cloudy', icon: 'cloud' },
      { day: 'Sun', minTempC: 15.4, maxTempC: 23.9, precipProb: 22, condition: 'Evening Clouds', icon: 'cloud' },
      { day: 'Mon', minTempC: 15.9, maxTempC: 22.8, precipProb: 45, condition: 'Rain Dispersion', icon: 'rain' },
      { day: 'Tue', minTempC: 15.3, maxTempC: 24.0, precipProb: 15, condition: 'Clear Daylight', icon: 'sun' },
    ],
    series: {
      '24h': {
        labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'],
        peakIdx: 2,
        aqi: [148, 158, 174, 145, 138, 164],
        pm25: [59, 64, 72, 57, 53, 68],
        pm10: [110, 118, 134, 108, 101, 126],
        temp: [15.5, 14.9, 16.9, 23.6, 22.8, 18.2],
        humidity: [85, 89, 80, 54, 58, 74],
        wind: [5, 4, 7, 11, 13, 7],
        windDir: [52, 48, 75, 94, 105, 70],
        isSimulated: true,
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        peakIdx: 5,
        aqi: [141, 146, 151, 156, 160, 164],
        pm25: [55, 58, 60, 63, 65, 68],
        pm10: [104, 109, 114, 119, 122, 126],
        temp: [17.5, 17.3, 17.1, 17.0, 16.8, 16.9],
        humidity: [76, 77, 79, 78, 81, 80],
        wind: [10, 9, 8, 8, 7, 7],
        windDir: [56, 62, 68, 72, 68, 70],
        isSimulated: true,
      },
      '30d': {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
        peakIdx: 5,
        aqi: [116, 128, 139, 148, 158, 164],
        pm25: [43, 49, 54, 59, 64, 68],
        pm10: [84, 94, 104, 112, 120, 126],
        temp: [19.4, 18.7, 18.0, 17.5, 17.1, 16.9],
        humidity: [70, 73, 75, 77, 79, 80],
        wind: [12, 11, 10, 9, 8, 7],
        windDir: [84, 80, 76, 74, 72, 70],
        isSimulated: true,
      },
    },
  },
  {
    id: 'BLR-004',
    name: 'North Bengaluru',
    short: 'North',
    corridor: 'Hebbal · Yelahanka · Jakkur Lake Belt',
    centroid: { lat: 13.068, lon: 77.596 },
    polygon: [
      [77.528, 13.128],
      [77.674, 13.122],
      [77.686, 13.044],
      [77.624, 13.004],
      [77.560, 13.038],
    ],
    anchorLocations: [
      { name: 'Hebbal Lake Basin', lat: 13.046, lon: 77.591, note: 'Logical zone estimate anchor' },
      { name: 'Yelahanka Airfield Belt', lat: 13.101, lon: 77.596, note: 'Logical zone estimate anchor' },
    ],
    aqi: 86,
    pm25: 31,
    pm10: 64,
    tempC: 16.5,
    humidity: 83,
    windKmh: 15,
    windDirDeg: 64,
    cloudCoverPct: 32,
    precipMm: 0,
    precipProbPct: 8,
    visibilityKm: null,
    weatherCondition: 'Breezy Cool Morning',
    weatherIcon: 'cloud',
    lastUpdated: DEMO_TIMESTAMP,
    dataSource: DEMO_SOURCE,
    classification: 'simulated',
    hourlyWind: [
      { hour: '00:00', speedKmh: 9, dirDeg: 42, dirLabel: 'NE' },
      { hour: '03:00', speedKmh: 8, dirDeg: 48, dirLabel: 'NE' },
      { hour: '06:00', speedKmh: 8, dirDeg: 56, dirLabel: 'ENE' },
      { hour: '09:00', speedKmh: 12, dirDeg: 72, dirLabel: 'ENE' },
      { hour: '12:00', speedKmh: 17, dirDeg: 88, dirLabel: 'E' },
      { hour: '15:00', speedKmh: 19, dirDeg: 96, dirLabel: 'E' },
      { hour: '18:00', speedKmh: 15, dirDeg: 80, dirLabel: 'E' },
      { hour: '21:00', speedKmh: 15, dirDeg: 64, dirLabel: 'ENE' },
    ],
    hourlyForecast: [
      { time: '06:00', tempC: 14.8, humidity: 90, windKmh: 8, precipProb: 8, cloudCover: 42, condition: 'Fresh Mist', icon: 'mist' },
      { time: '09:00', tempC: 17.5, humidity: 78, windKmh: 12, precipProb: 5, cloudCover: 34, condition: 'Breezy & Mild', icon: 'cloud' },
      { time: '12:00', tempC: 23.1, humidity: 56, windKmh: 17, precipProb: 5, cloudCover: 18, condition: 'Clear Skies', icon: 'sun' },
      { time: '15:00', tempC: 24.0, humidity: 52, windKmh: 19, precipProb: 5, cloudCover: 14, condition: 'Crisp Daylight', icon: 'sun' },
      { time: '18:00', tempC: 19.6, humidity: 68, windKmh: 15, precipProb: 8, cloudCover: 26, condition: 'Cool Breeze', icon: 'cloud' },
      { time: '21:00', tempC: 16.5, humidity: 83, windKmh: 15, precipProb: 8, cloudCover: 32, condition: 'Brisk Night Air', icon: 'cloud' },
    ],
    dailyForecast: [
      { day: 'Today', minTempC: 14.4, maxTempC: 24.2, precipProb: 8, condition: 'Open Breeze', icon: 'cloud' },
      { day: 'Sat', minTempC: 14.2, maxTempC: 24.9, precipProb: 5, condition: 'Clear Daylight', icon: 'sun' },
      { day: 'Sun', minTempC: 14.9, maxTempC: 24.5, precipProb: 12, condition: 'Few Clouds', icon: 'cloud' },
      { day: 'Mon', minTempC: 15.2, maxTempC: 23.6, precipProb: 20, condition: 'Isolated Shower', icon: 'rain' },
      { day: 'Tue', minTempC: 14.8, maxTempC: 24.3, precipProb: 5, condition: 'Sunny', icon: 'sun' },
    ],
    series: {
      '24h': {
        labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'],
        peakIdx: 2,
        aqi: [78, 84, 96, 80, 74, 86],
        pm25: [27, 30, 36, 28, 25, 31],
        pm10: [56, 61, 72, 58, 53, 64],
        temp: [15.2, 14.1, 16.5, 23.4, 22.8, 18.0],
        humidity: [89, 92, 83, 56, 60, 77],
        wind: [9, 8, 12, 17, 19, 15],
        windDir: [42, 48, 72, 88, 96, 64],
        isSimulated: true,
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        peakIdx: 2,
        aqi: [79, 84, 91, 88, 85, 86],
        pm25: [28, 30, 33, 32, 30, 31],
        pm10: [58, 62, 68, 66, 63, 64],
        temp: [17.1, 16.9, 16.4, 16.6, 16.3, 16.5],
        humidity: [80, 81, 84, 82, 84, 83],
        wind: [16, 15, 14, 15, 16, 15],
        windDir: [48, 54, 62, 68, 60, 64],
        isSimulated: true,
      },
      '30d': {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
        peakIdx: 5,
        aqi: [68, 72, 76, 80, 84, 86],
        pm25: [23, 25, 27, 29, 30, 31],
        pm10: [49, 52, 56, 59, 62, 64],
        temp: [18.9, 18.2, 17.6, 17.2, 16.8, 16.5],
        humidity: [74, 76, 79, 80, 82, 83],
        wind: [18, 17, 16, 15, 15, 15],
        windDir: [76, 72, 68, 64, 62, 64],
        isSimulated: true,
      },
    },
  },
  {
    id: 'BLR-005',
    name: 'South Bengaluru',
    short: 'South',
    corridor: 'Jayanagar · BTM · Electronic City',
    centroid: { lat: 12.906, lon: 77.596 },
    polygon: [
      [77.508, 12.948],
      [77.588, 12.942],
      [77.685, 12.905],
      [77.668, 12.842],
      [77.532, 12.848],
    ],
    anchorLocations: [
      { name: 'Silk Board Corridor', lat: 12.917, lon: 77.622, note: 'Logical zone estimate anchor' },
      { name: 'Jayanagar Canopy', lat: 12.926, lon: 77.584, note: 'Logical zone estimate anchor' },
    ],
    aqi: 104,
    pm25: 39,
    pm10: 76,
    tempC: 17.2,
    humidity: 79,
    windKmh: 12,
    windDirDeg: 92,
    cloudCoverPct: 38,
    precipMm: 0,
    precipProbPct: 10,
    visibilityKm: null,
    weatherCondition: 'Cool Canopy Breeze',
    weatherIcon: 'cloud',
    lastUpdated: DEMO_TIMESTAMP,
    dataSource: DEMO_SOURCE,
    classification: 'simulated',
    hourlyWind: [
      { hour: '00:00', speedKmh: 8, dirDeg: 82, dirLabel: 'E' },
      { hour: '03:00', speedKmh: 7, dirDeg: 76, dirLabel: 'ENE' },
      { hour: '06:00', speedKmh: 6, dirDeg: 88, dirLabel: 'E' },
      { hour: '09:00', speedKmh: 10, dirDeg: 98, dirLabel: 'E' },
      { hour: '12:00', speedKmh: 15, dirDeg: 114, dirLabel: 'ESE' },
      { hour: '15:00', speedKmh: 17, dirDeg: 122, dirLabel: 'ESE' },
      { hour: '18:00', speedKmh: 13, dirDeg: 104, dirLabel: 'ESE' },
      { hour: '21:00', speedKmh: 12, dirDeg: 92, dirLabel: 'E' },
    ],
    hourlyForecast: [
      { time: '06:00', tempC: 15.6, humidity: 86, windKmh: 6, precipProb: 10, cloudCover: 46, condition: 'Canopy Mist', icon: 'mist' },
      { time: '09:00', tempC: 18.2, humidity: 75, windKmh: 10, precipProb: 10, cloudCover: 40, condition: 'Mild Morning', icon: 'cloud' },
      { time: '12:00', tempC: 23.6, humidity: 53, windKmh: 15, precipProb: 5, cloudCover: 22, condition: 'Sunny', icon: 'sun' },
      { time: '15:00', tempC: 24.3, humidity: 50, windKmh: 17, precipProb: 5, cloudCover: 20, condition: 'Clear Afternoon', icon: 'sun' },
      { time: '18:00', tempC: 20.1, humidity: 66, windKmh: 13, precipProb: 10, cloudCover: 34, condition: 'Breezy Dusk', icon: 'cloud' },
      { time: '21:00', tempC: 17.2, humidity: 79, windKmh: 12, precipProb: 10, cloudCover: 38, condition: 'Cool Night', icon: 'cloud' },
    ],
    dailyForecast: [
      { day: 'Today', minTempC: 15.2, maxTempC: 24.3, precipProb: 10, condition: 'Cool Breeze', icon: 'cloud' },
      { day: 'Sat', minTempC: 15.0, maxTempC: 24.8, precipProb: 5, condition: 'Bright & Mild', icon: 'sun' },
      { day: 'Sun', minTempC: 15.6, maxTempC: 24.2, precipProb: 18, condition: 'Evening Clouds', icon: 'cloud' },
      { day: 'Mon', minTempC: 16.0, maxTempC: 23.3, precipProb: 30, condition: 'Passing Shower', icon: 'rain' },
      { day: 'Tue', minTempC: 15.4, maxTempC: 24.1, precipProb: 10, condition: 'Mostly Clear', icon: 'sun' },
    ],
    series: {
      '24h': {
        labels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'],
        peakIdx: 2,
        aqi: [96, 102, 118, 98, 92, 104],
        pm25: [35, 38, 46, 36, 33, 39],
        pm10: [68, 74, 86, 70, 65, 76],
        temp: [16.0, 15.0, 17.2, 23.9, 23.1, 18.7],
        humidity: [85, 88, 79, 53, 57, 72],
        wind: [8, 7, 10, 15, 17, 12],
        windDir: [82, 76, 98, 114, 122, 92],
        isSimulated: true,
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        peakIdx: 4,
        aqi: [94, 98, 102, 106, 110, 104],
        pm25: [34, 36, 38, 40, 42, 39],
        pm10: [67, 71, 74, 78, 81, 76],
        temp: [17.9, 17.6, 17.4, 17.3, 17.0, 17.2],
        humidity: [75, 76, 78, 78, 80, 79],
        wind: [14, 13, 12, 11, 11, 12],
        windDir: [80, 84, 88, 94, 90, 92],
        isSimulated: true,
      },
      '30d': {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'Now'],
        peakIdx: 4,
        aqi: [82, 88, 94, 99, 106, 104],
        pm25: [29, 32, 35, 37, 40, 39],
        pm10: [59, 64, 68, 72, 78, 76],
        temp: [19.5, 18.9, 18.3, 17.8, 17.5, 17.2],
        humidity: [71, 73, 75, 77, 78, 79],
        wind: [16, 15, 14, 13, 12, 12],
        windDir: [100, 96, 94, 92, 90, 92],
        isSimulated: true,
      },
    },
  },
];

let cachedDemoZones: ZoneData[] | null = null;

export function buildDemoZones(): ZoneData[] {
  if (!cachedDemoZones) {
    cachedDemoZones = RAW_DEMO_ZONES.map((raw) =>
      hydrateZoneObservations({
        ...raw,
        windDirLabel: degToCompass(raw.windDirDeg),
        dataStatus: 'partial',
        risk: computeZoneRisk(raw),
        observations: {} as ZoneData['observations'],
      }),
    );
  }
  return cachedDemoZones;
}

/**
 * Applies non-destructive WINTER-TWIN scenario simulation without mutating base zone data.
 */
export function applyScenarioSimulation(
  baseZones: ZoneData[],
  sim: ScenarioSimulation,
): ZoneData[] {
  if (!sim.enabled) return baseZones;
  return baseZones.map((z) => {
    const scaleRatio = z.aqi != null && z.aqi > 0 ? Math.max(0.2, (z.aqi + sim.aqiDelta) / z.aqi) : 1;
    const nextAqi = z.aqi != null ? Math.max(10, Math.round(z.aqi + sim.aqiDelta)) : null;
    const nextPm25 = z.pm25 != null ? Math.max(4, Math.round(z.pm25 * scaleRatio)) : null;
    const nextPm10 = z.pm10 != null ? Math.max(8, Math.round(z.pm10 * scaleRatio)) : null;
    const nextWind = sim.windKmhOverride != null ? sim.windKmhOverride : z.windKmh;

    return hydrateZoneObservations({
      ...z,
      aqi: nextAqi,
      pm25: nextPm25,
      pm10: nextPm10,
      windKmh: nextWind,
      classification: 'simulated',
      dataSource: `${z.dataSource} · Scenario Overlay`,
    });
  });
}

/**
 * Deterministic threshold-based alert rule engine (Information, Warning, Critical).
 * Never emits random alerts.
 */
export function evaluateAlerts(
  zones: ZoneData[],
  thresholds: AlertThresholdConfig,
  acknowledgedIds: string[],
): EnvironmentalAlert[] {
  const alerts: EnvironmentalAlert[] = [];

  for (const z of zones) {
    const cpcb = getCpcbCategory(z.aqi);
    if (z.aqi == null || z.pm25 == null) {
      const id = `ALT-${z.id}-missing`;
      alerts.push({
        id,
        zoneId: z.id,
        zoneName: z.name,
        category: 'Data Source Status',
        severity: 'info',
        parameter: 'AQI / PM2.5',
        observedValue: 'Unavailable',
        thresholdBasis: 'Completeness safeguard (missing reading)',
        precaution: 'Wait for sensor recovery or check live provider status before making decisions.',
        issue: 'Sensor Measurements Unavailable',
        explanation: `${z.name} is missing particulate or AQI values. Risk calculation is paused safely.`,
        timestamp: z.lastUpdated,
        acknowledged: acknowledgedIds.includes(id),
        status: acknowledgedIds.includes(id) ? 'Acknowledged' : 'Active',
        classification: z.classification,
      });
      continue;
    }

    if (z.aqi >= thresholds.aqiCrit || z.pm25 >= thresholds.pm25Crit) {
      const id = `ALT-${z.id}-crit`;
      alerts.push({
        id,
        zoneId: z.id,
        zoneName: z.name,
        category: z.pm25 >= thresholds.pm25Crit ? 'Elevated Particulate Matter' : 'High AQI',
        severity: 'critical',
        parameter: z.pm25 >= thresholds.pm25Crit ? 'PM2.5 / AQI' : 'CPCB AQI',
        observedValue: `AQI ${z.aqi} · PM2.5 ${z.pm25} µg/m³`,
        thresholdBasis: `CPCB ${cpcb.label} / Alert rule ≥ ${thresholds.aqiCrit} AQI or ${thresholds.pm25Crit} µg/m³`,
        precaution: cpcb.precaution,
        issue: 'Critical Fine Particle & AQI Level',
        explanation: `AQI ${z.aqi} (PM2.5 ${z.pm25} µg/m³) exceeds critical rule (${thresholds.aqiCrit} AQI / ${thresholds.pm25Crit} µg/m³).`,
        timestamp: z.lastUpdated,
        acknowledged: acknowledgedIds.includes(id),
        status: acknowledgedIds.includes(id) ? 'Acknowledged' : 'Active',
        classification: z.classification,
      });
    } else if (z.aqi >= thresholds.aqiWarn || z.pm25 >= thresholds.pm25Warn) {
      const id = `ALT-${z.id}-warn`;
      alerts.push({
        id,
        zoneId: z.id,
        zoneName: z.name,
        category: 'High AQI',
        severity: 'warning',
        parameter: 'CPCB AQI / PM2.5',
        observedValue: `AQI ${z.aqi} · PM2.5 ${z.pm25} µg/m³`,
        thresholdBasis: `CPCB ${cpcb.label} / Warning rule ≥ ${thresholds.aqiWarn} AQI or ${thresholds.pm25Warn} µg/m³`,
        precaution: cpcb.precaution,
        issue: 'Elevated Urban AQI Window',
        explanation: `AQI ${z.aqi} with ${z.windKmh ?? '--'} km/h wind crosses warning rule (${thresholds.aqiWarn} AQI).`,
        timestamp: z.lastUpdated,
        acknowledged: acknowledgedIds.includes(id),
        status: acknowledgedIds.includes(id) ? 'Acknowledged' : 'Active',
        classification: z.classification,
      });
    }

    const s24 = z.series['24h'].temp;
    const minT = Math.min(...s24.filter((v): v is number => v != null));
    const maxT = Math.max(...s24.filter((v): v is number => v != null));
    if (Number.isFinite(minT) && Number.isFinite(maxT) && maxT - minT >= 8.5) {
      const id = `ALT-${z.id}-tempshift`;
      alerts.push({
        id,
        zoneId: z.id,
        zoneName: z.name,
        category: 'Temperature Shift',
        severity: 'info',
        parameter: 'Diurnal Temp Range',
        observedValue: `${(maxT - minT).toFixed(1)}°C swing`,
        thresholdBasis: 'Rule ≥ 8.5°C 24-hour thermal range',
        precaution: 'Expect cooler overnight air that can coincide with slower morning haze clearing.',
        issue: 'Sharp Diurnal Cooling Swing',
        explanation: `${(maxT - minT).toFixed(1)}°C 24-hour temperature swing coincides with stronger overnight surface trapping.`,
        timestamp: z.lastUpdated,
        acknowledged: acknowledgedIds.includes(id),
        status: acknowledgedIds.includes(id) ? 'Acknowledged' : 'Active',
        classification: z.classification,
      });
    }

    if (
      (z.humidity != null && z.humidity >= thresholds.rhInfo) ||
      (z.windKmh != null && z.windKmh <= thresholds.windCalmInfo)
    ) {
      const id = `ALT-${z.id}-anomaly`;
      const highRh = z.humidity != null && z.humidity >= thresholds.rhInfo;
      const reason = highRh
        ? `Relative humidity (${z.humidity}%) is associated with lingering fine mist droplets.`
        : `Calm surface wind (${z.windKmh} km/h) reduces horizontal dispersion.`;
      alerts.push({
        id,
        zoneId: z.id,
        zoneName: z.name,
        category: 'Environmental Anomaly',
        severity: 'info',
        parameter: highRh ? 'Humidity' : 'Wind Speed',
        observedValue: highRh ? `${z.humidity}% RH` : `${z.windKmh} km/h`,
        thresholdBasis: highRh
          ? `RH ≥ ${thresholds.rhInfo}% advisory`
          : `Wind ≤ ${thresholds.windCalmInfo} km/h calm rule`,
        precaution: 'Avoid brisk early-morning commutes through congested corridors when mist lingers.',
        issue: 'Winter Dispersion Advisory',
        explanation: reason,
        timestamp: z.lastUpdated,
        acknowledged: acknowledgedIds.includes(id),
        status: acknowledgedIds.includes(id) ? 'Acknowledged' : 'Active',
        classification: z.classification,
      });
    }
  }

  const weight: Record<EnvironmentalAlert['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  return alerts.sort((a, b) => {
    if (a.acknowledged !== b.acknowledged) return a.acknowledged ? 1 : -1;
    return weight[a.severity] - weight[b.severity];
  });
}

export function getParamLayerColor(
  zone: ZoneData,
  param: MapLayerParam,
): { value: number | null; unit: string; color: string; fillRgba: string } {
  const val =
    param === 'aqi'
      ? zone.aqi
      : param === 'pm25'
        ? zone.pm25
        : param === 'pm10'
          ? zone.pm10
          : param === 'temp'
            ? zone.tempC
            : param === 'humidity'
              ? zone.humidity
              : param === 'wind'
                ? zone.windKmh
                : zone.risk.score;

  const unit =
    param === 'aqi'
      ? 'CPCB AQI'
      : param === 'pm25' || param === 'pm10'
        ? 'µg/m³'
        : param === 'temp'
          ? '°C'
          : param === 'humidity'
            ? '% RH'
            : param === 'wind'
              ? 'km/h'
              : '/100';

  if (val == null) {
    return { value: null, unit, color: '#94A3B8', fillRgba: 'rgba(148, 163, 184, 0.24)' };
  }

  if (param === 'aqi') {
    const cpcb = getCpcbCategory(val);
    const fillMap: Record<CpcbCategoryLabel, string> = {
      Good: 'rgba(34, 197, 94, 0.34)',
      Satisfactory: 'rgba(132, 204, 22, 0.34)',
      Moderate: 'rgba(250, 204, 21, 0.32)',
      Poor: 'rgba(249, 115, 22, 0.38)',
      'Very Poor': 'rgba(239, 68, 68, 0.42)',
      Severe: 'rgba(153, 27, 27, 0.48)',
      Unavailable: 'rgba(148, 163, 184, 0.24)',
    };
    return { value: val, unit, color: cpcb.color, fillRgba: fillMap[cpcb.label] };
  }

  if (param === 'wind') {
    // Low wind = orange/red (stagnant trapping), brisk wind = cyan/green (dispersion)
    if (val >= 14) return { value: val, unit, color: '#22D3EE', fillRgba: 'rgba(34, 211, 238, 0.32)' };
    if (val >= 10) return { value: val, unit, color: '#22C55E', fillRgba: 'rgba(34, 197, 94, 0.3)' };
    if (val >= 7) return { value: val, unit, color: '#FACC15', fillRgba: 'rgba(250, 204, 21, 0.3)' };
    return { value: val, unit, color: '#F97316', fillRgba: 'rgba(249, 115, 22, 0.38)' };
  }

  let ratio = 0.35;
  if (param === 'pm25') ratio = Math.min(1, Math.max(0, (val - 15) / 65));
  if (param === 'pm10') ratio = Math.min(1, Math.max(0, (val - 40) / 110));
  if (param === 'temp') ratio = Math.min(1, Math.max(0, (val - 14) / 12));
  if (param === 'humidity') ratio = Math.min(1, Math.max(0, (val - 55) / 35));
  if (param === 'risk') ratio = Math.min(1, Math.max(0, val / 100));

  if (ratio >= 0.74) return { value: val, unit, color: '#EF4444', fillRgba: 'rgba(239, 68, 68, 0.42)' };
  if (ratio >= 0.52) return { value: val, unit, color: '#F97316', fillRgba: 'rgba(249, 115, 22, 0.36)' };
  if (ratio >= 0.28) return { value: val, unit, color: '#FACC15', fillRgba: 'rgba(250, 204, 21, 0.3)' };
  return { value: val, unit, color: '#22C55E', fillRgba: 'rgba(34, 197, 94, 0.32)' };
}

export function buildHeatmapCollection(
  zones: ZoneData[],
  param: MapLayerParam,
): HeatmapFeatureCollection {
  const anyActual = zones.some((z) => z.classification === 'actual');
  const anyStale = zones.some((z) => z.classification === 'stale');
  return {
    type: 'FeatureCollection',
    parameter: param,
    generatedAt: new Date().toISOString(),
    classification: anyStale ? 'stale' : anyActual ? 'actual' : 'simulated',
    features: zones.map((z) => {
      const style = getParamLayerColor(z, param);
      return {
        type: 'Feature',
        id: z.id,
        properties: {
          zoneId: z.id,
          name: z.name,
          short: z.short,
          corridor: z.corridor,
          param,
          value: style.value,
          unit: style.unit,
          color: style.color,
          fillRgba: style.fillRgba,
          riskScore: z.risk.score,
          riskCategory: z.risk.category,
          aqi: z.aqi,
          pm25: z.pm25,
          pm10: z.pm10,
          tempC: z.tempC,
          humidity: z.humidity,
          windKmh: z.windKmh,
          windDirDeg: z.windDirDeg,
          windDirLabel: z.windDirLabel,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [[...z.polygon, z.polygon[0]]],
        },
      };
    }),
  };
}

export function computeIntelligenceInsights(
  zones: ZoneData[],
): IntelligenceInsight[] {
  const insights: IntelligenceInsight[] = [];
  const validAqi = zones.filter((z) => z.aqi != null);
  if (validAqi.length === 0) {
    return [
      {
        id: 'INS-insufficient',
        type: 'attention',
        title: 'Insufficient Active Readings',
        summary: 'Environmental telemetry is currently unavailable across monitored zones.',
        basis: 'Data completeness check',
      },
    ];
  }

  const sortedByAqi = [...validAqi].sort((a, b) => (b.aqi || 0) - (a.aqi || 0));
  const hotspot = sortedByAqi[0];
  const cleanest = sortedByAqi[sortedByAqi.length - 1];

  insights.push({
    id: 'INS-hotspot',
    type: 'hotspot',
    zoneId: hotspot.id,
    title: `Highest Pollution Hotspot: ${hotspot.name}`,
    summary: `${hotspot.name} (${hotspot.id}) records the highest monitored AQI at ${hotspot.aqi} (CPCB ${getCpcbCategory(hotspot.aqi).label}), with PM2.5 at ${hotspot.pm25 ?? 'N/A'} µg/m³.`,
    basis: `Cross-zone comparison across ${validAqi.length} zones`,
  });

  if (hotspot.id !== cleanest.id && hotspot.aqi != null && cleanest.aqi != null) {
    const diff = hotspot.aqi - cleanest.aqi;
    insights.push({
      id: 'INS-compare',
      type: 'comparison',
      zoneId: cleanest.id,
      title: `${cleanest.name} Shows Cleaner Air Than ${hotspot.short}`,
      summary: `${cleanest.name} (${cleanest.aqi} AQI) is ${diff} AQI points lower than ${hotspot.name} (${hotspot.aqi} AQI).`,
      basis: 'Observed spatial difference (not causal attribution)',
    });
  }

  for (const z of zones) {
    const seq = z.series['24h'].aqi.filter((v): v is number => v != null);
    if (seq.length >= 2) {
      const delta = seq[seq.length - 1] - seq[0];
      if (delta >= 12) {
        insights.push({
          id: `INS-trend-${z.id}`,
          type: 'trend',
          zoneId: z.id,
          title: `Rising AQI Trend in ${z.short} Bengaluru`,
          summary: `Air quality in ${z.name} has deteriorated by +${delta} AQI points compared with its earlier 24-hour baseline.`,
          basis: `24-hour reading change (${seq[0]} → ${seq[seq.length - 1]} AQI)`,
        });
        break;
      }
    }
  }

  const calmZones = zones.filter((z) => z.windKmh != null && z.windKmh <= 9);
  if (calmZones.length > 0) {
    const names = calmZones.map((z) => z.short).join(', ');
    insights.push({
      id: 'INS-weather-calm',
      type: 'weather',
      zoneId: calmZones[0].id,
      title: `Calm Winds Coincide With Elevated Dust in ${names}`,
      summary: `Low surface winds (≤9 km/h) coincide with elevated particulate levels in ${names}. This reflects observed correlation rather than proven sole causation.`,
      basis: `Measured wind speed vs particulate readings`,
    });
  }

  const highPm = zones.find((z) => z.pm25 != null && z.pm25 >= 55);
  if (highPm) {
    insights.push({
      id: 'INS-attention-pm25',
      type: 'attention',
      zoneId: highPm.id,
      title: `${highPm.name} Requires Closer Monitoring`,
      summary: `PM2.5 is measured at ${highPm.pm25} µg/m³ in ${highPm.corridor}, warranting closer watch for sensitive residents.`,
      basis: `Zone PM2.5 threshold observation`,
    });
  }

  return insights;
}

export function buildCitySummary(zones: ZoneData[]): EnvironmentOverviewPayload['citySummary'] {
  const validAqi = zones.filter((z) => z.aqi != null);
  const validPm25 = zones.filter((z) => z.pm25 != null);
  const validPm10 = zones.filter((z) => z.pm10 != null);
  const validTemp = zones.filter((z) => z.tempC != null);
  const validRh = zones.filter((z) => z.humidity != null);
  const validWind = zones.filter((z) => z.windKmh != null);

  const avg = (arr: ZoneData[], pick: (z: ZoneData) => number | null) =>
    arr.length ? arr.reduce((s, z) => s + (pick(z) || 0), 0) / arr.length : null;

  const overallAqi = validAqi.length ? Math.round(avg(validAqi, (z) => z.aqi) as number) : null;
  const avgPm25 = validPm25.length ? Math.round(avg(validPm25, (z) => z.pm25) as number) : null;
  const avgPm10 = validPm10.length ? Math.round(avg(validPm10, (z) => z.pm10) as number) : null;
  const avgTempC = validTemp.length ? Number((avg(validTemp, (z) => z.tempC) as number).toFixed(1)) : null;
  const avgHumidity = validRh.length ? Math.round(avg(validRh, (z) => z.humidity) as number) : null;
  const avgWindKmh = validWind.length ? Math.round(avg(validWind, (z) => z.windKmh) as number) : null;

  const sortedByAqi = [...validAqi].sort((a, b) => (b.aqi || 0) - (a.aqi || 0));
  const hotspot = sortedByAqi[0] || zones[0];
  const cleanest = sortedByAqi[sortedByAqi.length - 1] || zones[0];
  const cpcb = getCpcbCategory(overallAqi);

  let headlineSummary = 'Insufficient active observations across Bengaluru monitoring zones.';
  if (validAqi.length > 0 && hotspot && cleanest) {
    headlineSummary = `${hotspot.name} shows the highest AQI (${hotspot.aqi} · ${getCpcbCategory(hotspot.aqi).label}), while ${cleanest.name} records the cleanest monitored air (${cleanest.aqi} · ${getCpcbCategory(cleanest.aqi).label}).`;
  }

  return {
    overallAqi,
    avgPm25,
    avgPm10,
    avgWindKmh,
    aqiCategory: cpcb.label,
    cpcbCategory: cpcb.label,
    avgTempC,
    avgHumidity,
    dominantCondition: hotspot?.weatherCondition || 'Cool Winter Conditions',
    headlineSummary,
    hotspotZoneId: hotspot?.id || 'BLR-001',
    hotspotZoneName: hotspot?.name || 'Central Bengaluru',
    cleanestZoneId: cleanest?.id || 'BLR-004',
    cleanestZoneName: cleanest?.name || 'North Bengaluru',
  };
}

export function buildOverviewPayload(
  zones: ZoneData[],
  mode: DataMode,
  thresholds: AlertThresholdConfig,
  acknowledgedIds: string[],
  simulation: ScenarioSimulation,
  meta?: { isStale?: boolean; fallbackReason?: string },
): EnvironmentOverviewPayload {
  const effectiveZones = applyScenarioSimulation(zones, simulation);
  const alerts = evaluateAlerts(effectiveZones, thresholds, acknowledgedIds);
  const insights = computeIntelligenceInsights(effectiveZones);
  const isStale = Boolean(meta?.isStale);
  const isDemo = (mode === 'demo' && !isStale) || simulation.enabled;
  const classification: DataClassification = simulation.enabled
    ? 'simulated'
    : isStale
      ? 'stale'
      : mode === 'live'
        ? 'actual'
        : 'simulated';

  const provenance: DataProvenance = {
    mode,
    classification,
    source: isStale
      ? 'Last Known Live Reading (Open-Meteo — Stale)'
      : mode === 'live'
        ? 'Open-Meteo Weather & Air Quality API'
        : 'Illustrative Demonstration Dataset (DEMO DATA)',
    isDemoData: isDemo,
    isStale,
    fallbackReason: meta?.fallbackReason,
    generatedAt: new Date().toISOString(),
    freshnessLabel: effectiveZones[0]?.lastUpdated || DEMO_TIMESTAMP,
    pipelineStages: [
      'Collection',
      'Validation',
      'Normalization',
      'CPCB Classification',
      'Zone Association',
      'Risk Engine',
      'Rule Alerts',
    ],
  };

  return {
    system: 'WINTERVERSE',
    module: 'WINTER-AIR',
    city: 'Bengaluru, Karnataka',
    provenance,
    citySummary: buildCitySummary(effectiveZones),
    zones: effectiveZones,
    alerts,
    insights,
    thresholds,
    simulationApplied: simulation,
  };
}

export function buildWinterTwinPayload(
  overview: EnvironmentOverviewPayload,
  param: MapLayerParam = 'aqi',
): WinterTwinPayload {
  return {
    contractVersion: 'winter-twin-v1.0',
    system: 'WINTERVERSE',
    subsystem: 'WINTER-AIR-P1',
    city: 'Bengaluru',
    crs: 'WGS84 (EPSG:4326)',
    provenance: overview.provenance,
    simulationOverlay: overview.simulationApplied,
    zones: overview.zones.map((z) => ({
      zoneId: z.id,
      zoneName: z.name,
      centroid: z.centroid,
      observations: z.observations,
      risk: z.risk,
    })),
    alerts: overview.alerts,
    insights: overview.insights,
    heatmap: buildHeatmapCollection(overview.zones, param),
  };
}

export function resolveVisualWeatherCondition(
  zone: ZoneData,
  override: WeatherVisualState,
): Exclude<WeatherVisualState, 'auto'> {
  if (override !== 'auto') return override;
  if (zone.weatherIcon === 'storm') return 'thunderstorm';
  if (zone.weatherIcon === 'rain') return 'rain';
  if (zone.weatherIcon === 'mist') return 'fog';
  if (zone.aqi != null && zone.aqi >= 151) return 'haze';
  if (zone.weatherIcon === 'cloud') return 'cloudy';
  return 'clear';
}
