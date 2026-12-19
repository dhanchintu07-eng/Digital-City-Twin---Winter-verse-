import { GoogleGenAI } from '@google/genai';
import { getCpcbCategory } from '../src/data/demoDataset.ts';
import type { AssistantResponse, EnvironmentOverviewPayload } from '../src/types/environment.ts';

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildFactualSnapshot(env: EnvironmentOverviewPayload): string {
  const zoneLines = env.zones.map((z) => {
    const cpcb = getCpcbCategory(z.aqi);
    const s7 = z.series['7d'].aqi.filter((v): v is number => v != null);
    const delta7 =
      s7.length >= 2 ? `${s7[s7.length - 1] - s7[0] >= 0 ? '+' : ''}${s7[s7.length - 1] - s7[0]}` : 'N/A';
    return `- ${z.id} ${z.name} (${z.corridor}): AQI=${z.aqi ?? 'N/A'} (CPCB ${cpcb.label}), PM2.5=${z.pm25 ?? 'N/A'} µg/m³, PM10=${z.pm10 ?? 'N/A'} µg/m³, Temp=${z.tempC ?? 'N/A'}°C, RH=${z.humidity ?? 'N/A'}%, Wind=${z.windKmh ?? 'N/A'} km/h ${z.windDirLabel}, Weather="${z.weatherCondition}", AppRisk=${z.risk.score ?? 'Insufficient data'}/100 (${z.risk.category}), 7dAQIChange=${delta7}, Updated=${z.lastUpdated}`;
  });
  const activeAlerts = env.alerts.filter((a) => !a.acknowledged);
  const alertLines = activeAlerts.slice(0, 8).map(
    (a) => `- [${a.severity.toUpperCase()}] ${a.zoneId} ${a.zoneName}: ${a.issue} (${a.observedValue}; basis: ${a.thresholdBasis})`,
  );

  return [
    `Data Mode: ${env.provenance.classification.toUpperCase()} (${env.provenance.source})`,
    `Generated: ${env.provenance.generatedAt}`,
    `City Summary: Avg AQI=${env.citySummary.overallAqi ?? 'N/A'} (${env.citySummary.cpcbCategory}), Avg PM2.5=${env.citySummary.avgPm25 ?? 'N/A'} µg/m³, Avg PM10=${env.citySummary.avgPm10 ?? 'N/A'} µg/m³, Avg Temp=${env.citySummary.avgTempC ?? 'N/A'}°C, Avg RH=${env.citySummary.avgHumidity ?? 'N/A'}%, Avg Wind=${env.citySummary.avgWindKmh ?? 'N/A'} km/h`,
    `Zones:\n${zoneLines.join('\n')}`,
    `Active Alerts (${activeAlerts.length}):\n${alertLines.length ? alertLines.join('\n') : 'None'}`,
  ].join('\n\n');
}

