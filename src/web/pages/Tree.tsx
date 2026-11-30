import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, FormEvent } from 'react';
import type { AppState, TreeNodePatch, TreeNodeView, TreeView } from '../../shared/api.ts';
import type { UnlockRule } from '../../core/types.ts';

export interface TreeSelection {
  treeId?: string;
  nodeId?: string;
}

interface TreeProps {
  state: AppState;
  selection: TreeSelection | null;
  onClearSelection: () => void;
  onLogNode: (treeId: string, nodeId: string) => void;
  onSaveNode: (treeId: string, nodeId: string, patch: TreeNodePatch) => Promise<boolean>;
  onResetNode: (treeId: string, nodeId: string) => Promise<boolean>;
  onImportTree: (treeId: string, payload: unknown) => Promise<boolean>;
  onError: (message: string) => void;
  busy: boolean;
}

const NODE_W = 200;
const NODE_H = 58;

export function Tree({
  state,
  selection,
  onClearSelection,
  onLogNode,
  onSaveNode,
  onResetNode,
  onImportTree,
  onError,
  busy,
}: TreeProps) {
  const [treeId, setTreeId] = useState<string>(() => selection?.treeId ?? state.trees[0]?.id ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(selection?.nodeId ?? null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selection) return;
    if (selection.treeId) setTreeId(selection.treeId);
    setSelectedId(selection.nodeId ?? null);
    onClearSelection();
  }, [selection, onClearSelection]);

  const tree = state.trees.find((candidate) => candidate.id === treeId) ?? state.trees[0];
  const byId = useMemo(
    () => new Map(state.trees.flatMap((entry) => entry.nodes).map((node) => [node.id, node])),
    [state.trees],
  );

  const selected = selectedId && tree ? tree.nodes.find((node) => node.id === selectedId) ?? null : null;

  if (!tree) {
    return (
      <section className="panel">
        <p className="empty">No skill trees configured.</p>
      </section>
    );
  }

  const width = Math.max(0, ...tree.nodes.map((node) => node.posX)) + NODE_W + 48;
  const height = Math.max(0, ...tree.nodes.map((node) => node.posY)) + NODE_H + 48;

  function chooseTree(id: string) {
    setTreeId(id);
    setSelectedId(null);
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !tree) return;

    try {
      const payload = JSON.parse(await file.text()) as unknown;
      await onImportTree(tree.id, payload);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Import failed');
    }
  }

  return (
    <div className="tree-layout">
      <section className="panel tree-panel">
        <header className="panel-head">
          <div>
            <span className="eyebrow">Skill trees</span>
            <h2>{tree.name}</h2>
          </div>
          <div className="tree-summary">
            <span className="summary-chip mastered">{tree.summary.mastered} mastered</span>
            <span className="summary-chip active">{tree.summary.active} active</span>
            <span className="summary-chip available">{tree.summary.available} open</span>
          </div>
        </header>

        <div className="tree-switcher">
          {state.trees.map((entry) => {
            const domain = state.domains.find((candidate) => candidate.id === entry.domainId);
            return (
              <button
                key={entry.id}
                type="button"
                className={entry.id === tree.id ? 'tree-switch active' : 'tree-switch'}
                style={{ '--tree-color': domain?.color ?? '#8b8f9a' } as CSSProperties}
                onClick={() => chooseTree(entry.id)}
              >
                <span className="dot" />
                <span className="tree-switch-name">{shortTreeName(entry)}</span>
                <span className="tree-switch-count">{entry.summary.mastered}/{entry.nodes.length}</span>
              </button>
            );
          })}
        </div>

        <div className="tree-toolbar">
          <p className="tree-description">{tree.description}</p>
          <div className="tree-toolbar-actions">
            <a
              className="btn btn-ghost"
              href={`/api/trees/${encodeURIComponent(tree.id)}/export`}
              download
            >
              Export JSON
            </a>
            <button type="button" className="btn btn-ghost" onClick={() => fileInput.current?.click()} disabled={busy}>
              Import JSON
            </button>
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={handleFile} />
          </div>
        </div>

        <div className="tree-scroll">
          <div className="tree-canvas" style={{ width, height }}>
            <svg className="tree-edges" width={width} height={height} aria-hidden="true">
              {tree.edges.map((edge) => {
                const from = byId.get(edge.fromNode);
                const to = byId.get(edge.toNode);
                if (!from || !to) return null;
                const x1 = from.posX + NODE_W / 2;
                const y1 = from.posY + NODE_H;
                const x2 = to.posX + NODE_W / 2;
                const y2 = to.posY;
                const mid = (y1 + y2) / 2;
                const active = from.status === 'mastered' && to.status !== 'locked';
                return (
                  <path
                    key={`${edge.fromNode}->${edge.toNode}`}
                    d={`M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`}
                    className={active ? 'edge active' : 'edge'}
                  />
                );
              })}
            </svg>

            {tree.nodes.map((node) => (
              <button
                key={node.id}
                type="button"
                className={[
                  'tree-node',
                  node.status,
                  selected?.id === node.id ? 'selected' : '',
                ].filter(Boolean).join(' ')}
                style={{ left: node.posX, top: node.posY, width: NODE_W, height: NODE_H }}
                onClick={() => setSelectedId(node.id)}
                title={node.description}
              >
                <span className="node-tier">
                  T{node.tier} · {node.kind}
                  {node.customized ? ' · edited' : ''}
                </span>
                <span className="node-title">{node.title}</span>
                {(node.status === 'active' || node.status === 'mastered') && (
                  <span className="node-progress">
                    <span style={{ width: `${Math.min(100, (node.value / node.target) * 100)}%` }} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="tree-legend">
          <span><i className="swatch mastered" /> mastered</span>
          <span><i className="swatch active" /> in progress</span>
          <span><i className="swatch available" /> available</span>
          <span><i className="swatch locked" /> locked</span>
        </div>
      </section>

      <aside className="panel tree-detail">
        {selected ? (
          <NodeDetail
            key={selected.id}
            node={selected}
            byId={byId}
            onLogNode={onLogNode}
            onSaveNode={onSaveNode}
            onResetNode={onResetNode}
            busy={busy}
          />
        ) : (
          <div className="empty">
            <p>Pick a node to see what it takes and log a session against it.</p>
          </div>
        )}
      </aside>
    </div>
  );
}

function NodeDetail({
  node,
  byId,
  onLogNode,
  onSaveNode,
  onResetNode,
  busy,
}: {
  node: TreeNodeView;
  byId: ReadonlyMap<string, TreeNodeView>;
  onLogNode: (treeId: string, nodeId: string) => void;
  onSaveNode: (treeId: string, nodeId: string, patch: TreeNodePatch) => Promise<boolean>;
  onResetNode: (treeId: string, nodeId: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => toForm(node));
  const [error, setError] = useState<string | null>(null);
  const titleOf = (id: string) => byId.get(id)?.title ?? id;
  const percent = Math.min(100, (node.value / node.target) * 100);

  function startEdit() {
    setForm(toForm(node));
    setError(null);
    setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const target = Number(form.target);
    const xpReward = Number(form.xpReward);
    const tier = Number(form.tier);

    if (!Number.isFinite(target) || target <= 0) {
      setError('Target must be a positive number');
      return;
    }
    if (!Number.isFinite(xpReward) || xpReward < 0) {
      setError('XP reward must be zero or more');
      return;
    }
    if (!Number.isInteger(tier) || tier < 0) {
      setError('Tier must be a non-negative integer');
      return;
    }

    let unlockRule: UnlockRule | null = null;
    if (form.unlockRule.trim()) {
      try {
        unlockRule = JSON.parse(form.unlockRule) as UnlockRule;
      } catch {
        setError('Unlock rule is not valid JSON');
        return;
      }
    }

    const ok = await onSaveNode(node.treeId, node.id, {
      title: form.title.trim(),
      description: form.description.trim(),
      target,
      xpReward,
      tier,
      unlockRule,
    });

    if (ok) setEditing(false);
  }

  async function reset() {
    if (!window.confirm('Reset this node to the shipped defaults?')) return;
    const ok = await onResetNode(node.treeId, node.id);
    if (ok) setEditing(false);
  }

  return (
    <div className="node-detail">
      <div className="node-detail-top">
        <span className={`status status-${node.status}`}>{node.status}</span>
        {node.customized && <span className="custom-badge">edited</span>}
      </div>
      <h2>{node.title}</h2>
      {node.description && <p className="node-description">{node.description}</p>}

      {editing ? (
        <form className="edit-form" onSubmit={save}>
          <label className="field">
            <span>Title</span>
            <input
              type="text"
              value={form.title}
              maxLength={120}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              required
            />
          </label>

          <label className="field">
            <span>Description</span>
            <textarea
              rows={3}
              value={form.description}
              maxLength={2000}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </label>

          <div className="edit-grid">
            <label className="field">
              <span>Target</span>
              <input
                type="number"
                min={0.01}
                step="any"
                value={form.target}
                onChange={(event) => setForm({ ...form, target: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>XP reward</span>
              <input
                type="number"
                min={0}
                step={5}
                value={form.xpReward}
                onChange={(event) => setForm({ ...form, xpReward: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span>Tier</span>
              <input
                type="number"
                min={0}
                step={1}
                value={form.tier}
                onChange={(event) => setForm({ ...form, tier: event.target.value })}
                required
              />
            </label>
          </div>

          <label className="field">
            <span>Unlock rule (JSON, empty = always available)</span>
            <textarea
              className="code-input"
              rows={7}
              spellCheck={false}
              value={form.unlockRule}
              onChange={(event) => setForm({ ...form, unlockRule: event.target.value })}
            />
          </label>

          {error && <p className="edit-error">{error}</p>}

          <div className="edit-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save node'}
            </button>
          </div>
          {node.customized && (
            <button type="button" className="link-btn reset-link" onClick={reset} disabled={busy}>
              Reset to shipped defaults
            </button>
          )}
        </form>
      ) : (
        <>
          <div className="detail-grid">
            <div><span>Tier</span><b>{node.tier}</b></div>
            <div><span>Type</span><b>{node.kind}</b></div>
            <div><span>Target</span><b>{node.target} {node.unit}</b></div>
            <div><span>Reward</span><b>+{node.xpReward} XP</b></div>
            <div><span>Evidence</span><b>{node.evidence}</b></div>
            <div><span>Progress</span><b>{Math.round(node.value)} / {node.target}</b></div>
          </div>

          <div className="bar detail-bar">
            <span style={{ width: `${percent}%` }} />
          </div>

          <div className="requirement">
            <span className="eyebrow">Unlock rule</span>
            <p>{describeRule(node.unlockRule, titleOf)}</p>
          </div>

          <button
            type="button"
            className="btn btn-primary full"
            disabled={busy || node.status === 'locked'}
            onClick={() => onLogNode(node.treeId, node.id)}
          >
            {node.status === 'locked' ? 'Locked' : 'Log a 60 min session'}
          </button>

          <button type="button" className="btn btn-ghost full" onClick={startEdit} disabled={busy}>
            Edit node
          </button>
        </>
      )}
    </div>
  );
}

interface NodeForm {
  title: string;
  description: string;
  target: string;
  xpReward: string;
  tier: string;
  unlockRule: string;
}

function toForm(node: TreeNodeView): NodeForm {
  return {
    title: node.title,
    description: node.description ?? '',
    target: String(node.target),
    xpReward: String(node.xpReward),
    tier: String(node.tier),
    unlockRule: node.unlockRule ? JSON.stringify(node.unlockRule, null, 2) : '',
  };
}

function shortTreeName(tree: TreeView): string {
  return tree.name.split(' — ')[0] ?? tree.name;
}

function describeRule(rule: UnlockRule | undefined, titleOf: (id: string) => string): string {
  if (!rule) return 'Always available';
  if ('all' in rule) return rule.all.map((child) => describeRule(child, titleOf)).join(' + ');
  if ('any' in rule) return rule.any.map((child) => describeRule(child, titleOf)).join(' or ');
  if ('node' in rule) return `${titleOf(rule.node)} (${rule.status ?? 'mastered'})`;
  if ('attr' in rule) return `${rule.attr} ≥ ${rule.min}`;
  if ('domainMinutes' in rule) return `${rule.domainMinutes.total} min in ${rule.domainMinutes.domain}`;
  if ('achievement' in rule) return `achievement: ${rule.achievement}`;
  return '—';
}
