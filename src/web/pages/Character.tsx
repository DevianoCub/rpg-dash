import type { AppState } from '../../shared/api.ts';
import { formatMinutes, formatXp } from '../format.ts';
import { Heatmap, Radar } from '../components/Charts.tsx';

export function Character({ state }: { state: AppState }) {
  const { character, analytics, usage } = state;
  const maxMinutes = Math.max(1, ...analytics.timeLedger.map((row) => row.minutes));

  return (
    <div className="character-grid">
      <section className="panel radar-panel">
        <header className="panel-head">
          <h2>Shape</h2>
          <span className="rank-chip">{character.rank.label} · {character.title}</span>
        </header>
        <Radar attributes={character.attributes} />
        <div className="character-facts">
          <div><span>Total XP</span><b>{formatXp(character.totalXp)}</b></div>
          <div><span>Activities</span><b>{character.activityCount}</b></div>
          <div><span>Quests</span><b>{character.questCount}</b></div>
          <div><span>Active days</span><b>{character.activeDays}</b></div>
        </div>
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Attributes</h2>
          <span>score / 100</span>
        </header>
        <div className="attr-list">
          {character.attributes.map((attribute) => (
            <div className="attr-row" key={attribute.id}>
              <span className="attr-id">{attribute.id}</span>
              <div className="attr-body">
                <div className="attr-top">
                  <strong>{attribute.name}</strong>
                  <span>
                    <span className="rank-mini">{attribute.rank.label}</span>
                    {Math.round(attribute.score)}
                  </span>
                </div>
                <div className="bar">
                  <span style={{ width: `${attribute.score}%` }} />
                </div>
                <span className="attr-xp">{formatXp(attribute.xp)} XP</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Time ledger</h2>
          <span>last {analytics.windowDays} days</span>
        </header>
        {analytics.timeLedger.length === 0 ? (
          <p className="empty">No tracked time yet.</p>
        ) : (
          <div className="ledger">
            {analytics.timeLedger.map((row) => (
              <div className="ledger-row" key={row.domainId}>
                <span className="dot" style={{ background: row.color }} />
                <span className="ledger-name">{row.name}</span>
                <div className="bar">
                  <span style={{ width: `${(row.minutes / maxMinutes) * 100}%`, background: row.color }} />
                </div>
                <span className="ledger-value">{formatMinutes(row.minutes)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="signal-grid compact">
          <div className="signal"><span>Focus</span><b>{Math.round(analytics.focusRatio * 100)}%</b></div>
          <div className="signal"><span>Balance</span><b>{Math.round(analytics.balance * 100)}%</b></div>
          <div className="signal"><span>Consistency</span><b>{Math.round(analytics.consistency * 100)}%</b></div>
        </div>
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Screen time</h2>
          <span>{formatMinutes(usage.totalMinutes)} · {usage.days}d</span>
        </header>
        {usage.totalMinutes === 0 ? (
          <p className="empty">No app usage imported yet. Sync ActivityWatch to fill this in.</p>
        ) : (
          <>
            <div className="usage-summary">
              <div><span>Daily average</span><b>{formatMinutes(usage.dailyAverage)}</b></div>
              <div><span>Active days</span><b>{usage.activeDays}</b></div>
              <div><span>Apps seen</span><b>{usage.apps.length}</b></div>
            </div>

            <div className="usage-categories">
              {usage.categories.slice(0, 5).map((category) => (
                <div className="usage-category" key={category.category}>
                  <span>{category.category}</span>
                  <div className="bar">
                    <span style={{ width: `${category.share * 100}%` }} />
                  </div>
                  <b>{Math.round(category.share * 100)}%</b>
                </div>
              ))}
            </div>

            <div className="usage-apps">
              {usage.apps.slice(0, 6).map((app) => (
                <div className="usage-app" key={app.app}>
                  <span className="usage-app-name">{app.app}</span>
                  <span className={`usage-tag usage-${app.category}`}>{app.category}</span>
                  <span className="usage-app-min">{formatMinutes(app.minutes)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Consistency</h2>
          <span>{analytics.windowDays} days</span>
        </header>
        <Heatmap days={state.days} />
        <div className="heat-legend">
          <span>less</span>
          {[0, 1, 2, 3, 4].map((level) => <i key={level} className={`heat-cell level-${level}`} />)}
          <span>more</span>
        </div>
      </section>

      <section className="panel wide">
        <header className="panel-head">
          <h2>Domains</h2>
          <span>{state.domains.length} configured</span>
        </header>
        <div className="domain-table">
          <div className="domain-row head">
            <span>Domain</span>
            <span>Kind</span>
            <span>Priority</span>
            <span>Weight</span>
            <span>Cap</span>
            <span>Status</span>
          </div>
          {state.domains.map((domain) => (
            <div className="domain-row" key={domain.id}>
              <span className="domain-name">
                <span className="dot" style={{ background: domain.color }} />
                {domain.name}
              </span>
              <span>{domain.kind}</span>
              <span>{'◆'.repeat(domain.priority)}</span>
              <span>{domain.xpWeight.toFixed(1)}</span>
              <span>{domain.dailyCapMin}m</span>
              <span className={`status status-${domain.status}`}>{domain.status}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
