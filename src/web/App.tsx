import { useCallback, useEffect, useState } from 'react';
import type { AppState, LogActivityInput } from '../shared/api.ts';
import { api } from './api.ts';
import { Shell, type Tab } from './components/Shell.tsx';
import { Today } from './pages/Today.tsx';
import { Character } from './pages/Character.tsx';
import { Tree } from './pages/Tree.tsx';

type Prefill = { domainId: string; nodeIds: string[] };
type Stateful = { state: AppState };

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<Tab>('today');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);

  const load = useCallback(async (day?: string) => {
    setBusy(true);
    try {
      setState(await api.state(day));
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = useCallback(async (action: () => Promise<Stateful>) => {
    setBusy(true);
    try {
      const result = await action();
      setState(result.state);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  const clearPrefill = useCallback(() => setPrefill(null), []);

  const handleLog = useCallback(
    (input: LogActivityInput) => {
      void run(() => api.logActivity(input));
    },
    [run],
  );

  const handleDelete = useCallback(
    (id: string) => {
      if (!state) return;
      if (!window.confirm('Delete this entry? XP will be recalculated.')) return;
      void run(() => api.deleteActivity(id));
    },
    [run, state],
  );

  const handleComplete = useCallback(
    (id: string) => {
      if (!state) return;
      void run(() => api.completeQuest(id, state.day));
    },
    [run, state],
  );

  const handleUncomplete = useCallback(
    (id: string) => {
      if (!state) return;
      void run(() => api.uncompleteQuest(id, state.day));
    },
    [run, state],
  );

  const handleReroll = useCallback(() => {
    if (!state) return;
    void run(() => api.reroll(state.day));
  }, [run, state]);

  const handleLogNode = useCallback((nodeId: string) => {
    setPrefill({ domainId: 'mma', nodeIds: [nodeId] });
    setTab('today');
  }, []);

  if (!state) {
    return (
      <div className="boot">
        <div className="boot-mark" aria-hidden="true">◆</div>
        <h1>Life RPG</h1>
        {error ? (
          <>
            <p className="boot-error">{error}</p>
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Try again
            </button>
          </>
        ) : (
          <p>Loading your campaign…</p>
        )}
      </div>
    );
  }

  return (
    <Shell
      state={state}
      tab={tab}
      onTab={setTab}
      busy={busy}
      error={error}
      onDismissError={() => setError(null)}
      onRefresh={() => void load(state.day)}
    >
      {tab === 'today' && (
        <Today
          state={state}
          prefill={prefill}
          onClearPrefill={clearPrefill}
          onLog={handleLog}
          onDelete={handleDelete}
          onComplete={handleComplete}
          onUncomplete={handleUncomplete}
          onReroll={handleReroll}
          onOpenTree={() => setTab('tree')}
          busy={busy}
        />
      )}

      {tab === 'character' && <Character state={state} />}

      {tab === 'tree' && <Tree state={state} onLogNode={handleLogNode} busy={busy} />}
    </Shell>
  );
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return 'Something went wrong';
}
