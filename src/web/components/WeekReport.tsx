import type { WeeklyReport } from '../../shared/api.ts';
import { formatMinutes, formatXp } from '../format.ts';

interface WeekReportProps {
  report: WeeklyReport | null;
  busy: boolean;
  onShift: (offsetDays: number) => void;
  onToday: () => void;
}

export function WeekReport({ report, busy, onShift, onToday }: WeekReportProps) {
  if (!report) {
    return (
      <section className="panel wide">
        <p className="empty">Loading week report…</p>
      </section>
    );
  }

  const maxXp = Math.max(1, ...report.daily.map((day) => day.xp));
  const maxDomainXp = Math.max(1, ...report.domains.map((domain) => domain.xp));
  const canGoNext = report.weekEnd < report.today;
  const comparison = report.isCurrent ? 'same point last week' : 'last week';

  return (
    <section className="panel wide week-report">
      <header className="panel-head week-head">
        <div>
          <h2>{report.isCurrent ? 'This week' : 'Week report'}</h2>
          <span>{report.label}</span>
        </div>
        <div className="week-nav">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onShift(-7)}
            disabled={busy}
            aria-label="Previous week"
          >
            ‹
          </button>
          <span className="week-nav-label">
            {report.isCurrent ? `${report.elapsedDays} of 7 days` : 'full week'}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onShift(7)}
            disabled={busy || !canGoNext}
            aria-label="Next week"
          >
            ›
          </button>
          {!report.isCurrent && (
            <button type="button" className="btn btn-ghost" onClick={onToday} disabled={busy}>
              This week
            </button>
          )}
        </div>
      </header>

      <div className="stat-grid week-stats">
        <WeekStat
          label="Week XP"
          value={formatXp(report.totals.xp)}
          sub={`${deltaXp(report.delta.xp)} vs ${comparison}`}
        />
        <WeekStat
          label="Active days"
          value={`${report.totals.activeDays}/${report.elapsedDays || 7}`}
          sub={`${Math.round(report.consistency * 100)}% consistency`}
        />
        <WeekStat
          label="Sessions"
          value={String(report.totals.sessions)}
          sub={`${deltaCount(report.delta.sessions)} vs ${comparison}`}
        />
        <WeekStat
          label="Focus"
          value={`${Math.round(report.focusRatio * 100)}%`}
          sub={`balance ${Math.round(report.balance * 100)}%`}
        />
        <WeekStat
          label="Screen time"
          value={report.hasUsage ? formatMinutes(report.totals.screenMinutes) : '—'}
          sub={
            report.hasUsage
              ? `${deltaMinutes(report.delta.screenMinutes)} vs ${comparison}`
              : 'sync ActivityWatch'
          }
        />
        <WeekStat
          label="Quests"
          value={String(report.totals.quests)}
          sub={`${deltaCount(report.delta.quests)} vs ${comparison}`}
        />
      </div>

      <div className="week-body">
        <div>
          <div className="week-chart" role="img" aria-label="XP by day this week">
            {report.daily.map((day) => (
              <div
                className={`week-column${day.future ? ' is-future' : ''}${day.today ? ' is-today' : ''}`}
                key={day.day}
                title={`${day.label}: ${formatXp(day.xp)} XP · ${formatMinutes(day.minutes)} · ${day.sessions} sessions`}
              >
                <span className="week-value">{day.xp > 0 ? Math.round(day.xp) : ''}</span>
                <div className="week-track">
                  <span style={{ height: `${Math.max(day.xp > 0 ? 4 : 0, (day.xp / maxXp) * 100)}%` }} />
                </div>
                <span className="week-label">{day.label}</span>
              </div>
            ))}
          </div>
          {report.bestDay && (
            <p className="week-best">
              Best day: <strong>{report.bestDay.label}</strong> · {formatXp(report.bestDay.xp)} XP ·{' '}
              {formatMinutes(report.bestDay.minutes)}
            </p>
          )}
        </div>

        <div>
          <h3 className="week-subhead">Where the week went</h3>
          {report.domains.length === 0 ? (
            <p className="empty">No sessions this week yet.</p>
          ) : (
            <div className="review-bars">
              {report.domains.map((domain) => (
                <div className="review-bar-row" key={domain.domainId}>
                  <span className="dot" style={{ background: domain.color }} />
                  <span className="review-bar-name">{domain.name}</span>
                  <div className="bar">
                    <span
                      style={{ width: `${(domain.xp / maxDomainXp) * 100}%`, background: domain.color }}
                    />
                  </div>
                  <span className="review-bar-value">
                    {formatXp(domain.xp)} XP
                    <small>
                      {formatMinutes(domain.minutes)} · {Math.round(domain.share * 100)}%
                    </small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function WeekStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="stat-card">
      <span>{label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </div>
  );
}

function deltaXp(value: number): string {
  if (value === 0) return 'no change';
  return `${value > 0 ? '+' : '−'}${formatXp(Math.abs(value))} XP`;
}

function deltaMinutes(value: number): string {
  if (value === 0) return 'no change';
  return `${value > 0 ? '+' : '−'}${formatMinutes(Math.abs(value))}`;
}

function deltaCount(value: number): string {
  if (value === 0) return 'no change';
  return `${value > 0 ? '+' : '−'}${Math.abs(value)}`;
}
