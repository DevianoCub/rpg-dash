import type { CSSProperties } from 'react';
import type { AppState, LogActivityInput, QuestView, SuggestionView } from '../../shared/api.ts';
import { formatMinutes, formatTime } from '../format.ts';
import { QuickLog } from '../components/QuickLog.tsx';

interface TodayProps {
  state: AppState;
  prefill: { domainId: string; nodeIds: string[] } | null;
  onClearPrefill: () => void;
  onLog: (input: LogActivityInput) => void;
  onDelete: (id: string) => void;
  onComplete: (id: string) => void;
  onUncomplete: (id: string) => void;
  onReroll: () => void;
  onOpenTree: (treeId?: string, nodeId?: string) => void;
  onOpenSuggestion: (suggestion: SuggestionView) => void;
  busy: boolean;
}

export function Today({
  state,
  prefill,
  onClearPrefill,
  onLog,
  onDelete,
  onComplete,
  onUncomplete,
  onReroll,
  onOpenTree,
  onOpenSuggestion,
  busy,
}: TodayProps) {
  const quests = [state.quests.keystone, ...state.quests.extras].filter(
    (quest): quest is QuestView => quest !== null,
  );

  return (
    <div className="today-grid">
      <div className="today-main">
        <section className="quest-board">
          <header className="section-head">
            <div>
              <span className="eyebrow">Daily quests</span>
              <h2>What matters today</h2>
            </div>
            <button type="button" className="btn btn-ghost" onClick={onReroll} disabled={busy}>
              Reroll
            </button>
          </header>

          {quests.length === 0 ? (
            <p className="empty">No quests generated. Add templates to the pool.</p>
          ) : (
            <div className="quest-list">
              {quests.map((quest) => (
                <QuestCard
                  key={quest.id}
                  quest={quest}
                  onToggle={() => (quest.completed ? onUncomplete(quest.id) : onComplete(quest.id))}
                  busy={busy}
                />
              ))}
            </div>
          )}
        </section>

        <QuickLog
          state={state}
          prefill={prefill}
          onClearPrefill={onClearPrefill}
          onSubmit={onLog}
          busy={busy}
        />

        <section className="panel">
          <header className="panel-head">
            <h2>Logged today</h2>
            <span>{state.activities.length} entries</span>
          </header>

          {state.activities.length === 0 ? (
            <p className="empty">Nothing yet. One session is enough to start the day.</p>
          ) : (
            <ul className="activity-list">
              {state.activities.map((activity) => (
                <li key={activity.id}>
                  <span className="dot" style={{ background: activity.domainColor }} />
                  <div className="activity-main">
                    <strong>{activity.domainName}</strong>
                    <span>
                      {activity.note ?? `${activity.intensity} · ${activity.durationMin} min`}
                    </span>
                  </div>
                  <span className="activity-time">{formatTime(activity.startedAt)}</span>
                  <span className="activity-dur">{formatMinutes(activity.durationMin)}</span>
                  <span className="activity-xp">+{Math.round(activity.xp)}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onDelete(activity.id)}
                    aria-label="Delete activity"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="today-aside">
        <section className="panel">
          <header className="panel-head">
            <h2>What next</h2>
            <span>{state.suggestions.length}</span>
          </header>
          {state.suggestions.length === 0 ? (
            <p className="empty">Log a session to unlock suggestions.</p>
          ) : (
            <ul className="suggestion-list">
              {state.suggestions.map((suggestion) => (
                <li key={suggestion.id}>
                  <button
                    type="button"
                    className="suggestion-item"
                    style={{ '--suggestion-color': suggestion.domainColor } as CSSProperties}
                    onClick={() => onOpenSuggestion(suggestion)}
                  >
                    <span className="suggestion-top">
                      <span className="suggestion-kind">{suggestion.kind}</span>
                      <span className="suggestion-domain">{suggestion.domainName}</span>
                      <span className="suggestion-time">{formatMinutes(suggestion.timeCost)}</span>
                    </span>
                    <strong>{suggestion.title}</strong>
                    <span className="suggestion-reason">{suggestion.reason}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <header className="panel-head">
            <h2>Next unlocks</h2>
            <button type="button" className="link-btn" onClick={() => onOpenTree()}>tree →</button>
          </header>
          {state.nextUnlocks.length === 0 ? (
            <p className="empty">Everything reachable is already started.</p>
          ) : (
            <ul className="unlock-list">
              {state.nextUnlocks.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    className="unlock-item"
                    onClick={() => onOpenTree(node.treeId, node.id)}
                    title={`Open ${node.treeName}`}
                  >
                    <span className="unlock-tier">T{node.tier}</span>
                    <span className="unlock-title">
                      {node.title}
                      <small>{node.treeName}</small>
                    </span>
                    <span className="unlock-xp">+{node.xpReward}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel">
          <header className="panel-head">
            <h2>Signals</h2>
            <span>{state.analytics.windowDays}d</span>
          </header>
          <div className="signal-grid">
            <Signal label="Focus" value={`${Math.round(state.analytics.focusRatio * 100)}%`} />
            <Signal label="Balance" value={`${Math.round(state.analytics.balance * 100)}%`} />
            <Signal label="Consistency" value={`${Math.round(state.analytics.consistency * 100)}%`} />
            <Signal label="In / out" value={formatRatio(state.analytics.inputOutput)} />
          </div>

          {state.analytics.regrets.length > 0 && (
            <div className="regret-box">
              <span className="eyebrow">Neglected</span>
              {state.analytics.regrets.map((regret) => (
                <p key={regret.domainId}>
                  <span className="dot" style={{ background: state.domains.find((domain) => domain.id === regret.domainId)?.color ?? '#8b8f9a' }} />
                  {regret.name}
                  <b>{regret.never ? 'never' : `${regret.daysSince}d`}</b>
                </p>
              ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

function QuestCard({ quest, onToggle, busy }: { quest: QuestView; onToggle: () => void; busy: boolean }) {
  return (
    <article
      className={[
        'quest',
        quest.keystone ? 'keystone' : '',
        quest.completed ? 'done' : '',
      ].filter(Boolean).join(' ')}
      style={{ '--quest-color': quest.domainColor } as CSSProperties}
    >
      <button
        type="button"
        className="quest-check"
        onClick={onToggle}
        disabled={busy}
        aria-label={quest.completed ? 'Mark as not done' : 'Mark as done'}
      >
        {quest.completed ? '✓' : ''}
      </button>

      <div className="quest-body">
        <div className="quest-top">
          <span className="domain-tag">
            <span className="dot" />
            {quest.domainName}
          </span>
          <span className="quest-time">{formatMinutes(quest.timeCost)}</span>
          {quest.keystone && <span className="keystone-tag">keystone</span>}
        </div>
        <h3>{quest.title}</h3>
        {quest.detail && <p>{quest.detail}</p>}
      </div>

      <span className="quest-xp">+{quest.xp} XP</span>
    </article>
  );
}

function Signal({ label, value }: { label: string; value: string }) {
  return (
    <div className="signal">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function formatRatio(value: number | null): string {
  if (value === null) return '—';
  if (!Number.isFinite(value)) return '∞';
  return value.toFixed(2);
}
