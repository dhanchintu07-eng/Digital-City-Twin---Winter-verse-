export type ViewId =
  | 'overview'
  | 'map'
  | 'risk'
  | 'weather'
  | 'analytics'
  | 'zones'
  | 'alerts'
  | 'reports'
  | 'settings';

export type MapLayerParam =
  | 'aqi'
  | 'pm25'
  | 'pm10'
  | 'temp'
  | 'humidity'
  | 'wind'
  | 'risk';

export type TimeRange = '24h' | '7d' | '30d';

export type DataMode = 'live' | 'demo';

export type DataClassification = 'actual' | 'simulated' | 'stale';

export type WeatherVisualState =
  | 'auto'
  | 'clear'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'thunderstorm'
  | 'haze';

export type MotionLevel = 'full' | 'subtle' | 'reduced';

export type CpcbCategoryLabel =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe'
  | 'Unavailable';

export interface CpcbBandInfo {
  label: CpcbCategoryLabel;
  color: string;
  range: string;
  precaution: string;
}

export interface ZoneStationAnchor {
  name: string;
  lat: number;
  lon: number;
  note: string;
}

export interface HourlyWindVector {
  hour: string;
  speedKmh: number | null;
  dirDeg: number | null;
  dirLabel: string;
}

export interface HourlyForecastItem {
  time: string;
  tempC: number | null;
  humidity: number | null;
  windKmh: number | null;
  precipProb: number | null;
  cloudCover: number | null;
  condition: string;
  icon: 'sun' | 'cloud' | 'mist' | 'rain' | 'storm';
}

export interface DailyForecastItem {
  day: string;
  minTempC: number;
  maxTempC: number;
  precipProb: number | null;
  condition: string;
  icon: 'sun' | 'cloud' | 'mist' | 'rain' | 'storm';
}

export interface ZoneSeriesWindow {
  labels: string[];
  peakIdx: number;
  aqi: Array<number | null>;
  pm25: Array<number | null>;
  pm10: Array<number | null>;
  temp: Array<number | null>;
  humidity: Array<number | null>;
  wind: Array<number | null>;
  windDir: Array<number | null>;
  isSimulated: boolean;
}

