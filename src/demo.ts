/**
 * Phase A demo: runs three weeks of synthetic life through the real engine
 * and prints the character sheet. No database, no UI — just the maths.
 *
 *   npm run demo
 */
import { newActivity } from './core/activity.ts';
import { attributeScore, closeDay, FORMULA_VERSION } from './core/xp.ts';
import { levelFromXp } from './core/level.ts';
import { buildUnlockContext, applyActivity, nextBestNodes, resolveAvailability } from './core/progress.ts';
import { buildDailyQuests } from './core/quests.ts';
import { balanceIndex, consistency, focusRatio, regretFlags } from './core/analytics.ts';
import type { Activity, AttributeXp, LedgerEntry, NodeProgress } from './core/types.ts';
import { ATTRIBUTE_IDS, ATTRIBUTE_NAMES, emptyAttributeXp } from './core/types.ts';
import { CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from './data/domains.ts';
import { COMBAT_NODES, COMBAT_NODE_MAP } from './data/trees/combat.ts';
import { QUEST_TEMPLATES } from './data/quests.ts';

const START_DAY = '2026-11-10';
const TOTAL_DAYS = 21;
const TODAY = '2026-11-30';

const activities: Activity[] = [];
const progress = new Map<string, NodeProgress>();
let attributeXp: AttributeXp = emptyAttributeXp();
let totalXp = 0;
let totalGold = 0;
const minutesByDomain: Record<string, number> = {};
const ledger: LedgerEntry[] = [];
const activeDays = new Set<string>();

function addDays(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function iso(day: string, hour: number, minute = 0): string {
  return `${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+03:00`;
}

function pickTrainingNodes(limit = 2): string[] {
  return COMBAT_NODES
    .filter((node) => {
      const entry = progress.get(node.id);
      return entry?.status === 'available' || entry?.status === 'active';
    })
    .sort((a, b) => {
      const pa = progress.get(a.id);
      const pb = progress.get(b.id);
      const ratioA = pa ? pa.value / a.target : 0;
      const ratioB = pb ? pb.value / b.target : 0;
      return a.tier - b.tier || ratioA - ratioB || a.id.localeCompare(b.id);
    })
    .slice(0, limit)
    .map((node) => node.id);
}

// Tier 0 nodes have no prerequisites, so they are available before day one.
resolveAvailability(
  COMBAT_NODES,
  progress,
  buildUnlockContext({ progress, attributeXp, minutesByDomain }),
);

for (let index = 0; index < TOTAL_DAYS; index++) {
  const day = addDays(START_DAY, index);
  const dayActivities: Activity[] = [];

  const mmaSessions = index % 4 === 3 ? 2 : 1;
  for (let session = 0; session < mmaSessions; session++) {
    const nodes = pickTrainingNodes(2);
    const activity = newActivity({
      id: `demo-${day}-mma-${session}`,
      startedAt: iso(day, session === 0 ? 8 : 18),
      durationMin: session === 0 ? 60 + (index % 3) * 15 : 45,
      domainId: 'mma',
      intensity: session === 0 ? 'hard' : 'normal',
      note: 'Synthetic training session',
      nodeIds: nodes,
      metrics: { rounds: 4 + (index % 3) },
    });
    dayActivities.push(activity);
    applyActivity(activity, COMBAT_NODE_MAP, progress);
  }

  dayActivities.push(
    newActivity({
      id: `demo-${day}-cyber`,
      startedAt: iso(day, 11),
      durationMin: 30 + (index % 4) * 15,
      domainId: 'cyber',
      intensity: index % 3 === 0 ? 'hard' : 'normal',
      source: 'manual',
      note: 'PortSwigger / HTB practice',
    }),
  );

  if (index % 2 === 0) {
    dayActivities.push(
      newActivity({
        id: `demo-${day}-reading`,
        startedAt: iso(day, 21),
        durationMin: 25,
        domainId: 'reading',
        intensity: 'light',
        metrics: { pages: 22 },
      }),
    );
  }

  if (index % 3 === 0) {
    dayActivities.push(
      newActivity({
        id: `demo-${day}-programming`,
        startedAt: iso(day, 14),
        durationMin: 50,
        domainId: 'programming',
        intensity: 'normal',
      }),
    );
  }

  if (index % 4 === 1) {
    dayActivities.push(
      newActivity({
        id: `demo-${day}-strength`,
        startedAt: iso(day, 17),
        durationMin: 35,
        domainId: 'strength',
        intensity: 'normal',
      }),
    );
  }

  if (index % 7 === 6) {
    dayActivities.push(
      newActivity({
        id: `demo-${day}-social`,
        startedAt: iso(day, 19),
        durationMin: 20,
        domainId: 'social',
        intensity: 'normal',
      }),
    );
  }

  const result = closeDay(day, dayActivities, {
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
  });

  activities.push(...dayActivities);
  ledger.push(...result.entries);
  totalXp += result.totalXp;
  totalGold += result.totalGold;
  for (const attributeId of ATTRIBUTE_IDS) {
    attributeXp[attributeId] += result.attributeXp[attributeId];
  }
  for (const [domainId, minutes] of Object.entries(result.minutesByDomain)) {
    minutesByDomain[domainId] = (minutesByDomain[domainId] ?? 0) + minutes;
  }
  activeDays.add(day);

  resolveAvailability(
    COMBAT_NODES,
    progress,
    buildUnlockContext({ progress, attributeXp, minutesByDomain }),
  );
}

// ── Reporting ───────────────────────────────────────────────────────
function bar(value: number, max = 100, width = 10): string {
  const filled = Math.max(0, Math.min(width, Math.round((value / max) * width)));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function line(label: string, value: string): string {
  return `${label.padEnd(14)}${value}`;
}

const level = levelFromXp(totalXp);
const header = `JUPY · LVL ${level.level} ${level.title} · ${Math.round(totalXp)} XP`;
const lastActivityDay: Record<string, string> = {};
for (const activity of activities) lastActivityDay[activity.domainId] = activity.day;

const sessionsLast7d: Record<string, number> = {};
const weekStart = addDays(TODAY, -6);
for (const activity of activities) {
  if (activity.day >= weekStart) {
    sessionsLast7d[activity.domainId] = (sessionsLast7d[activity.domainId] ?? 0) + 1;
  }
}

const quests = buildDailyQuests(QUEST_TEMPLATES, {
  day: TODAY,
  level: level.level,
  season: CURRENT_SEASON,
  domains: DOMAIN_MAP,
  lastActivityDay,
  sessionsLast7d,
  completedTemplateIds: new Set(),
});

const regrets = regretFlags(DOMAINS, lastActivityDay, TODAY, 14, 4);
const activeNodes = COMBAT_NODES.filter((node) => progress.get(node.id)?.status === 'active');
const masteredNodes = COMBAT_NODES.filter((node) => progress.get(node.id)?.status === 'mastered');
const availableNodes = COMBAT_NODES.filter((node) => progress.get(node.id)?.status === 'available');

console.log('');
console.log('═'.repeat(header.length + 4));
console.log(`  ${header}`);
console.log('═'.repeat(header.length + 4));
console.log(line('Season', `${CURRENT_SEASON.name} (${CURRENT_SEASON.focusDomains.join(' + ')})`));
console.log(line('Next level', `${Math.round(level.xpIntoLevel)} / ${level.xpForNext} XP (${Math.round(level.progress * 100)}%)`));
console.log(line('Gold', String(Math.round(totalGold))));
console.log(line('Formula', `v${FORMULA_VERSION}`));
console.log('');

console.log('ATTRIBUTES');
for (const attributeId of ATTRIBUTE_IDS) {
  const score = attributeScore(attributeXp[attributeId]);
  console.log(
    `  ${attributeId.padEnd(4)} ${bar(score)} ${String(Math.round(score)).padStart(3)}   ${ATTRIBUTE_NAMES[attributeId]}`,
  );
}
console.log('');

console.log('ANALYTICS (21 days)');
console.log(line('  Focus ratio', `${Math.round(focusRatio(minutesByDomain, CURRENT_SEASON.focusDomains) * 100)}%`));
console.log(line('  Balance', `${Math.round(balanceIndex(minutesByDomain) * 100)}%`));
console.log(line('  Consistency', `${Math.round(consistency(activeDays.size, TOTAL_DAYS) * 100)}%`));
console.log(line('  Ledger rows', String(ledger.length)));
console.log('');

console.log('TIME LEDGER');
const sortedMinutes = Object.entries(minutesByDomain).sort((a, b) => b[1] - a[1]);
for (const [domainId, minutes] of sortedMinutes) {
  const domain = DOMAIN_MAP.get(domainId);
  const hours = (minutes / 60).toFixed(1).padStart(5);
  console.log(`  ${hours} h  ${(domain?.name ?? domainId).padEnd(24)} ${bar(minutes, sortedMinutes[0]?.[1] ?? 1, 16)}`);
}
console.log('');

console.log('COMBAT TREE');
console.log(line('  Mastered', String(masteredNodes.length)));
console.log(line('  Active', String(activeNodes.length)));
console.log(line('  Available', String(availableNodes.length)));
console.log('  Next unlocks:');
for (const node of nextBestNodes(COMBAT_NODES, progress, 3)) {
  console.log(`  → tier ${node.tier}  ${node.title}  (+${node.xpReward} XP)`);
}
console.log('');

if (activeNodes.length > 0) {
  console.log('IN PROGRESS');
  for (const node of activeNodes.slice(0, 4)) {
    const entry = progress.get(node.id);
    if (!entry) continue;
    console.log(`  ${node.title.padEnd(34)} ${bar(entry.value, node.target, 12)} ${Math.round(entry.value)}/${node.target}`);
  }
  console.log('');
}

console.log(`TODAY · ${TODAY}`);
if (quests.keystone) {
  const domain = DOMAIN_MAP.get(quests.keystone.domainId);
  console.log(`  ◆ KEYSTONE  ${quests.keystone.template.title}  (${domain?.name})  +${quests.keystone.template.xpBase} XP`);
}
for (const extra of quests.extras) {
  const domain = DOMAIN_MAP.get(extra.domainId);
  console.log(`  ◇ ${extra.title.padEnd(40)} (${domain?.name})  +${extra.xpBase} XP`);
}
console.log('');

if (regrets.length > 0) {
  console.log('REGRET FLAGS (priority ≥ 4, 14+ days idle)');
  for (const flag of regrets) {
    const domain = DOMAIN_MAP.get(flag.domainId);
    console.log(`  ⚠ ${domain?.name ?? flag.domainId}: ${flag.never ? 'never logged' : `${flag.daysSince} days`}`);
  }
  console.log('');
}
