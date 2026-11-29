import { useMemo, useState } from 'react';
import type { AppState, TreeNodeView } from '../../shared/api.ts';
import type { UnlockRule } from '../../core/types.ts';

interface TreeProps {
  state: AppState;
  onLogNode: (nodeId: string) => void;
  busy: boolean;
}

const NODE_W = 200;
const NODE_H = 58;

export function Tree({ state, onLogNode, busy }: TreeProps) {
  const nodes = state.tree.nodes;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const selected = selectedId ? byId.get(selectedId) ?? null : null;

  const width = Math.max(...nodes.map((node) => node.posX)) + NODE_W + 48;
  const height = Math.max(...nodes.map((node) => node.posY)) + NODE_H + 48;

  return (
    <div className="tree-layout">
      <section className="panel tree-panel">
        <header className="panel-head">
          <div>
            <span className="eyebrow">Combat · striking & clinch</span>
            <h2>Skill tree</h2>
          </div>
          <div className="tree-summary">
            <span className="summary-chip mastered">{state.tree.summary.mastered} mastered</span>
            <span className="summary-chip active">{state.tree.summary.active} active</span>
            <span className="summary-chip available">{state.tree.summary.available} open</span>
          </div>
        </header>

        <div className="tree-scroll">
          <div className="tree-canvas" style={{ width, height }}>
            <svg className="tree-edges" width={width} height={height} aria-hidden="true">
              {state.tree.edges.map((edge) => {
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

            {nodes.map((node) => (
              <button
                key={node.id}
                type="button"
                className={[
                  'tree-node',
                  node.status,
                  selectedId === node.id ? 'selected' : '',
                ].filter(Boolean).join(' ')}
                style={{ left: node.posX, top: node.posY, width: NODE_W, height: NODE_H }}
                onClick={() => setSelectedId(node.id)}
                title={node.description}
              >
                <span className="node-tier">T{node.tier} · {node.kind}</span>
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
          <NodeDetail node={selected} byId={byId} onLogNode={onLogNode} busy={busy} />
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
  busy,
}: {
  node: TreeNodeView;
  byId: ReadonlyMap<string, TreeNodeView>;
  onLogNode: (nodeId: string) => void;
  busy: boolean;
}) {
  const titleOf = (id: string) => byId.get(id)?.title ?? id;
  const percent = Math.min(100, (node.value / node.target) * 100);

  return (
    <div className="node-detail">
      <span className={`status status-${node.status}`}>{node.status}</span>
      <h2>{node.title}</h2>
      {node.description && <p className="node-description">{node.description}</p>}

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
        onClick={() => onLogNode(node.id)}
      >
        {node.status === 'locked' ? 'Locked' : 'Log a 60 min session'}
      </button>
    </div>
  );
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
