import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type {
  ApiTokenView,
  AppState,
  CreatedApiTokenView,
  ImportSourceView,
  InboxEventView,
  InboxStatus,
} from '../../shared/api.ts';
import { api } from '../api.ts';
import { formatTime } from '../format.ts';

interface DataProps {
  state: AppState;
  onError: (message: string) => void;
  onRefresh: () => void;
}

export function Data({ state, onError, onRefresh }: DataProps) {
  return (
    <div className="data-grid">
      <ImportsPanel onError={onError} onRefresh={onRefresh} />
      <InboxPanel onError={onError} onRefresh={onRefresh} pending={state.inboxPending} />
      <BackupPanel state={state} />
      <TokensPanel onError={onError} />
    </div>
  );
}

function ImportsPanel({ onError, onRefresh }: Pick<DataProps, 'onError' | 'onRefresh'>) {
  const [sources, setSources] = useState<ImportSourceView[] | null>(null);
  const [days, setDays] = useState<Record<string, string>>({});
  const [working, setWorking] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    api
      .importSources()
      .then((result) => {
        if (!cancelled) setSources(result.sources);
      })
      .catch((cause) => {
        if (!cancelled) onError(errorMessage(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [onError]);

  async function sync(source: ImportSourceView) {
    const raw = days[source.id] ?? String(source.defaultDays);
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 3650) {
      setFailures((prev) => ({ ...prev, [source.id]: 'Days must be a whole number between 1 and 3650.' }));
      return;
    }

    setWorking(source.id);
    setFailures((prev) => ({ ...prev, [source.id]: '' }));
    setMessages((prev) => ({ ...prev, [source.id]: '' }));
    try {
      const result = await api.runImport(source.id, { days: value });
      setMessages((prev) => ({ ...prev, [source.id]: summarize(result.result) }));
      onRefresh();
    } catch (cause) {
      setFailures((prev) => ({ ...prev, [source.id]: errorMessage(cause) }));
    } finally {
      setWorking(null);
    }
  }

  return (
    <section className="panel data-span-2">
      <header className="panel-head">
        <h2>Imports</h2>
        <span>credentials from env</span>
      </header>
      <p className="hint">
        Sync from your real accounts. Credentials are read on the host and never sent to the browser.
      </p>

      {!sources ? (
        <p className="empty">Loading sources…</p>
      ) : (
        <div className="source-grid">
          {sources.map((source) => (
            <article className="source-card" key={source.id}>
              <div className="source-head">
                <strong>{source.label}</strong>
                <span className={`source-badge ${source.configured ? 'is-ready' : 'is-off'}`}>
                  {source.configured ? 'ready' : 'missing env'}
                </span>
              </div>
              <p className="source-description">{source.description}</p>
              <p className="source-requires">{source.requires.join(' · ')}</p>

              <div className="import-controls">
                <label className="field field-compact">
                  <span>Days</span>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={days[source.id] ?? String(source.defaultDays)}
                    disabled={!source.configured || working !== null}
                    onChange={(event) =>
                      setDays((prev) => ({ ...prev, [source.id]: event.target.value }))
                    }
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!source.configured || working !== null}
                  onClick={() => void sync(source)}
                >
                  {working === source.id ? 'Syncing…' : 'Sync'}
                </button>
              </div>

              {messages[source.id] ? <p className="source-result">{messages[source.id]}</p> : null}
              {failures[source.id] ? <p className="edit-error">{failures[source.id]}</p> : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function InboxPanel({
  onError,
  onRefresh,
  pending,
}: Pick<DataProps, 'onError' | 'onRefresh'> & { pending: number }) {
  const [status, setStatus] = useState<InboxStatus | 'all'>('pending');
  const [events, setEvents] = useState<InboxEventView[] | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setEvents(null);
    api
      .inbox(status)
      .then((result) => {
        if (!cancelled) setEvents(result.events);
      })
      .catch((cause) => {
        if (!cancelled) onError(errorMessage(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [status, version, onError]);

  async function act(id: string, action: 'replay' | 'reject') {
    setWorking(id);
    try {
      if (action === 'replay') await api.replayInbox(id);
      else await api.resolveInbox(id, 'rejected');
      setVersion((value) => value + 1);
      onRefresh();
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setWorking(null);
    }
  }

  return (
    <section className="panel data-span-2">
      <header className="panel-head">
        <h2>Inbox</h2>
        <span>{pending} pending</span>
      </header>
      <p className="hint">
        Events that could not be ingested automatically are parked here. Replay them after fixing the source.
      </p>

      <div className="inbox-filters">
        {(['pending', 'all', 'processed', 'rejected', 'duplicate'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={status === value ? 'chip active' : 'chip'}
            onClick={() => setStatus(value)}
          >
            {value}
          </button>
        ))}
      </div>

      {!events ? (
        <p className="empty">Loading…</p>
      ) : events.length === 0 ? (
        <p className="empty">No {status === 'all' ? '' : status} events.</p>
      ) : (
        <ul className="inbox-list">
          {events.map((event) => (
            <li className="inbox-item" key={event.id}>
              <div className="inbox-top">
                <span className="inbox-source">{event.source}</span>
                <span className={`inbox-state state-${event.status}`}>{event.status}</span>
                <span className="inbox-time">{formatTime(event.receivedAt)}</span>
              </div>
              <strong>{event.type}</strong>
              {event.error ? <p className="edit-error">{event.error}</p> : null}
              <code className="inbox-payload">{preview(event.payload)}</code>
              <div className="inbox-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={working !== null || event.status === 'processed'}
                  onClick={() => void act(event.id, 'replay')}
                >
                  {working === event.id ? 'Working…' : 'Replay'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={working !== null || event.status === 'rejected'}
                  onClick={() => void act(event.id, 'reject')}
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BackupPanel({ state }: { state: AppState }) {
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Backup</h2>
        <span>JSON</span>
      </header>
      <p className="hint">
        Download activities, quest completions and settings. Keep the file somewhere safe; restore is manual for now.
      </p>
      <div className="backup-actions">
        <a className="btn btn-primary" href="/api/export" download>
          Download full export
        </a>
      </div>
      <div className="backup-stats">
        <div><span>Activities</span><b>{state.character.activityCount}</b></div>
        <div><span>Quests</span><b>{state.character.questCount}</b></div>
        <div><span>Trees</span><b>{state.trees.length}</b></div>
      </div>
      <p className="hint">
        Tree-level export and import live in <strong>Skill tree</strong>.
      </p>
    </section>
  );
}

function TokensPanel({ onError }: { onError: (message: string) => void }) {
  const [tokens, setTokens] = useState<ApiTokenView[] | null>(null);
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedApiTokenView | null>(null);
  const [working, setWorking] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .tokens()
      .then((result) => {
        if (!cancelled) setTokens(result.tokens);
      })
      .catch((cause) => {
        if (!cancelled) onError(errorMessage(cause));
      });
    return () => {
      cancelled = true;
    };
  }, [version, onError]);

  const create = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!name.trim()) return;

      setWorking(true);
      try {
        const token = await api.createToken(name.trim());
        setCreated(token);
        setName('');
        setVersion((value) => value + 1);
      } catch (cause) {
        onError(errorMessage(cause));
      } finally {
        setWorking(false);
      }
    },
    [name, onError],
  );

  async function revoke(id: string) {
    if (!window.confirm('Revoke this token? Clients using it will stop working.')) return;
    setWorking(true);
    try {
      await api.revokeToken(id);
      setVersion((value) => value + 1);
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="panel">
      <header className="panel-head">
        <h2>API tokens</h2>
        <span>ingest</span>
      </header>
      <p className="hint">
        Tokens protect <code>/api/v1/events</code>. The plaintext is shown once; only a hash is stored.
      </p>

      <form className="token-form" onSubmit={(event) => void create(event)}>
        <label className="field">
          <span>Token name</span>
          <input
            type="text"
            value={name}
            maxLength={80}
            placeholder="phone, script, laptop"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={working || !name.trim()}>
          {working ? 'Creating…' : 'Create token'}
        </button>
      </form>

      {created && (
        <div className="token-created">
          <span className="eyebrow">Copy it now</span>
          <input
            readOnly
            value={created.token}
            onFocus={(event) => event.currentTarget.select()}
            aria-label="New API token"
          />
          <button type="button" className="btn btn-ghost" onClick={() => setCreated(null)}>
            Done
          </button>
        </div>
      )}

      {!tokens ? (
        <p className="empty">Loading…</p>
      ) : tokens.length === 0 ? (
        <p className="empty">No tokens yet.</p>
      ) : (
        <ul className="token-list">
          {tokens.map((token) => (
            <li className="token-item" key={token.id}>
              <div>
                <strong>{token.name}</strong>
                <span className="token-meta">
                  {token.scopes} ·{' '}
                  {token.revokedAt
                    ? 'revoked'
                    : token.lastUsedAt
                      ? `used ${formatTime(token.lastUsedAt)}`
                      : 'unused'}
                </span>
              </div>
              {!token.revokedAt && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={working}
                  onClick={() => void revoke(token.id)}
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function summarize(result: Record<string, number>): string {
  return Object.entries(result)
    .map(([key, value]) => `${key} ${value}`)
    .join(' · ');
}

function preview(payload: unknown): string {
  try {
    const text = JSON.stringify(payload);
    return text.length > 200 ? `${text.slice(0, 197)}…` : text;
  } catch {
    return String(payload);
  }
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong';
}
