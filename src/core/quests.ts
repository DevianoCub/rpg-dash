import type { Domain, QuestScope, QuestTemplate, Season } from './types.ts';

export interface QuestContext {
  day: string;
  level: number;
  season: Season;
  domains: ReadonlyMap<string, Domain>;
  /** Last day the domain had any activity, keyed by domain id. */
  lastActivityDay: Readonly<Record<string, string | undefined>>;
  /** Sessions in the last 7 days, keyed by domain id. */
  sessionsLast7d: Readonly<Record<string, number | undefined>>;
  /** Templates completed inside their cooldown window. */
  completedTemplateIds: ReadonlySet<string>;
  /** Extra entropy for rerolls. Same salt + day = same result. */
  salt?: string;
}

export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Small deterministic PRNG so the daily quest set is stable for a given day. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRng(...parts: Array<string | number>): () => number {
  return mulberry32(hashString(parts.join('|')));
}

export function daysBetween(fromDay: string, toDay: string): number {
  const from = Date.parse(`${fromDay}T00:00:00Z`);
  const to = Date.parse(`${toDay}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) {
    throw new Error(`Invalid day key: ${fromDay} -> ${toDay}`);
  }
  return Math.round((to - from) / 86_400_000);
}

export function neglectScore(lastActivityDay: string | undefined, day: string): number {
  const daysSince = lastActivityDay ? Math.max(0, daysBetween(lastActivityDay, day)) : 30;
  return Math.min(1, daysSince / 10) + 0.15;
}

/**
 * Quest weight. Neglect pushes you toward what you have been avoiding,
 * freshness prevents the same domain from showing up every single day,
 * focus and priority express intent.
 */
export function questWeight(template: QuestTemplate, ctx: QuestContext): number {
  if (!template.active) return 0;
  if (ctx.level < template.minLevel) return 0;
  if (ctx.completedTemplateIds.has(template.id)) return 0;

  const domain = ctx.domains.get(template.domainId);
  if (!domain || domain.status === 'archived') return 0;

  const neglect = neglectScore(ctx.lastActivityDay[domain.id], ctx.day);
  const freshness = 1 / (1 + (ctx.sessionsLast7d[domain.id] ?? 0) / 3);
  const focus = ctx.season.focusDomains.includes(domain.id) ? 1.6 : 0.8;

  return neglect * freshness * focus * domain.priority * template.weight;
}

function weightedPick<T>(items: readonly T[], weightOf: (item: T) => number, rng: () => number): T | undefined {
  if (items.length === 0) return undefined;
  const weights = items.map(weightOf);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];

  let ticket = rng() * total;
  for (let index = 0; index < items.length; index++) {
    ticket -= weights[index] ?? 0;
    if (ticket < 0) return items[index];
  }
  return items[items.length - 1];
}

export function pickScope(
  templates: readonly QuestTemplate[],
  ctx: QuestContext,
  scope: QuestScope,
  count: number,
  exclude: ReadonlySet<string> = new Set(),
): QuestTemplate[] {
  const rng = seededRng(ctx.day, scope, ctx.salt ?? 'base');
  const pool = templates.filter((template) => template.scope === scope && !exclude.has(template.id));
  const picked: QuestTemplate[] = [];
  const taken = new Set(exclude);

  for (let index = 0; index < count; index++) {
    const candidates = pool.filter((template) => !taken.has(template.id));
    if (candidates.length === 0) break;
    const choice = weightedPick(candidates, (template) => questWeight(template, ctx), rng);
    if (!choice) break;
    picked.push(choice);
    taken.add(choice.id);
  }

  return picked;
}

export interface Keystone {
  domainId: string;
  template: QuestTemplate;
}

/**
 * The keystone is the one quest that matters today: it comes from the most
 * neglected focus domain, so the RNG cannot let you coast on your favourite hobby.
 */
export function pickKeystone(templates: readonly QuestTemplate[], ctx: QuestContext): Keystone | undefined {
  const focusDomains = ctx.season.focusDomains
    .map((id) => ctx.domains.get(id))
    .filter((domain): domain is Domain => Boolean(domain) && domain?.status !== 'archived');

  const candidates = focusDomains.length > 0
    ? focusDomains
    : [...ctx.domains.values()].filter((domain) => domain.status === 'active');

  if (candidates.length === 0) return undefined;

  const rng = seededRng(ctx.day, 'keystone', ctx.salt ?? 'base');
  const scored = candidates
    .map((domain) => ({
      domain,
      score: neglectScore(ctx.lastActivityDay[domain.id], ctx.day) * domain.priority,
    }))
    .sort((a, b) => b.score - a.score);

  const best = scored[0];
  if (!best) return undefined;

  const topScore = best.score;
  const tied = scored.filter((entry) => Math.abs(entry.score - topScore) < 1e-9);
  const chosen = tied.length > 1 ? tied[Math.floor(rng() * tied.length)] : best;
  if (!chosen) return undefined;

  const domainTemplates = templates.filter(
    (template) => template.scope === 'daily' && template.domainId === chosen.domain.id,
  );
  const template = weightedPick(
    domainTemplates,
    (candidate) => questWeight(candidate, ctx) || candidate.weight,
    rng,
  );

  return template ? { domainId: chosen.domain.id, template } : undefined;
}

export interface DailyQuests {
  keystone?: Keystone;
  extras: QuestTemplate[];
}

export function buildDailyQuests(
  templates: readonly QuestTemplate[],
  ctx: QuestContext,
  extrasCount = 2,
): DailyQuests {
  const keystone = pickKeystone(templates, ctx);
  const exclude = new Set<string>(keystone ? [keystone.template.id] : []);
  const extras = pickScope(templates, ctx, 'daily', extrasCount, exclude);
  return keystone ? { keystone, extras } : { extras };
}

export function rerollDaily(
  templates: readonly QuestTemplate[],
  ctx: QuestContext,
  exclude: ReadonlySet<string>,
  attempt: number,
): QuestTemplate[] {
  return pickScope(templates, { ...ctx, salt: `reroll-${attempt}` }, 'daily', 1, exclude);
}
