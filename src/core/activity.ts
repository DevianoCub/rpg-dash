import type { Activity, Intensity, SourceKind } from './types.ts';
import { FORMULA_VERSION, dayKey, isVerifiedSource } from './xp.ts';

export interface NewActivityInput {
  startedAt: string;
  durationMin: number;
  domainId: string;
  intensity?: Intensity;
  source?: SourceKind;
  sourceRef?: string;
  subdomain?: string;
  note?: string;
  metrics?: Record<string, number | string | boolean>;
  nodeIds?: string[];
  verified?: boolean;
  id?: string;
}

/** Normalizes input from the CLI, the API and tests into a valid Activity. */
export function newActivity(input: NewActivityInput): Activity {
  if (!Number.isFinite(input.durationMin) || input.durationMin <= 0) {
    throw new Error(`durationMin must be a positive number, got ${input.durationMin}`);
  }
  const source = input.source ?? 'manual';
  return {
    id: input.id ?? globalThis.crypto.randomUUID(),
    startedAt: input.startedAt,
    day: dayKey(input.startedAt),
    durationMin: Math.round(input.durationMin),
    domainId: input.domainId,
    subdomain: input.subdomain,
    intensity: input.intensity ?? 'normal',
    source,
    sourceRef: input.sourceRef,
    verified: input.verified ?? isVerifiedSource(source),
    note: input.note,
    metrics: input.metrics,
    nodeIds: input.nodeIds,
    formulaVersion: FORMULA_VERSION,
  };
}
