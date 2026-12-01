import type { ReactNode } from 'react';
import type { AppState } from '../../shared/api.ts';
import { formatDay, formatXp } from '../format.ts';

export type Tab = 'today' | 'character' | 'tree' | 'review' | 'data';

const TABS: Array<{ id: Tab; label: string; glyph: string }> = [
  { id: 'today', label: 'Today', glyph: '◆' },
  { id: 'character', label: 'Character', glyph: '◈' },
  { id: 'tree', label: 'Skill tree', glyph: '⬡' },
  { id: 'review', label: 'Review', glyph: '✦' },
  { id: 'data', label: 'Data', glyph: '▤' },
];

interface ShellProps {
  state: AppState;
  tab: Tab;
  onTab: (tab: Tab) => void;
  busy: boolean;
  error: string | null;
  onDismissError: () => void;
  onRefresh: () => void;
  onLogout?: () => void;
  children: ReactNode;
}

export function Shell({
  state,
  tab,
  onTab,
  busy,
  error,
  onDismissError,
  onRefresh,
  onLogout,
  children,
}: ShellProps) {
  const character = state.character;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 512 512" aria-hidden="true">
            <path d="M256 64 416 156v200L256 448 96 356V156z" fill="none" stroke="currentColor" strokeWidth="26" strokeLinejoin="round" />
            <path d="M256 168v176M196 248l60-80 60 80" fill="none" stroke="currentColor" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div>
            <strong>LIFE RPG</strong>
            <span>personal campaign</span>
          </div>
        </div>

        <div className="level-card">
          <div className="level-row">
            <span className="level-num">LVL {character.level}</span>
            <span className="level-title">{character.title}</span>
          </div>
          <div className="xp-bar" aria-label="Experience">
            <span style={{ width: `${Math.min(100, character.progress * 100)}%` }} />
          </div>
          <div className="level-meta">
            <span>{formatXp(character.xpIntoLevel)} / {formatXp(character.xpForNext)} XP</span>
            <span>{formatXp(character.totalGold)} gold</span>
          </div>
        </div>

        <nav className="side-nav" aria-label="Sections">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={entry.id === tab ? 'nav-item active' : 'nav-item'}
              onClick={() => onTab(entry.id)}
            >
              <span className="nav-glyph">{entry.glyph}</span>
              {entry.label}
            </button>
          ))}
        </nav>

        <div className="attr-mini">
          <span className="eyebrow">Attributes</span>
          {character.attributes.map((attribute) => (
            <div className="attr-mini-row" key={attribute.id}>
              <span>{attribute.id}</span>
              <div className="mini-bar">
                <span style={{ width: `${attribute.score}%` }} />
              </div>
              <b>{Math.round(attribute.score)}</b>
            </div>
          ))}
        </div>

        <div className="season-card">
          <span className="eyebrow">Season focus</span>
          <p>{state.season.name}</p>
          <div className="focus-pills">
            {state.season.focusDomains.map((domainId) => (
              <span key={domainId}>
                {state.domains.find((domain) => domain.id === domainId)?.name ?? domainId}
              </span>
            ))}
          </div>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <div>
            <span className="eyebrow">{state.day === state.today ? 'Today' : 'Archive'}</span>
            <h1>{formatDay(state.day)}</h1>
          </div>
          <div className="topbar-actions">
            <span className="total-xp">{formatXp(character.totalXp)} XP</span>
            <button type="button" className="btn btn-ghost" onClick={onRefresh} disabled={busy}>
              {busy ? 'Syncing…' : 'Refresh'}
            </button>
            {onLogout && (
              <button type="button" className="btn btn-ghost" onClick={onLogout} disabled={busy}>
                Log out
              </button>
            )}
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={onDismissError} aria-label="Dismiss error">×</button>
          </div>
        )}

        <main className="page">{children}</main>
      </div>

      <nav className="mobile-nav" aria-label="Sections">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={entry.id === tab ? 'nav-item active' : 'nav-item'}
            onClick={() => onTab(entry.id)}
          >
            <span className="nav-glyph">{entry.glyph}</span>
            {entry.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
