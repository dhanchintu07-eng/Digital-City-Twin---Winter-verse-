import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { envPipeline } from './server/envEngine.ts';
import { runWinterIntelligenceQuery } from './server/assistantEngine.ts';
import type { DataMode, MapLayerParam, ScenarioSimulation, TimeRange } from './src/types/environment.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));

function parseSimulation(query: Record<string, unknown>): ScenarioSimulation {
  const enabled = query.simEnabled === 'true' || query.simEnabled === '1';
  const aqiDelta = Number.isFinite(Number(query.simAqiDelta)) ? Number(query.simAqiDelta) : 0;
  const rawWind = query.simWindKmh;
  const windKmhOverride =
    rawWind !== undefined && rawWind !== '' && Number.isFinite(Number(rawWind))
      ? Number(rawWind)
      : null;
  return { enabled, aqiDelta, windKmhOverride };
}

function parseMode(query: Record<string, unknown>): DataMode {
  return query.mode === 'live' ? 'live' : 'demo';
}

function parseLayerParam(val: unknown): MapLayerParam {
  const valid: MapLayerParam[] = ['aqi', 'pm25', 'pm10', 'temp', 'humidity', 'wind', 'risk'];
  return valid.includes(val as MapLayerParam) ? (val as MapLayerParam) : 'aqi';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong');
  app.use(express.json());

  app.use('/api/environment', (req, res, next) => {
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'private, max-age=15, stale-while-revalidate=60');
    } else {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  /* ── API Routes: WINTER-AIR Environmental Intelligence REST Contract ── */
  app.get('/api/environment/health', (_req, res) => {
    res.json(envPipeline.getHealth());
  });

  app.get('/api/environment', async (req, res) => {
    try {
      const payload = await envPipeline.getEnvironment({
        mode: parseMode(req.query),
        simulation: parseSimulation(req.query),
      });
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: 'Failed to assemble environmental overview',
        detail: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  });

  app.get('/api/environment/zones', async (req, res) => {
    const env = await envPipeline.getEnvironment({
      mode: parseMode(req.query),
      simulation: parseSimulation(req.query),
    });
    res.json({
      provenance: env.provenance,
      citySummary: env.citySummary,
      zones: env.zones,
    });
  });

  app.get('/api/environment/zones/:zoneId', async (req, res) => {
    const zoneId = String(req.params.zoneId || '').toUpperCase();
    const env = await envPipeline.getEnvironment({
      mode: parseMode(req.query),
      simulation: parseSimulation(req.query),
    });
    const zone = env.zones.find((z) => z.id === zoneId);
    if (!zone) {
      res.status(404).json({
        error: 'Zone not found',
        zoneId,
        supportedZones: env.zones.map((z) => z.id),
      });
      return;
    }
    res.json({
      provenance: env.provenance,
      zone,
      alerts: env.alerts.filter((a) => a.zoneId === zoneId),
    });
  });

  app.get('/api/environment/history', async (req, res) => {
    const zoneId = String(req.query.zoneId || 'BLR-001').toUpperCase();
    const rawRange = String(req.query.range || '24h');
    const range: TimeRange = rawRange === '7d' || rawRange === '30d' ? rawRange : '24h';
    const env = await envPipeline.getEnvironment({
      mode: parseMode(req.query),
      simulation: parseSimulation(req.query),
    });
    const zone = env.zones.find((z) => z.id === zoneId) || env.zones[0];
    const windowData = zone.series[range];
    res.json({
      provenance: env.provenance,
      zoneId: zone.id,
      zoneName: zone.name,
      range,
      isSimulatedHistoricalDataset: windowData.isSimulated,
      series: windowData,
    });
  });

  app.get('/api/environment/alerts', async (req, res) => {
    const severity = String(req.query.severity || 'all');
    const env = await envPipeline.getEnvironment({
      mode: parseMode(req.query),
      simulation: parseSimulation(req.query),
    });
    let filtered = env.alerts;
    if (severity === 'acknowledged') {
      filtered = env.alerts.filter((a) => a.acknowledged);
    } else if (severity === 'critical' || severity === 'warning' || severity === 'info') {
      filtered = env.alerts.filter((a) => !a.acknowledged && a.severity === severity);
    }
    res.json({
      provenance: env.provenance,
      thresholds: env.thresholds,
      totalCount: env.alerts.length,
      activeCount: env.alerts.filter((a) => !a.acknowledged).length,
      alerts: filtered,
    });
  });

  app.post('/api/environment/alerts/:alertId/acknowledge', (req, res) => {
    const alertId = String(req.params.alertId || '').trim();
    if (!alertId) {
      res.status(400).json({ error: 'Missing alertId' });
      return;
    }
    res.json(envPipeline.acknowledgeAlert(alertId));
  });

  app.post('/api/environment/thresholds', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const updated = envPipeline.updateThresholds({
      aqiWarn: Number.isFinite(Number(body.aqiWarn)) ? Number(body.aqiWarn) : undefined,
      aqiCrit: Number.isFinite(Number(body.aqiCrit)) ? Number(body.aqiCrit) : undefined,
      pm25Warn: Number.isFinite(Number(body.pm25Warn)) ? Number(body.pm25Warn) : undefined,
      pm25Crit: Number.isFinite(Number(body.pm25Crit)) ? Number(body.pm25Crit) : undefined,
    });
    res.json({ thresholds: updated });
  });

  app.get('/api/environment/heatmap', async (req, res) => {
    const heatmap = await envPipeline.getHeatmap({
      mode: parseMode(req.query),
      param: parseLayerParam(req.query.param),
      simulation: parseSimulation(req.query),
    });
    res.json(heatmap);
  });

  app.get('/api/environment/winter-twin', async (req, res) => {
    const twin = await envPipeline.getWinterTwin({
      mode: parseMode(req.query),
      param: parseLayerParam(req.query.param),
      simulation: parseSimulation(req.query),
    });
    res.json(twin);
  });

  app.get('/api/environment/insights', async (req, res) => {
    const env = await envPipeline.getEnvironment({
      mode: parseMode(req.query),
      simulation: parseSimulation(req.query),
    });
    res.json({
      provenance: env.provenance,
      citySummary: env.citySummary,
      insights: env.insights,
    });
  });

  app.post('/api/environment/assistant', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        question?: string;
        mode?: DataMode;
        selectedZoneId?: string;
        simulation?: ScenarioSimulation;
      };
      const question = String(body.question || '').trim();
      if (!question) {
        res.status(400).json({ error: 'Please provide a question.' });
        return;
      }
      const env = await envPipeline.getEnvironment({
        mode: body.mode === 'live' ? 'live' : 'demo',
        simulation: body.simulation,
      });
      const result = await runWinterIntelligenceQuery({
        question,
        overview: env,
        selectedZoneId: body.selectedZoneId,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: 'Failed to process WINTER Intelligence query',
        detail: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  });

  /* ── Frontend Serving (Vite Dev Middleware or Dist Static Bundle) ── */
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        immutable: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WINTER-AIR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
