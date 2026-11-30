import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { AppState, LogActivityInput } from '../../shared/api.ts';
import type { Intensity } from '../../core/types.ts';
import { formatMinutes } from '../format.ts';

interface QuickLogProps {
  state: AppState;
  prefill: { domainId: string; nodeIds: string[] } | null;
  onClearPrefill: () => void;
  onSubmit: (input: LogActivityInput) => void;
  busy: boolean;
}

const INTENSITIES: Array<{ id: Intensity; label: string }> = [
  { id: 'recovery', label: 'Recovery' },
  { id: 'light', label: 'Light' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'max', label: 'Max' },
];

const QUICK_MINUTES = [15, 30, 45, 60, 90];

export function QuickLog({ state, prefill, onClearPrefill, onSubmit, busy }: QuickLogProps) {
  const [domainId, setDomainId] = useState('mma');
  const [duration, setDuration] = useState('60');
  const [intensity, setIntensity] = useState<Intensity>('normal');
  const [note, setNote] = useState('');
  const [nodeIds, setNodeIds] = useState<string[]>([]);

  useEffect(() => {
    if (!prefill) return;
    setDomainId(prefill.domainId);
    setNodeIds(prefill.nodeIds);
    onClearPrefill();
  }, [prefill, onClearPrefill]);

  const nodeOptions = useMemo(
    () =>
      state.trees
        .filter((tree) => tree.domainId === domainId)
        .flatMap((tree) => tree.nodes)
        .filter(
          (node) =>
            node.status === 'available' ||
            node.status === 'active' ||
            nodeIds.includes(node.id),
        ),
    [state.trees, domainId, nodeIds],
  );

  const showNodes = state.trees.some((tree) => tree.domainId === domainId);

  function toggleNode(nodeId: string) {
    setNodeIds((current) =>
      current.includes(nodeId) ? current.filter((id) => id !== nodeId) : [...current, nodeId],
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const minutes = Number(duration);
    if (!Number.isFinite(minutes) || minutes <= 0) return;

    onSubmit({
      domainId,
      durationMin: minutes,
      intensity,
      note: note.trim() || undefined,
      nodeIds: showNodes && nodeIds.length > 0 ? nodeIds : undefined,
    });

    setNote('');
    setNodeIds([]);
  }

  return (
    <form className="panel quick-log" onSubmit={submit}>
      <header className="panel-head">
        <h2>Log activity</h2>
        <span>under 10 seconds</span>
      </header>

      <div className="domain-pills">
        {state.domains
          .filter((domain) => domain.status !== 'archived')
          .map((domain) => (
            <button
              key={domain.id}
              type="button"
              className={domain.id === domainId ? 'domain-pill active' : 'domain-pill'}
              style={{ '--dot': domain.color } as CSSProperties}
              onClick={() => setDomainId(domain.id)}
            >
              <span className="dot" />
              {domain.name}
            </button>
          ))}
      </div>

      <div className="log-row">
        <label className="field">
          <span>Minutes</span>
          <input
            type="number"
            min={1}
            max={1440}
            value={duration}
            onChange={(event) => setDuration(event.target.value)}
            required
          />
        </label>

        <label className="field">
          <span>Intensity</span>
          <select value={intensity} onChange={(event) => setIntensity(event.target.value as Intensity)}>
            {INTENSITIES.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
        </label>

        <label className="field grow">
          <span>Note (optional)</span>
          <input
            type="text"
            value={note}
            placeholder="Sparring, PortSwigger, reading…"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      </div>

      <div className="quick-minutes">
        {QUICK_MINUTES.map((minutes) => (
          <button
            key={minutes}
            type="button"
            className={duration === String(minutes) ? 'chip active' : 'chip'}
            onClick={() => setDuration(String(minutes))}
          >
            {formatMinutes(minutes)}
          </button>
        ))}
      </div>

      {showNodes && nodeOptions.length > 0 && (
        <div className="node-picker">
          <span className="eyebrow">Worked on (optional)</span>
          <div className="chip-row">
            {nodeOptions.slice(0, 12).map((node) => (
              <button
                key={node.id}
                type="button"
                className={nodeIds.includes(node.id) ? 'chip active' : 'chip'}
                onClick={() => toggleNode(node.id)}
                title={node.description}
              >
                {node.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {showNodes && nodeOptions.length === 0 && (
        <p className="hint">No available combat nodes right now — the session will still count for XP.</p>
      )}

      <div className="form-actions">
        <span className="hint">Auto-verified sources get a 15% bonus.</span>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Log it'}
        </button>
      </div>
    </form>
  );
}
