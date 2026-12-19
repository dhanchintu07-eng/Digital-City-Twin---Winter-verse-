import {
  buildDemoZones,
  buildHeatmapCollection,
  buildOverviewPayload,
  buildWinterTwinPayload,
  DEFAULT_THRESHOLDS,
  degToCompass,
  hydrateZoneObservations,
} from '../src/data/demoDataset.ts';
import type {
  AlertThresholdConfig,
  DataMode,
  EnvironmentOverviewPayload,
  HeatmapFeatureCollection,
  MapLayerParam,
  ScenarioSimulation,
  ZoneData,
} from '../src/types/environment.ts';

interface LiveCacheEntry {
  fetchedAtMs: number;
  zones: ZoneData[];
}

const LIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10-minute gentle cache to respect upstream quotas

class EnvironmentalPipelineEngine {
  private demoZones: ZoneData[] = buildDemoZones();
  private liveCache: LiveCacheEntry | null = null;
  private liveFetchPromise: Promise<{
    zones: ZoneData[];
    mode: DataMode;
    fallbackReason?: string;
    isStale?: boolean;
  }> | null = null;
  private thresholds: AlertThresholdConfig = { ...DEFAULT_THRESHOLDS };
  private acknowledgedIds: Set<string> = new Set(['ALT-BLR-005-tempshift']);

