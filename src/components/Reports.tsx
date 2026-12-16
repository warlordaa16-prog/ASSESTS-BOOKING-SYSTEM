import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../services/mockApi';
import type { Booking, ReportSummary } from '../types';
import { downloadCsvFile, getLocalIsoDate } from './AssetIcons';

interface ReportsProps {
  bookings: Booking[];
}

export function Reports({ bookings }: ReportsProps) {
  const [period, setPeriod] = useState<'8w' | 'all'>('8w');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.reports
      .getSummary(period)
      .then((res) => {
        if (active) setSummary(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, bookings]);

  const handleExportReport = () => {
    if (!summary) return;
    const todayIso = getLocalIsoDate();
    const rows: Array<Array<string | number>> = [
      ['Uganda Martyrs Lubaga Hospital — Operational Insights Report'],
      ['Generated At', new Date().toISOString()],
      ['Period', summary.period === '8w' ? 'Last 8 weeks' : 'All time'],
      [],
      ['SUMMARY METRICS', 'VALUE'],
      ['Bookings This Month', summary.bookingsThisMonth],
      ['Total Bookings in Window', summary.totalBookings],
      ['Average Turnaround Time (Hours)', summary.averageTatHours],
      ['Approval Rate (%)', summary.approvalRate],
      ['Decisions Under 24h', summary.under24hCount],
      ['Decisions Over 24h', summary.over24hCount],
      ['On-Time Return Rate (%)', summary.onTimeReturnRate],
      [],
      ['WEEKLY BOOKING TREND', 'Total Requests', 'Returned On Time'],
      ...summary.weeklyTrend.map((w) => [w.weekLabel, w.count, w.returnedOnTime]),
      [],
      ['DEPARTMENT BREAKDOWN', 'Bookings'],
      ...summary.byDepartment.map((d) => [d.department, d.count]),
      [],
      ['CATEGORY BREAKDOWN', 'Bookings'],
      ...summary.byCategory.map((c) => [c.category, c.count]),
    ];
    downloadCsvFile(`lubaga-hospital-operational-report-${period}-${todayIso}.csv`, rows);
  };

  const maxBar = Math.max(1, ...(summary?.weeklyTrend.map((w) => w.count) || [1]));
  const totalTat = (summary?.under24hCount || 0) + (summary?.over24hCount || 0);
  const underPct = totalTat > 0 ? Math.round(((summary?.under24hCount || 0) / totalTat) * 100) : null;
  const hasDecisions = (summary?.decidedCount || 0) > 0;
  const hasReturns = (summary?.returnedCount || 0) > 0;

  return (
    <>
      <div className="af-page-header">
        <div>
          <h1 className="af-page-title">Operational Insights</h1>
          <p className="af-page-subtitle">
            Turnaround time, approval throughput, and utilization across departments.
          </p>
        </div>

        <div className="af-actions-row">
          <div className="af-segmented" role="group" aria-label="Report period">
            <button
              type="button"
              className={`af-seg-btn ${period === '8w' ? 'active' : ''}`}
              onClick={() => setPeriod('8w')}
            >
              Last 8 weeks
            </button>
            <button
              type="button"
              className={`af-seg-btn ${period === 'all' ? 'active' : ''}`}
              onClick={() => setPeriod('all')}
            >
              All time
            </button>
          </div>

          <button
            type="button"
            className="af-btn af-btn-secondary"
            onClick={handleExportReport}
            disabled={!summary}
          >
            <Download size={16} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {loading && !summary ? (
        <div className="af-card af-card-body">Loading operational summary...</div>
      ) : summary ? (
        <>
          <section className="af-kpi-grid">
            <article className="af-kpi-card">
              <div className="af-kpi-label">Bookings this month</div>
              <div className="af-kpi-value">{summary.bookingsThisMonth}</div>
              <div className="af-kpi-foot tabular-nums">
                {summary.totalBookings} in selected window
              </div>
            </article>

            <article className="af-kpi-card">
              <div className="af-kpi-label">Average TAT</div>
              <div className="af-kpi-value">{totalTat > 0 ? `${summary.averageTatHours}h` : '—'}</div>
              <div className="af-kpi-foot">Request to approval decision</div>
            </article>

            <article className="af-kpi-card">
              <div className="af-kpi-label">Approval rate</div>
              <div className="af-kpi-value">{hasDecisions ? `${summary.approvalRate}%` : '—'}</div>
              <div className="af-kpi-foot tabular-nums">
                {hasReturns ? `${summary.onTimeReturnRate}% on-time returns` : 'No completed returns yet'}
              </div>
            </article>

            <article className="af-kpi-card">
              <div className="af-kpi-label">Over-24h TAT</div>
              <div className="af-kpi-value">{summary.over24hCount}</div>
              <div className="af-kpi-foot tabular-nums">
                {summary.under24hCount} decided within 24h
              </div>
            </article>
          </section>

          <section className="af-reports-grid">
            <article className="af-card">
              <div className="af-card-header">
                <div>
                  <h2 className="af-card-title">Weekly booking volume</h2>
                  <p className="af-card-subtitle">Requests logged across recent weekly intervals</p>
                </div>
              </div>
              <div className="af-card-body">
                <div className="af-chart-bars">
                  {summary.weeklyTrend.map((point) => {
                    const heightPct = point.count > 0 ? Math.max(12, Math.round((point.count / maxBar) * 100)) : 0;
                    return (
                      <div key={point.weekLabel} className="af-bar-col">
                        <div className="af-bar-val">{point.count}</div>
                        <div className="af-bar-track">
                          <div
                            className="af-bar-fill"
                            style={{ height: `${heightPct}%` }}
                            title={`${point.weekLabel}: ${point.count} bookings`}
                          />
                        </div>
                        <div className="af-bar-lbl">{point.weekLabel}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </article>

            <article className="af-card">
              <div className="af-card-header">
                <div>
                  <h2 className="af-card-title">Approval turnaround (SLA 24h)</h2>
                  <p className="af-card-subtitle">Share of reviewed bookings decided under 24 hours</p>
                </div>
              </div>
              <div className="af-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
                <div className="af-donut-wrap">
                  <div
                    className="af-donut"
                    style={{
                      background:
                        underPct !== null
                          ? `conic-gradient(var(--teal) 0% ${underPct}%, var(--orange) ${underPct}% 100%)`
                          : 'var(--bg-elevated)',
                    }}
                  >
                    <div className="af-donut-hole">
                      <strong className="tabular-nums" style={{ fontSize: '1.25rem' }}>
                        {underPct !== null ? `${underPct}%` : '—'}
                      </strong>
                      <span className="af-cell-sub">{underPct !== null ? 'Under 24h' : 'No reviews'}</span>
                    </div>
                  </div>

                  <div className="af-legend">
                    <div className="af-legend-item">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="af-legend-swatch" style={{ background: 'var(--teal)' }} />
                        <span>Within 24 hours</span>
                      </span>
                      <strong className="tabular-nums">{summary.under24hCount}</strong>
                    </div>
                    <div className="af-legend-item">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="af-legend-swatch" style={{ background: 'var(--orange)' }} />
                        <span>Over 24 hours</span>
                      </span>
                      <strong className="tabular-nums">{summary.over24hCount}</strong>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="af-label" style={{ marginBottom: 8 }}>
                    Top departments
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {summary.byDepartment.length === 0 ? (
                      <div className="af-cell-sub">No departmental bookings recorded yet.</div>
                    ) : (
                      summary.byDepartment.slice(0, 4).map((row) => (
                        <div key={row.department} className="af-asset-meta-row">
                          <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                            {row.department}
                          </span>
                          <strong className="tabular-nums" style={{ fontSize: '0.84rem' }}>
                            {row.count}
                          </strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </article>
          </section>
        </>
      ) : null}
    </>
  );
}