export interface RiskFactorContribution {
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface RiskBreakdown {
  score: number | null;
  category: 'Low' | 'Moderate' | 'High' | 'Very High' | 'Insufficient data';
  color: string;
  completenessPct: number;
  confidence: 'High' | 'Moderate' | 'Insufficient';
  topDriver: string;
  explanation: string;
  isOfficialStandard: false;
  factors: RiskFactorContribution[];
}

export interface ObservationField<T> {
  value: T | null;
  unit: string;
  timestamp: string;
  zoneId: string;
  source: string;
  status: 'valid' | 'missing' | 'stale';
  classification: DataClassification;
}

export interface ZoneData {
  id: 'BLR-001' | 'BLR-002' | 'BLR-003' | 'BLR-004' | 'BLR-005';
  name: string;
  short: string;
  corridor: string;
  centroid: { lat: number; lon: number };
  polygon: Array<[number, number]>;
  anchorLocations: ZoneStationAnchor[];
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  tempC: number | null;
  humidity: number | null;
  windKmh: number | null;
  windDirDeg: number | null;
  windDirLabel: string;
  cloudCoverPct: number | null;
  precipMm: number | null;
  precipProbPct: number | null;
  visibilityKm: number | null;
  weatherCondition: string;
  weatherIcon: 'sun' | 'cloud' | 'mist' | 'rain' | 'storm';
  lastUpdated: string;
  dataSource: string;
  dataStatus: 'ok' | 'partial' | 'missing' | 'stale';
  classification: DataClassification;
  hourlyWind: HourlyWindVector[];
  hourlyForecast: HourlyForecastItem[];
  dailyForecast: DailyForecastItem[];
  series: Record<TimeRange, ZoneSeriesWindow>;
  risk: RiskBreakdown;
  observations: {
    aqi: ObservationField<number>;
    pm25: ObservationField<number>;
    pm10: ObservationField<number>;
    temperature: ObservationField<number>;
    humidity: ObservationField<number>;
    windSpeed: ObservationField<number>;
    visibility: ObservationField<number>;
  };
}

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type AlertCategory =
  | 'High AQI'
  | 'Elevated Particulate Matter'
  | 'Temperature Shift'
  | 'Environmental Anomaly'
  | 'Data Source Status';

export interface EnvironmentalAlert {
  id: string;
  zoneId: string;
  zoneName: string;
  category: AlertCategory;
  severity: AlertSeverity;
  parameter: string;
  observedValue: string;
  thresholdBasis: string;
  precaution: string;
  issue: string;
  explanation: string;
  timestamp: string;
  status: 'Active' | 'Acknowledged';
  acknowledged: boolean;
  classification: DataClassification;
}

export interface AlertThresholdConfig {
  aqiWarn: number;
  aqiCrit: number;
  pm25Warn: number;
  pm25Crit: number;
  rhInfo: number;
  windCalmInfo: number;
}

export interface DataProvenance {
  mode: DataMode;
  classification: DataClassification;
  source: string;
  isDemoData: boolean;
  isStale: boolean;
  fallbackReason?: string;
  generatedAt: string;
  freshnessLabel: string;
  pipelineStages: string[];
}

export interface ScenarioSimulation {
  enabled: boolean;
  aqiDelta: number;
  windKmhOverride: number | null;
}

export interface IntelligenceInsight {
  id: string;
  type: 'hotspot' | 'trend' | 'comparison' | 'weather' | 'attention';
  title: string;
  summary: string;
  basis: string;
  zoneId?: ZoneData['id'];
}

export interface EnvironmentOverviewPayload {
  system: 'WINTERVERSE';
  module: 'WINTER-AIR';
  city: 'Bengaluru, Karnataka';
  provenance: DataProvenance;
  citySummary: {
    overallAqi: number | null;
    avgPm25: number | null;
    avgPm10: number | null;
    avgWindKmh: number | null;
    aqiCategory: string;
    cpcbCategory: CpcbCategoryLabel;
    avgTempC: number | null;
    avgHumidity: number | null;
    dominantCondition: string;
    headlineSummary: string;
    hotspotZoneId: string;
    hotspotZoneName: string;
    cleanestZoneId: string;
    cleanestZoneName: string;
  };
  zones: ZoneData[];
  alerts: EnvironmentalAlert[];
  insights: IntelligenceInsight[];
  thresholds: AlertThresholdConfig;
  simulationApplied: ScenarioSimulation;
}

export interface HeatmapFeatureCollection {
  type: 'FeatureCollection';
  parameter: MapLayerParam;
  generatedAt: string;
  classification: DataClassification;
  features: Array<{
    type: 'Feature';
    id: string;
    properties: {
      zoneId: string;
      name: string;
      short: string;
      corridor: string;
      param: MapLayerParam;
      value: number | null;
      unit: string;
      color: string;
      fillRgba: string;
      riskScore: number | null;
      riskCategory: string;
      aqi: number | null;
      pm25: number | null;
      pm10: number | null;
      tempC: number | null;
      humidity: number | null;
      windKmh: number | null;
      windDirDeg: number | null;
      windDirLabel: string;
    };
    geometry: {
      type: 'Polygon';
      coordinates: Array<Array<[number, number]>>;
    };
  }>;
}

export interface WinterTwinPayload {
  contractVersion: 'winter-twin-v1.0';
  system: 'WINTERVERSE';
  subsystem: 'WINTER-AIR-P1';
  city: 'Bengaluru';
  crs: 'WGS84 (EPSG:4326)';
  provenance: DataProvenance;
  simulationOverlay: ScenarioSimulation;
  zones: Array<{
    zoneId: string;
    zoneName: string;
    centroid: { lat: number; lon: number };
    observations: ZoneData['observations'];
    risk: RiskBreakdown;
  }>;
  alerts: EnvironmentalAlert[];
  insights: IntelligenceInsight[];
  heatmap: HeatmapFeatureCollection;
}

export interface AssistantResponse {
  answer: string;
  engine: 'gemini-helium' | 'dataset-query';
  classification: DataClassification;
  source: string;
  note?: string;
  timestamp: string;
}