  private wmoToCondition(code: number | null, humidity: number | null): {
    label: string;
    icon: ZoneData['weatherIcon'];
  } {
    if (code == null) return { label: 'Atmospheric Telemetry', icon: 'cloud' };
    if (code >= 95) return { label: 'Thunderstorm Cells', icon: 'storm' };
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
      return { label: 'Rain & Washout', icon: 'rain' };
    }
    if (code === 45 || code === 48 || (humidity != null && humidity >= 85)) {
      return { label: 'Morning Mist / Fog', icon: 'mist' };
    }
    if (code === 0 || code === 1) return { label: 'Clear Winter Sky', icon: 'sun' };
    return { label: 'Partly Cloudy', icon: 'cloud' };
  }

  public async acquireLiveOpenMeteo(): Promise<{
    zones: ZoneData[];
    mode: DataMode;
    fallbackReason?: string;
    isStale?: boolean;
  }> {
    if (this.liveCache && Date.now() - this.liveCache.fetchedAtMs < LIVE_CACHE_TTL_MS) {
      return { zones: this.liveCache.zones, mode: 'live' };
    }

    if (this.liveFetchPromise) {
      return this.liveFetchPromise;
    }

    this.liveFetchPromise = this.fetchOpenMeteoFresh().finally(() => {
      this.liveFetchPromise = null;
    });
    return this.liveFetchPromise;
  }

  private async fetchOpenMeteoFresh(): Promise<{
    zones: ZoneData[];
    mode: DataMode;
    fallbackReason?: string;
    isStale?: boolean;
  }> {
    try {
      const lats = this.demoZones.map((z) => z.centroid.lat.toFixed(4)).join(',');
      const lons = this.demoZones.map((z) => z.centroid.lon.toFixed(4)).join(',');

      const wxUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation,weather_code,visibility` +
        `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation_probability,cloud_cover,weather_code` +
        `&daily=temperature_2m_min,temperature_2m_max,precipitation_probability_max,weather_code` +
        `&forecast_days=5&timezone=Asia%2FKolkata`;

      const aqUrl =
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}` +
        `&current=us_aqi,pm2_5,pm10` +
        `&hourly=us_aqi,pm2_5,pm10` +
        `&forecast_days=1&timezone=Asia%2FKolkata`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const [wxRes, aqRes] = await Promise.all([
        fetch(wxUrl, { signal: controller.signal }),
        fetch(aqUrl, { signal: controller.signal }),
      ]);
      clearTimeout(timeout);

      if (!wxRes.ok || !aqRes.ok) {
        throw new Error(`Open-Meteo HTTP ${wxRes.status}/${aqRes.status}`);
      }

      const wxJson = (await wxRes.json()) as unknown;
      const aqJson = (await aqRes.json()) as unknown;
      const wxList = Array.isArray(wxJson) ? wxJson : [wxJson];
      const aqList = Array.isArray(aqJson) ? aqJson : [aqJson];

      const hourSlots8 = [0, 3, 6, 9, 12, 15, 18, 21];
      const hourSlots6 = [0, 4, 8, 12, 16, 20];
      const nowIso = new Date().toISOString();

      const merged = this.demoZones.map((base, idx) => {
        const wx = wxList[idx] as Record<string, any> | undefined;
        const aq = aqList[idx] as Record<string, any> | undefined;
        if (!wx || !aq) return base;

        const curWx = wx.current || {};
        const curAq = aq.current || {};
        const tempC = curWx.temperature_2m != null ? Number(curWx.temperature_2m) : null;
        const humidity =
          curWx.relative_humidity_2m != null ? Math.round(Number(curWx.relative_humidity_2m)) : null;
        const windKmh =
          curWx.wind_speed_10m != null ? Math.round(Number(curWx.wind_speed_10m)) : null;
        const windDirDeg =
          curWx.wind_direction_10m != null ? Math.round(Number(curWx.wind_direction_10m)) : null;
        const cloudCoverPct =
          curWx.cloud_cover != null ? Math.round(Number(curWx.cloud_cover)) : null;
        const precipMm =
          curWx.precipitation != null ? Number(curWx.precipitation) : null;
        const visibilityKm =
          curWx.visibility != null && Number.isFinite(Number(curWx.visibility))
            ? Number((Number(curWx.visibility) / 1000).toFixed(1))
            : null;
        const aqi = curAq.us_aqi != null ? Math.round(Number(curAq.us_aqi)) : null;
        const pm25 = curAq.pm2_5 != null ? Math.round(Number(curAq.pm2_5)) : null;
        const pm10 = curAq.pm10 != null ? Math.round(Number(curAq.pm10)) : null;
        const wxMeta = this.wmoToCondition(
          curWx.weather_code != null ? Number(curWx.weather_code) : null,
          humidity,
        );

        const hourlyWind = Array.isArray(wx.hourly?.wind_speed_10m)
          ? hourSlots8.map((h) => {
              const spd = wx.hourly.wind_speed_10m[h];
              const dir = wx.hourly.wind_direction_10m?.[h] ?? windDirDeg;
              return {
                hour: `${String(h).padStart(2, '0')}:00`,
                speedKmh: spd != null ? Math.round(Number(spd)) : null,
                dirDeg: dir != null ? Math.round(Number(dir)) : null,
                dirLabel: degToCompass(dir != null ? Number(dir) : null),
              };
            })
          : base.hourlyWind;

        const hourlyForecast = Array.isArray(wx.hourly?.temperature_2m)
          ? [6, 9, 12, 15, 18, 21].map((h) => {
              const rhVal = wx.hourly.relative_humidity_2m?.[h] ?? null;
              const codeVal = wx.hourly.weather_code?.[h] ?? null;
              const cond = this.wmoToCondition(
                codeVal != null ? Number(codeVal) : null,
                rhVal != null ? Number(rhVal) : null,
              );
              return {
                time: `${String(h).padStart(2, '0')}:00`,
                tempC:
                  wx.hourly.temperature_2m?.[h] != null
                    ? Number(Number(wx.hourly.temperature_2m[h]).toFixed(1))
                    : null,
                humidity: rhVal != null ? Math.round(Number(rhVal)) : null,
                windKmh:
                  wx.hourly.wind_speed_10m?.[h] != null
                    ? Math.round(Number(wx.hourly.wind_speed_10m[h]))
                    : null,
                precipProb:
                  wx.hourly.precipitation_probability?.[h] != null
                    ? Math.round(Number(wx.hourly.precipitation_probability[h]))
                    : null,
                cloudCover:
                  wx.hourly.cloud_cover?.[h] != null
                    ? Math.round(Number(wx.hourly.cloud_cover[h]))
                    : null,
                condition: cond.label,
                icon: cond.icon,
              };
            })
          : base.hourlyForecast;

        const dayNames = ['Today', 'Day 2', 'Day 3', 'Day 4', 'Day 5'];
        const dailyForecast = Array.isArray(wx.daily?.temperature_2m_max)
          ? wx.daily.temperature_2m_max.slice(0, 5).map((maxT: number, i: number) => {
              const cond = this.wmoToCondition(
                wx.daily.weather_code?.[i] != null ? Number(wx.daily.weather_code[i]) : null,
                null,
              );
              return {
                day: dayNames[i] || `Day ${i + 1}`,
                minTempC: Number(Number(wx.daily.temperature_2m_min?.[i] ?? 15).toFixed(1)),
                maxTempC: Number(Number(maxT).toFixed(1)),
                precipProb:
                  wx.daily.precipitation_probability_max?.[i] != null
                    ? Math.round(Number(wx.daily.precipitation_probability_max[i]))
                    : null,
                condition: cond.label,
                icon: cond.icon,
              };
            })
          : base.dailyForecast;

        const nextSeries24h = {
          ...base.series['24h'],
          aqi: Array.isArray(aq.hourly?.us_aqi)
            ? hourSlots6.map((h) => (aq.hourly.us_aqi[h] != null ? Math.round(Number(aq.hourly.us_aqi[h])) : null))
            : base.series['24h'].aqi,
          pm25: Array.isArray(aq.hourly?.pm2_5)
            ? hourSlots6.map((h) => (aq.hourly.pm2_5[h] != null ? Math.round(Number(aq.hourly.pm2_5[h])) : null))
            : base.series['24h'].pm25,
          pm10: Array.isArray(aq.hourly?.pm10)
            ? hourSlots6.map((h) => (aq.hourly.pm10[h] != null ? Math.round(Number(aq.hourly.pm10[h])) : null))
            : base.series['24h'].pm10,
          temp: Array.isArray(wx.hourly?.temperature_2m)
            ? hourSlots6.map((h) =>
                wx.hourly.temperature_2m[h] != null
                  ? Number(Number(wx.hourly.temperature_2m[h]).toFixed(1))
                  : null,
              )
            : base.series['24h'].temp,
          humidity: Array.isArray(wx.hourly?.relative_humidity_2m)
            ? hourSlots6.map((h) =>
                wx.hourly.relative_humidity_2m[h] != null
                  ? Math.round(Number(wx.hourly.relative_humidity_2m[h]))
                  : null,
              )
            : base.series['24h'].humidity,
          wind: Array.isArray(wx.hourly?.wind_speed_10m)
            ? hourSlots6.map((h) =>
                wx.hourly.wind_speed_10m[h] != null
                  ? Math.round(Number(wx.hourly.wind_speed_10m[h]))
                  : null,
              )
            : base.series['24h'].wind,
          windDir: Array.isArray(wx.hourly?.wind_direction_10m)
            ? hourSlots6.map((h) =>
                wx.hourly.wind_direction_10m[h] != null
                  ? Math.round(Number(wx.hourly.wind_direction_10m[h]))
                  : null,
              )
            : base.series['24h'].windDir,
          isSimulated: false,
        };

        return hydrateZoneObservations({
          ...base,
          aqi,
          pm25,
          pm10,
          tempC,
          humidity,
          windKmh,
          windDirDeg,
          cloudCoverPct,
          precipMm,
          precipProbPct: hourlyForecast[0]?.precipProb ?? null,
          visibilityKm,
          weatherCondition: wxMeta.label,
          weatherIcon: wxMeta.icon,
          lastUpdated: nowIso,
          dataSource: 'Open-Meteo Weather & Air Quality API',
          classification: 'actual',
          hourlyWind,
          hourlyForecast,
          dailyForecast,
          series: {
            ...base.series,
            '24h': nextSeries24h,
          },
        });
      });

      this.liveCache = { fetchedAtMs: Date.now(), zones: merged };
      return { zones: merged, mode: 'live' };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Open-Meteo unreachable';
      if (this.liveCache) {
        const staleZones = this.liveCache.zones.map((z) => ({
          ...z,
          classification: 'stale' as const,
          dataStatus: 'stale' as const,
        }));
        return {
          zones: staleZones,
          mode: 'live',
          fallbackReason: `Upstream refresh failed (${reason}) — displaying last retrieved reading as stale`,
          isStale: true,
        };
      }
      return {
        zones: this.demoZones,
        mode: 'demo',
        fallbackReason: `Live provider unreachable (${reason}) — showing labeled DEMO DATA`,
        isStale: false,
      };
    }
  }

  public async getEnvironment(opts: {
    mode?: DataMode;
    simulation?: ScenarioSimulation;
  }): Promise<EnvironmentOverviewPayload & { fallbackReason?: string }> {
    const requestedMode = opts.mode || 'demo';
    const sim: ScenarioSimulation = opts.simulation || {
      enabled: false,
      aqiDelta: 0,
      windKmhOverride: null,
    };

    if (requestedMode === 'live') {
      const liveResult = (await this.acquireLiveOpenMeteo()) as {
        zones: ZoneData[];
        mode: DataMode;
        fallbackReason?: string;
        isStale?: boolean;
      };
      const payload = buildOverviewPayload(
        liveResult.zones,
        liveResult.mode,
        this.thresholds,
        Array.from(this.acknowledgedIds),
        sim,
        {
          isStale: liveResult.isStale,
          fallbackReason: liveResult.fallbackReason,
        },
      );
      return liveResult.fallbackReason
        ? { ...payload, fallbackReason: liveResult.fallbackReason }
        : payload;
    }

    return buildOverviewPayload(
      this.demoZones,
      'demo',
      this.thresholds,
      Array.from(this.acknowledgedIds),
      sim,
    );
  }

  public async getHeatmap(opts: {
    mode?: DataMode;
    param?: MapLayerParam;
    simulation?: ScenarioSimulation;
  }): Promise<HeatmapFeatureCollection> {
    const env = await this.getEnvironment(opts);
    return buildHeatmapCollection(env.zones, opts.param || 'aqi');
  }

  public async getWinterTwin(opts: {
    mode?: DataMode;
    param?: MapLayerParam;
    simulation?: ScenarioSimulation;
  }) {
    const env = await this.getEnvironment(opts);
    return buildWinterTwinPayload(env, opts.param || 'aqi');
  }

  public acknowledgeAlert(alertId: string): { alertId: string; acknowledged: boolean; timestamp: string } {
    this.acknowledgedIds.add(alertId);
    return {
      alertId,
      acknowledged: true,
      timestamp: new Date().toISOString(),
    };
  }

  public updateThresholds(next: Partial<AlertThresholdConfig>): AlertThresholdConfig {
    this.thresholds = {
      ...this.thresholds,
      ...next,
    };
    return this.thresholds;
  }

  public getHealth() {
    return {
      service: 'WINTER-AIR Environmental Intelligence Pipeline',
      status: 'healthy',
      timestamp: new Date().toISOString(),
      awsReadyArchitecture: ['API Gateway', 'Python Lambda', 'DynamoDB', 'S3', 'CloudWatch'],
      localRuntime: 'Express + Vite Full-Stack Node Runtime',
      openMeteoCacheActive: Boolean(this.liveCache),
      zoneCount: this.demoZones.length,
    };
  }
}

export const envPipeline = new EnvironmentalPipelineEngine();
