import {
  AlertCircle,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Sparkles,
  TrendingUp,
  Wind,
} from 'lucide-react';
import { memo, useCallback } from 'react';
import { getCpcbCategory } from '../data/demoDataset';
import type { EnvironmentOverviewPayload, IntelligenceInsight, ZoneData } from '../types/environment';

interface ReportsInsightsViewProps {
  overview: EnvironmentOverviewPayload;
  onSelectZone: (zoneId: ZoneData['id']) => void;
}

function downloadBlob(content: string, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function insightIcon(type: IntelligenceInsight['type']) {
  if (type === 'hotspot') return <AlertCircle className="h-4 w-4 text-orange-400 shrink-0" />;
  if (type === 'trend') return <TrendingUp className="h-4 w-4 text-amber-300 shrink-0" />;
  if (type === 'weather') return <Wind className="h-4 w-4 text-[#7CE0B0] shrink-0" />;
  return <Sparkles className="h-4 w-4 text-[#7CE0B0] shrink-0" />;
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = val == null ? '' : String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

export const ReportsInsightsView = memo(function ReportsInsightsView({
  overview,
  onSelectZone,
}: ReportsInsightsViewProps) {
  const handleDownloadCsv = useCallback(() => {
    const header = [
      'Zone ID',
      'Zone Name',
      'Corridor',
      'AQI (CPCB)',
      'CPCB Category',
      'PM2.5 (µg/m³)',
      'PM10 (µg/m³)',
      'Temp (°C)',
      'Humidity (%)',
      'Wind (km/h)',
      'Wind Dir',
      'Risk Score (/100)',
      'Data Source',
      'Classification',
      'Timestamp',
    ].join(',');
    const rows = overview.zones.map((z) =>
      [
        z.id,
        z.name,
        z.corridor,
        z.aqi,
        getCpcbCategory(z.aqi).label,
        z.pm25,
        z.pm10,
        z.tempC,
        z.humidity,
        z.windKmh,
        z.windDirLabel,
        z.risk.score,
        z.dataSource,
        z.classification,
        z.lastUpdated,
      ]
        .map(escapeCsv)
        .join(','),
    );
    downloadBlob(
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8;',
      `winter-air-bengaluru-${overview.provenance.classification}.csv`,
    );
  }, [overview]);

  const handleDownloadJson = useCallback(() => {
    downloadBlob(
      JSON.stringify(overview, null, 2),
      'application/json;charset=utf-8;',
      `winter-air-report-${overview.provenance.classification}.json`,
    );
  }, [overview]);

  const handleDownloadHtmlSummary = useCallback(() => {
    const esc = (s: string | number | null | undefined) =>
      String(s ?? 'N/A')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const zoneRows = overview.zones
      .map(
        (z) => `<tr>
          <td>${esc(z.id)}</td>
          <td>${esc(z.name)}</td>
          <td>${esc(z.aqi)} (${esc(getCpcbCategory(z.aqi).label)})</td>
          <td>${esc(z.pm25)}</td>
          <td>${esc(z.pm10)}</td>
          <td>${esc(z.tempC)}°C</td>
          <td>${esc(z.humidity)}%</td>
          <td>${esc(z.windKmh)} km/h ${esc(z.windDirLabel)}</td>
          <td>${esc(z.risk.score)}/100</td>
        </tr>`,
      )
      .join('');
    const insightItems = overview.insights
      .map(
        (i) =>
          `<li><strong>${esc(i.title)}</strong>: ${esc(i.summary)} <em>(${esc(i.basis)})</em></li>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>WINTER-AIR Bengaluru Environmental Report</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 32px; line-height: 1.5; }
  h1 { margin: 0 0 4px; color: #1e1b4b; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
  table { border-collapse: collapse; width: 100%; margin: 16px 0; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
  th { background: #ede9fe; color: #1e1b4b; }
  .note { background: #f8fafc; border-left: 3px solid #7c3aed; padding: 10px 14px; font-size: 12px; color: #334155; }
</style></head><body>
  <h1>WINTER-AIR — Bengaluru Environmental Summary Report</h1>
  <div class="meta">Source: ${esc(overview.provenance.source)} · Classification: ${esc(overview.provenance.classification)} · Generated: ${esc(overview.provenance.generatedAt)}</div>
  <p>${esc(overview.citySummary.headlineSummary)}</p>
  <h2>Zone Observations</h2>
  <table><thead><tr><th>ID</th><th>Zone</th><th>AQI (CPCB)</th><th>PM2.5</th><th>PM10</th><th>Temp</th><th>Humidity</th><th>Wind</th><th>Risk</th></tr></thead><tbody>${zoneRows}</tbody></table>
  <h2>Key Analytical Insights</h2>
  <ul>${insightItems}</ul>
  <p class="note">Disclaimer: Five monitoring zones are logical application boundaries, not official municipal borders. Observed weather/pollution links reflect correlation, not proven sole causation. Open this file in your browser and use Print → Save as PDF for PDF archiving.</p>
</body></html>`;
    downloadBlob(
      html,
      'text/html;charset=utf-8;',
      `winter-air-printable-report-${overview.provenance.classification}.html`,
    );
  }, [overview]);

  const s = overview.citySummary;

  return (
    <div className="wa-rise flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">
            Reports &amp; Grounded Insights
          </h1>
          <p className="text-xs text-white/75 mt-0.5">
            Transparent summaries generated directly from active zone telemetry — exportable as CSV, JSON, or printable HTML report
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/12 px-3 py-1.5 text-xs font-medium text-white hover:border-[#7CE0B0] transition-colors"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#22C55E]" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/12 px-3 py-1.5 text-xs font-medium text-white hover:border-[#7CE0B0] transition-colors"
          >
            <FileJson className="h-3.5 w-3.5 text-[#7CE0B0]" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleDownloadHtmlSummary}
            className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#04121b] hover:bg-white/90 transition-opacity"
          >
            <FileText className="h-3.5 w-3.5" />
            Printable Report
          </button>
        </div>
      </div>

      {/* Executive Summary Banner */}
      <section className="wa-glass rounded-[20px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/15">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#7CE0B0] font-semibold">
              Executive Snapshot
            </div>
            <h2 className="font-display text-lg font-semibold text-white mt-0.5">
              {s.headlineSummary}
            </h2>
          </div>
          <span className="rounded-md border border-white/25 bg-white/12 px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide text-white/90">
            {overview.provenance.isStale
              ? 'Stale Live Reading'
              : overview.provenance.classification === 'actual'
                ? 'Live Data'
                : 'Demo Data'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/15 bg-[#051822]/42 p-3">
            <div className="text-[10.5px] text-white/65">City Avg AQI</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {s.overallAqi ?? 'N/A'}
            </div>
            <div className="text-[11px] text-[#7CE0B0]">CPCB {s.cpcbCategory}</div>
          </div>
          <div className="rounded-xl border border-white/15 bg-[#051822]/42 p-3">
            <div className="text-[10.5px] text-white/65">Hotspot Zone</div>
            <div className="text-sm font-semibold text-white mt-1 truncate">
              {s.hotspotZoneName}
            </div>
            <div className="text-[11px] text-orange-300">{s.hotspotZoneId}</div>
          </div>
          <div className="rounded-xl border border-white/15 bg-[#051822]/42 p-3">
            <div className="text-[10.5px] text-white/65">Cleanest Zone</div>
            <div className="text-sm font-semibold text-white mt-1 truncate">
              {s.cleanestZoneName}
            </div>
            <div className="text-[11px] text-[#22C55E]">{s.cleanestZoneId}</div>
          </div>
          <div className="rounded-xl border border-white/15 bg-[#051822]/42 p-3">
            <div className="text-[10.5px] text-white/65">Active Alerts</div>
            <div className="font-mono-num text-xl font-bold text-white mt-0.5">
              {overview.alerts.filter((a) => !a.acknowledged).length}
            </div>
            <div className="text-[11px] text-white/68">
              {overview.alerts.length} total logged
            </div>
          </div>
        </div>
      </section>

      {/* Analytical Insights Grid */}
      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {overview.insights.map((ins) => (
          <article
            key={ins.id}
            className="wa-glass rounded-[18px] p-4 flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5">{insightIcon(ins.type)}</div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white">{ins.title}</h3>
                <p className="mt-1 text-xs text-white/82 leading-relaxed">
                  {ins.summary}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10.5px]">
              <span className="text-white/65 truncate">Basis: {ins.basis}</span>
              {ins.zoneId && (
                <button
                  type="button"
                  onClick={() => onSelectZone(ins.zoneId!)}
                  className="text-[#7CE0B0] hover:underline whitespace-nowrap shrink-0"
                >
                  Focus {ins.zoneId}
                </button>
              )}
            </div>
          </article>
        ))}
      </section>

      {/* Methodology & Source Transparency Note */}
      <section className="wa-glass rounded-[18px] p-4 flex items-start gap-3 text-xs text-white/82">
        <Download className="h-4 w-4 text-[#7CE0B0] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-white">Provenance &amp; Correlation Disclaimer</div>
          <p className="text-[11.5px] leading-relaxed">
            Source: <span className="text-white">{overview.provenance.source}</span>. Environmental insights strictly describe observed readings and cross-zone comparisons. When calm winds coincide with elevated dust, this reflects observed correlation rather than proven sole causation. For PDF archiving, open the downloaded Printable Report HTML file and choose <em>Print → Save as PDF</em>.
          </p>
        </div>
      </section>
    </div>
  );
});
