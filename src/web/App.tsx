import { useCallback, useEffect, useState } from 'react';
import type { AppState, LogActivityInput, SuggestionView, TreeNodePatch } from '../shared/api.ts';
import { api, type NewNodeInput, type NewTreeInput, type TreeUpdateInput } from './api.ts';
import { Shell, type Tab } from './components/Shell.tsx';
import { Today } from './pages/Today.tsx';
import { Character } from './pages/Character.tsx';
import { Tree, type TreeSelection } from './pages/Tree.tsx';
import { Review } from './pages/Review.tsx';

type Prefill = { domainId: string; nodeIds: string[] };
type Stateful = { state: AppState };

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<Tab>('today');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [treeSelection, setTreeSelection] = useState<TreeSelection | null>(null);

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

  const run = useCallback(async (action: () => Promise<Stateful>): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await action();
      setState(result.state);
      setError(null);
      return true;
    } catch (cause) {
      setError(errorMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const clearPrefill = useCallback(() => setPrefill(null), []);
  const clearTreeSelection = useCallback(() => setTreeSelection(null), []);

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

  const handleOpenTree = useCallback((treeId?: string, nodeId?: string) => {
    setTreeSelection(treeId ? { treeId, nodeId } : null);
    setTab('tree');
  }, []);

  const handleOpenSuggestion = useCallback(
    (suggestion: SuggestionView) => {
      if (suggestion.treeId) {
        handleOpenTree(suggestion.treeId, suggestion.nodeId);
        return;
      }
      const tree = state?.trees.find((candidate) => candidate.domainId === suggestion.domainId);
      if (tree) handleOpenTree(tree.id, suggestion.nodeId);
    },
    [handleOpenTree, state],
  );

  const handleLogNode = useCallback(
    (treeId: string, nodeId: string) => {
      const tree = state?.trees.find((candidate) => candidate.id === treeId);
      setPrefill({ domainId: tree?.domainId ?? 'mma', nodeIds: [nodeId] });
      setTreeSelection({ treeId, nodeId });
      setTab('today');
    },
    [state],
  );

  const handleSaveNode = useCallback(
    (treeId: string, nodeId: string, patch: TreeNodePatch) =>
      run(() => api.editNode(treeId, nodeId, patch)),
    [run],
  );

  const handleResetNode = useCallback(
    (treeId: string, nodeId: string) => run(() => api.resetNode(treeId, nodeId)),
    [run],
  );

  const handleImportTree = useCallback(
    (treeId: string, payload: unknown) => run(() => api.importTree(treeId, payload)),
    [run],
  );

  const handleCreateTree = useCallback(
    (input: NewTreeInput) => run(() => api.createTree(input)),
    [run],
  );

  const handleUpdateTree = useCallback(
    (treeId: string, input: TreeUpdateInput) => run(() => api.updateTree(treeId, input)),
    [run],
  );

  const handleDeleteTree = useCallback(
    (treeId: string) => run(() => api.deleteTree(treeId)),
    [run],
  );

  const handleCreateNode = useCallback(
    (treeId: string, input: NewNodeInput) => run(() => api.createNode(treeId, input)),
    [run],
  );

  const handleDeleteNode = useCallback(
    (treeId: string, nodeId: string) => run(() => api.deleteNode(treeId, nodeId)),
    [run],
  );

  const handleRefresh = useCallback(() => {
    if (state) void load(state.day);
  }, [load, state]);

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
      onRefresh={handleRefresh}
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
          onOpenTree={handleOpenTree}
          onOpenSuggestion={handleOpenSuggestion}
          busy={busy}
        />
      )}

      {tab === 'character' && <Character state={state} />}

      {tab === 'tree' && (
        <Tree
          state={state}
          selection={treeSelection}
          onClearSelection={clearTreeSelection}
          onLogNode={handleLogNode}
          onSaveNode={handleSaveNode}
          onResetNode={handleResetNode}
          onImportTree={handleImportTree}
          onCreateTree={handleCreateTree}
          onUpdateTree={handleUpdateTree}
          onDeleteTree={handleDeleteTree}
          onCreateNode={handleCreateNode}
          onDeleteNode={handleDeleteNode}
          onError={setError}
          busy={busy}
        />
      )}

      {tab === 'review' && <Review season={state.season} />}
    </Shell>
  );
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return 'Something went wrong';
}
