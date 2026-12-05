import type { InsightsView } from '../../shared/api.ts';

export function Patterns({ insights }: { insights: InsightsView | null }) {
  if (!insights) {
    return (
      <section className="panel wide">
        <p className="empty">Loading patterns…</p>
      </section>
    );
  }

  const maxAvgXp = Math.max(1, ...insights.weekdays.map((day) => day.avgXp));
  const hasAnything =
    insights.activeMinutes > 0 || insights.hasUsage || insights.correlations.some((entry) => entry.available);

  return (
    <section className="panel wide patterns">
      <header className="panel-head">
        <h2>Patterns</h2>
        <span>last {insights.windowDays} days</span>
      </header>

      {!hasAnything && <p className="empty">Not enough data yet. Log a few sessions or sync ActivityWatch.</p>}

      <div className="patterns-grid">
        <div className="patterns-col">
          <h3 className="pattern-heading">
            Associations <span>descriptive, not causal</span>
          </h3>
          <div className="corr-list">
            {insights.correlations.map((corr) => {
              const value = corr.r;
              const magnitude = value === null ? 0 : Math.min(50, Math.abs(value) * 50);
              const fillStyle =
                corr.direction === 'positive'
                  ? { left: '50%', width: `${magnitude}%` }
                  : { right: '50%', width: `${magnitude}%` };

              return (
                <article className={`corr-card${corr.available ? '' : ' is-empty'}`} key={corr.id}>
                  <div className="corr-head">
                    <strong>{corr.label}</strong>
                    <span className={`corr-r ${corr.direction}`}>
                      {value === null ? '—' : `${value > 0 ? '+' : ''}${value.toFixed(2)}`}
                    </span>
                  </div>
                  <div className="corr-track" aria-hidden="true">
                    {value !== null && corr.direction !== 'none' && (
                      <span className={`corr-fill ${corr.direction}`} style={fillStyle} />
                    )}
                  </div>
                  <p>{corr.detail}</p>
                  <small>
                    {corr.n} days
                    {corr.available ? ` · ${corr.strength} ${corr.direction}` : ' · not enough data'}
                  </small>
                </article>
              );
            })}
          </div>
        </div>

        <div className="patterns-col">
          <h3 className="pattern-heading">When you train</h3>

          <div className="pattern-block">
            <span className="pattern-label">Average XP by weekday</span>
            <div className="pattern-list">
              {insights.weekdays.map((day) => (
                <div
                  className="pattern-row"
                  key={day.day}
                  title={`${day.activeDays}/${day.occurrences} active · ${day.sessions} sessions`}
                >
                  <span className="pattern-name">{day.day}</span>
                  <div className="bar">
                    <span style={{ width: `${(day.avgXp / maxAvgXp) * 100}%` }} />
                  </div>
                  <b>{Math.round(day.avgXp)} XP</b>
                </div>
              ))}
            </div>
          </div>

          <div className="pattern-block">
            <span className="pattern-label">Session start time</span>
            <div className="pattern-list">
              {insights.timeOfDay.map((bucket) => (
                <div className="pattern-row" key={bucket.id} title={`${bucket.sessions} sessions · ${bucket.minutes} min`}>
                  <span className="pattern-name">{bucket.label.split(' ')[0]}</span>
                  <div className="bar">
                    <span style={{ width: `${bucket.share * 100}%` }} />
                  </div>
                  <b>{Math.round(bucket.share * 100)}%</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {insights.observations.length > 0 && (
        <ul className="pattern-notes">
          {insights.observations.map((observation) => (
            <li key={observation}>{observation}</li>
          ))}
        </ul>
      )}

      <p className="pattern-foot">
        {insights.fromDay} → {insights.toDay} · {insights.activeMinutes > 0
          ? `${Math.round(insights.activeMinutes)} tracked minutes`
          : 'no tracked minutes'}
        {insights.inputOutput !== null ? ` · input:output ${insights.inputOutput.toFixed(2)}:1` : ''}
      </p>
    </section>
  );
}