function answerDeterministically(
  question: string,
  env: EnvironmentOverviewPayload,
  selectedZoneId?: string,
): string {
  const q = question.toLowerCase();
  const zones = env.zones;
  const activeAlerts = env.alerts.filter((a) => !a.acknowledged);
  const validAqi = zones.filter((z) => z.aqi != null).sort((a, b) => (b.aqi || 0) - (a.aqi || 0));
  const selected =
    zones.find((z) => z.id === selectedZoneId) ||
    zones.find((z) => q.includes(z.short.toLowerCase()) || q.includes(z.id.toLowerCase())) ||
    zones[0];

  if (q.includes('highest') || q.includes('worst') || q.includes('hotspot')) {
    if (!validAqi.length) return 'Data unavailable: no valid AQI readings are currently present.';
    const top = validAqi[0];
    return `${top.name} (${top.id}) currently has the highest monitored AQI at ${top.aqi} (CPCB ${getCpcbCategory(top.aqi).label}), with PM2.5 at ${top.pm25 ?? 'N/A'} µg/m³ and PM10 at ${top.pm10 ?? 'N/A'} µg/m³. Data source: ${env.provenance.source}.`;
  }

  if (q.includes('cleanest') || q.includes('lowest') || q.includes('better') || q.includes('best')) {
    if (!validAqi.length) return 'Data unavailable: no valid AQI readings are currently present.';
    const best = validAqi[validAqi.length - 1];
    return `${best.name} (${best.id}) currently shows the cleanest monitored air quality with an AQI of ${best.aqi} (CPCB ${getCpcbCategory(best.aqi).label}), PM2.5 ${best.pm25 ?? 'N/A'} µg/m³, and wind at ${best.windKmh ?? 'N/A'} km/h ${best.windDirLabel}.`;
  }

  if (q.includes('7') || q.includes('seven') || q.includes('week') || q.includes('change') || q.includes('trend')) {
    const s7 = selected.series['7d'].aqi.filter((v): v is number => v != null);
    if (s7.length < 2) return `Sufficient 7-day history is unavailable for ${selected.name}.`;
    const start = s7[0];
    const end = s7[s7.length - 1];
    const diff = end - start;
    const label = selected.series['7d'].isSimulated ? ' (simulated 7-day dataset)' : '';
    return `Over the 7-day window${label}, ${selected.name} (${selected.id}) moved from ${start} to ${end} AQI (${diff >= 0 ? `+${diff}` : diff} points).`;
  }

  if (q.includes('alert') || q.includes('warning') || q.includes('critical')) {
    if (!activeAlerts.length) return 'There are currently no unacknowledged environmental alerts under the active CPCB-aligned rules.';
    const list = activeAlerts
      .slice(0, 4)
      .map((a) => `${a.zoneId} (${a.severity}): ${a.issue} — ${a.observedValue}`)
      .join('; ');
    return `There are ${activeAlerts.length} active alert(s): ${list}.`;
  }

  if (q.includes('pm2.5') || q.includes('pm25') || q.includes('fine')) {
    return `${selected.name} (${selected.id}) measures PM2.5 at ${selected.pm25 ?? 'N/A'} µg/m³ (city average: ${env.citySummary.avgPm25 ?? 'N/A'} µg/m³). PM10 is ${selected.pm10 ?? 'N/A'} µg/m³.`;
  }

  if (q.includes('weather') || q.includes('temp') || q.includes('wind') || q.includes('humid') || q.includes('rain')) {
    return `${selected.name} (${selected.id}) reports "${selected.weatherCondition}" at ${selected.tempC ?? 'N/A'}°C, ${selected.humidity ?? 'N/A'}% relative humidity, and wind at ${selected.windKmh ?? 'N/A'} km/h ${selected.windDirLabel}. Visibility: ${selected.visibilityKm != null ? `${selected.visibilityKm} km` : 'unavailable'}.`;
  }

  if (!validAqi.length) {
    return 'Insufficient environmental readings are available to answer that question right now.';
  }

  const top = validAqi[0];
  const best = validAqi[validAqi.length - 1];
  return `Bengaluru city average AQI is ${env.citySummary.overallAqi ?? 'N/A'} (CPCB ${env.citySummary.cpcbCategory}), with PM2.5 averaging ${env.citySummary.avgPm25 ?? 'N/A'} µg/m³. Highest zone: ${top.name} (${top.aqi} AQI). Cleanest zone: ${best.name} (${best.aqi} AQI). Active alerts: ${activeAlerts.length}. Source: ${env.provenance.source}.`;
}

export async function runWinterIntelligenceQuery(opts: {
  question: string;
  overview: EnvironmentOverviewPayload;
  selectedZoneId?: string;
}): Promise<AssistantResponse> {
  const question = opts.question.trim().slice(0, 400);
  const ai = getGeminiClient();

  if (!ai) {
    return {
      answer: answerDeterministically(question, opts.overview, opts.selectedZoneId),
      engine: 'dataset-query',
      classification: opts.overview.provenance.classification,
      source: opts.overview.provenance.source,
      note: 'Answered directly from the active platform dataset (no AI API key configured).',
      timestamp: new Date().toISOString(),
    };
  }

  const snapshot = buildFactualSnapshot(opts.overview);
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are WINTER Intelligence, a concise environmental analyst for Bengaluru. Answer strictly using the provided data snapshot. Never invent numbers, sensor stations, or causes. Explicitly note if data is simulated/stale/unavailable, and distinguish correlation from causation. Keep responses clear, plain-English, and under 120 words.',
      input: `Question: ${question}\n\nSelected zone focus: ${opts.selectedZoneId || 'BLR-001'}\n\nPlatform Data Snapshot:\n${snapshot}`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Empty model response');
    }

    return {
      answer: text,
      engine: 'gemini-helium',
      classification: opts.overview.provenance.classification,
      source: opts.overview.provenance.source,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upstream AI service error';
    return {
      answer: answerDeterministically(question, opts.overview, opts.selectedZoneId),
      engine: 'dataset-query',
      classification: opts.overview.provenance.classification,
      source: opts.overview.provenance.source,
      note: `AI synthesis unavailable (${msg}); showing direct dataset readout instead.`,
      timestamp: new Date().toISOString(),
    };
  }
}
