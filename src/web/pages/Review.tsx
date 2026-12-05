import { useCallback, useEffect, useState } from 'react';
import type { InsightsView, SeasonReview, WeeklyReport } from '../../shared/api.ts';
import type { Season } from '../../core/types.ts';
import { api } from '../api.ts';
import { WeekReport } from '../components/WeekReport.tsx';
import { Patterns } from '../components/Patterns.tsx';
import { formatDay, formatMinutes, formatXp } from '../format.ts';

export function Review({ season }: { season: Season }) {
  const [review, setReview] = useState<SeasonReview | null>(null);
  const [weekly, setWeekly] = useState<WeeklyReport | null>(null);
  const [insights, setInsights] = useState<InsightsView | null>(null);
  const [weekBusy, setWeekBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [savedNote, setSavedNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api.review(season.id);
      setReview(result);
      setNote(result.note);
      setSavedNote(result.note);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the review');
    }
  }, [season.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [week, patterns] = await Promise.all([api.weekly(), api.insights()]);
        if (cancelled) return;
        setWeekly(week);
        setInsights(patterns);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Could not load patterns');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const showWeek = useCallback(async (day?: string) => {
    setWeekBusy(true);
    try {
      setWeekly(await api.weekly(day));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the week');
    } finally {
      setWeekBusy(false);
    }
  }, []);

  async function saveNote() {
    setSaving(true);
    try {
      await api.saveReviewNote(season.id, note);
      setSavedNote(note);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the note');
    } finally {
      setSaving(false);
    }
  }

  if (!review) {
    return (
      <section className="panel">
        {error ? (
          <>
            <p className="empty">{error}</p>
            <button type="button" className="btn btn-primary" onClick={() => void load()}>Try again</button>
          </>
        ) : (
          <p className="empty">Loading season review…</p>
        )}
      </section>
    );
  }

  const seasonPercent = Math.min(100, (review.daysElapsed / Math.max(1, review.daysTotal)) * 100);
  const maxWeekXp = Math.max(1, ...review.weeks.map((week) => week.xp));
  const maxDomainXp = Math.max(1, ...review.domains.map((domain) => domain.xp));

  return (
    <div className="review-grid">
      <section className="panel review-hero">
        <div className="review-hero-head">
          <div>
            <span className="eyebrow">Season review</span>
            <h2>{review.season.name}</h2>
            <p>{review.season.theme}</p>
          </div>
          <div className="review-day">
            <b>Day {review.daysElapsed}</b>
            <span>of {review.daysTotal}</span>
          </div>
        </div>

        <div className="season-progress" aria-label="Season progress">
          <span style={{ width: `${seasonPercent}%` }} />
        </div>
        <div className="review-meta">
          <span>{formatDay(review.start)} → {formatDay(review.season.endsOn)}</span>
          <span>{review.daysRemaining} days remaining</span>
        </div>

        <div className="stat-grid">
          <Stat label="Season XP" value={formatXp(review.totalXp)} sub={`LVL ${review.level} · ${review.title}`} />
          <Stat label="Sessions" value={String(review.sessions)} sub={formatMinutes(review.minutes)} />
          <Stat label="Active days" value={String(review.activeDays)} sub={`${Math.round(review.consistency * 100)}% consistency`} />
          <Stat label="Best streak" value={`${review.longestStreak}d`} sub="consecutive active days" />
          <Stat label="Quests" value={String(review.questsCompleted)} sub={`${review.questDays} quest days`} />
          <Stat label="Gold" value={formatXp(review.totalGold)} sub="season earnings" />
        </div>
      </section>

      <WeekReport
        report={weekly}
        busy={weekBusy}
        onShift={(offset) => {
          if (weekly) void showWeek(shiftDay(weekly.weekStart, offset));
        }}
        onToday={() => void showWeek()}
      />

      <Patterns insights={insights} />

      <section className="panel wide">
        <header className="panel-head">
          <h2>Season by week</h2>
          <span>{review.weeks.length} weeks</span>
        </header>
        {review.weeks.length === 0 ? (
          <p className="empty">No activity in this season yet.</p>
        ) : (
          <div className="week-chart">
            {review.weeks.map((week) => (
              <div className="week-column" key={week.weekStart} title={`${week.weekStart}: ${formatXp(week.xp)} XP · ${formatMinutes(week.minutes)}`}>
                <span className="week-value">{week.xp > 0 ? Math.round(week.xp) : ''}</span>
                <div className="week-track">
                  <span style={{ height: `${Math.max(week.xp > 0 ? 4 : 0, (week.xp / maxWeekXp) * 100)}%` }} />
                </div>
                <span className="week-label">{week.label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Where the XP came from</h2>
          <span>{review.domains.length} domains</span>
        </header>
        {review.domains.length === 0 ? (
          <p className="empty">Nothing logged this season yet.</p>
        ) : (
          <div className="review-bars">
            {review.domains.map((domain) => (
              <div className="review-bar-row" key={domain.domainId}>
                <span className="dot" style={{ background: domain.color }} />
                <span className="review-bar-name">{domain.name}</span>
                <div className="bar">
                  <span style={{ width: `${(domain.xp / maxDomainXp) * 100}%`, background: domain.color }} />
                </div>
                <span className="review-bar-value">
                  {formatXp(domain.xp)} XP
                  <small>{formatMinutes(domain.minutes)} · {Math.round(domain.share * 100)}%</small>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <header className="panel-head">
          <h2>Attributes</h2>
          <span>start → now</span>
        </header>
        <div className="attribute-deltas">
          {review.attributes.map((attribute) => (
            <div className="attribute-delta" key={attribute.id}>
              <span className="attr-id">{attribute.id}</span>
              <span className="attribute-name">{attribute.name}</span>
              <span className="attribute-start">{Math.round(attribute.start)}</span>
              <span className="attribute-arrow">→</span>
              <b>{Math.round(attribute.end)}</b>
              <span className={attribute.delta > 0 ? 'delta pos' : attribute.delta < 0 ? 'delta neg' : 'delta'}>
                {attribute.delta > 0 ? '+' : ''}{attribute.delta}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel wide">
        <header className="panel-head">
          <h2>Tree progress</h2>
          <span>{review.trees.length} trees</span>
        </header>
        <div className="review-bars">
          {review.trees.map((tree) => (
            <div className="review-bar-row" key={tree.treeId}>
              <span className="dot" style={{ background: tree.color }} />
              <span className="review-bar-name">{tree.name.split(' — ')[0]}</span>
              <div className="bar">
                <span style={{ width: `${tree.progress * 100}%`, background: tree.color }} />
              </div>
              <span className="review-bar-value">
                {tree.rank.label} · {Math.round(tree.progress * 100)}%
                <small>{tree.mastered}/{tree.total} mastered</small>
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel wide reflection">
        <header className="panel-head">
          <h2>Reflection</h2>
          <span>season note</span>
        </header>
        <textarea
          rows={5}
          maxLength={5000}
          value={note}
          placeholder="What worked, what to change, and what the next season should protect."
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="form-actions">
          <span className="hint">
            {saved ? 'Saved.' : note === savedNote ? 'Stored locally with the season.' : 'Unsaved changes.'}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void saveNote()}
            disabled={saving || note === savedNote}
          >
            {saving ? 'Saving…' : 'Save note'}
          </button>
        </div>
      </section>

      {error && <p className="edit-error wide">{error}</p>}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="stat-card">
      <span>{label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </div>
  );
}

function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
