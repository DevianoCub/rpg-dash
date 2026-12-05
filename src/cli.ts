/**
 * Local CLI for the Life RPG hub. It talks straight to the same SQLite file
 * as the server, so importing, logging and reviewing work offline.
 *
 *   npm run rpg -- today
 *   npm run rpg -- log --domain mma --minutes 60 --note "clinch rounds"
 *   npm run rpg -- import activitywatch --days 7
 *   npm run rpg -- token create --name phone
 */
import { newActivity } from './core/activity.ts';
import { localIso } from './core/time.ts';
import { DOMAIN_MAP } from './data/domains.ts';
import type { Intensity, SourceKind } from './core/types.ts';
import {
  exportAll,
  insertActivity,
  listInboxEvents,
  openStore,
  setInboxStatus,
} from './db/store.ts';
import { buildAppState } from './server/state.ts';
import { buildSeasonReview } from './server/review.ts';
import { buildInsights, buildWeeklyReport } from './server/reports.ts';
import { buildUsageReport } from './server/usage.ts';
import { replayInboxEvent } from './server/ingest.ts';
import { createApiToken, listApiTokens, revokeApiToken } from './server/tokens.ts';
import { syncActivityWatch } from './importers/activitywatch.ts';
import { syncWakaTime } from './importers/wakatime.ts';
import { syncGitHub } from './importers/github.ts';
import { syncHtb } from './importers/htb.ts';

const dbPath = process.env.RPG_DB ?? 'data/rpg.db';
const argv = process.argv.slice(2);
const parsed = parseArgs(argv);
const command = parsed.positional[0];

const db = openStore(dbPath);

try {
  await run();
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  db.close();
}

async function run(): Promise<void> {
  switch (command) {
    case 'today':
      return printToday();
    case 'log':
      return logActivity();
    case 'review':
      return printReview();
    case 'weekly':
      return printWeekly();
    case 'insights':
      return printInsights();
    case 'tree':
      return runTree();
    case 'usage':
      return printUsage();
    case 'import':
      return runImport();
    case 'token':
      return runToken();
    case 'inbox':
      return runInbox();
    case 'export':
      return runExport();
    case 'help':
    case undefined:
      printHelp();
      return;
    default:
      throw new Error(`Unknown command: ${command}. Try "help".`);
  }
}

function printToday(): void {
  const state = buildAppState(db, flag('day'));
  const character = state.character;

  console.log('');
  console.log(`${state.day}${state.day === state.today ? '  (today)' : ''}`);
  console.log(
    `LVL ${character.level} ${character.title} · rank ${character.rank.label} · ${round(character.totalXp)} XP`,
  );
  console.log(
    `into level: ${round(character.xpIntoLevel)} / ${round(character.xpForNext)} XP · ${character.activeDays} active days`,
  );

  console.log('');
  console.log('QUESTS');
  const quests = [state.quests.keystone, ...state.quests.extras].filter(
    (quest): quest is NonNullable<typeof quest> => quest !== null,
  );
  if (quests.length === 0) console.log('  none generated');
  for (const quest of quests) {
    const mark = quest.completed ? '[x]' : quest.keystone ? '[◆]' : '[ ]';
    console.log(`  ${mark} ${quest.title}  (${quest.domainName}, +${quest.xp} XP)`);
  }

  console.log('');
  console.log('SUGGESTIONS');
  if (state.suggestions.length === 0) console.log('  no suggestions yet');
  for (const suggestion of state.suggestions) {
    console.log(`  ${suggestion.kind.padEnd(8)} ${suggestion.title}  [${suggestion.domainName}]`);
    console.log(`           ${suggestion.reason} · ${suggestion.timeCost}m`);
  }

  console.log('');
  console.log('NEXT UNLOCKS');
  if (state.nextUnlocks.length === 0) console.log('  everything reachable is started');
  for (const node of state.nextUnlocks) {
    console.log(`  T${node.tier} ${node.title}  (${node.treeName}, +${node.xpReward} XP)`);
  }

  if (state.usage.totalMinutes > 0) {
    console.log('');
    console.log('SCREEN TIME');
    console.log(`  ${formatMinutes(state.usage.totalMinutes)} over ${state.usage.days} days · ${formatMinutes(state.usage.dailyAverage)}/day`);
    for (const app of state.usage.apps.slice(0, 3)) {
      console.log(`  ${app.app.padEnd(20)} ${formatMinutes(app.minutes)}  (${app.category})`);
    }
  }
  console.log('');
}

function logActivity(): void {
  const domainId = requiredFlag('domain');
  if (!DOMAIN_MAP.has(domainId)) throw new Error(`Unknown domain: ${domainId}`);

  const durationMin = numberFlag('minutes') ?? numberFlag('duration') ?? 60;
  const intensity = (flag('intensity') ?? 'normal') as Intensity;
  const source = (flag('source') ?? 'cli') as SourceKind;
  const node = flag('node');

  const activity = newActivity({
    startedAt: flag('at') ?? localIso(),
    durationMin,
    domainId,
    intensity,
    source,
    ...(flag('note') ? { note: flag('note')! } : {}),
    ...(node ? { nodeIds: [node] } : {}),
  });

  const result = insertActivity(db, activity);
  const state = buildAppState(db, activity.day);
  console.log(
    `${result.duplicate ? 'Already logged' : 'Logged'} ${domainId} ${durationMin}m · ` +
      `${round(state.character.totalXp)} XP · LVL ${state.character.level} ${state.character.rank.label}`,
  );
}

function printReview(): void {
  const review = buildSeasonReview(db, parsed.positional[1]);
  console.log('');
  console.log(`${review.season.name} — day ${review.daysElapsed}/${review.daysTotal}`);
  console.log(`  LVL ${review.level} ${review.title} · ${round(review.totalXp)} XP · ${review.sessions} sessions`);
  console.log(`  ${review.activeDays} active days · ${Math.round(review.consistency * 100)}% consistency · best streak ${review.longestStreak}d`);
  console.log(`  ${review.questsCompleted} quests on ${review.questDays} days · ${formatMinutes(review.minutes)}`);
  console.log('');
  console.log('DOMAINS');
  for (const domain of review.domains) {
    console.log(`  ${domain.name.padEnd(18)} ${round(domain.xp).toString().padStart(6)} XP · ${formatMinutes(domain.minutes)}`);
  }
  console.log('');
  console.log('TREES');
  for (const tree of review.trees) {
    const name = tree.name.split(' — ')[0] ?? tree.name;
    console.log(`  ${name.padEnd(20)} ${tree.rank.label.padEnd(4)} ${Math.round(tree.progress * 100)}% (${tree.mastered}/${tree.total})`);
  }
  console.log('');
}

function printWeekly(): void {
  const report = buildWeeklyReport(db, {
    ...(flag('day') ? { day: flag('day')! } : {}),
  });

  if (hasFlag('json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('');
  console.log(`WEEK · ${report.label}${report.isCurrent ? '  (this week)' : ''}`);
  console.log(
    `  ${round(report.totals.xp)} XP · ${report.totals.sessions} sessions · ` +
      `${report.totals.activeDays}/${report.elapsedDays || 7} active days · ${formatMinutes(report.totals.minutes)}`,
  );
  console.log(
    `  vs last week: ${signed(report.delta.xp)} XP · ${signed(report.delta.sessions)} sessions · ` +
      `${signed(report.delta.activeDays)} active days`,
  );
  if (report.hasUsage) {
    console.log(`  screen time: ${formatMinutes(report.totals.screenMinutes)} (${signedMinutes(report.delta.screenMinutes)})`);
  }

  console.log('');
  console.log('DAILY');
  for (const day of report.daily) {
    if (day.future) continue;
    console.log(
      `  ${day.label}  ${round(day.xp).toString().padStart(6)} XP · ${formatMinutes(day.minutes).padStart(6)} · ${day.sessions} sessions`,
    );
  }

  console.log('');
  console.log('DOMAINS');
  if (report.domains.length === 0) console.log('  nothing logged this week');
  for (const domain of report.domains) {
    console.log(
      `  ${domain.name.padEnd(18)} ${round(domain.xp).toString().padStart(6)} XP · ${formatMinutes(domain.minutes)}` +
        ` · prev ${round(domain.previousXp)} XP`,
    );
  }
  console.log('');
}

function printInsights(): void {
  const insights = buildInsights(db, {
    days: numberFlag('days') ?? 28,
    ...(flag('day') ? { day: flag('day')! } : {}),
  });

  if (hasFlag('json')) {
    console.log(JSON.stringify(insights, null, 2));
    return;
  }

  console.log('');
  console.log(`PATTERNS · ${insights.fromDay} → ${insights.toDay}`);
  console.log(`  ${formatMinutes(insights.activeMinutes)} tracked · ${formatMinutes(insights.screenMinutes)} screen`);

  console.log('');
  console.log('ASSOCIATIONS');
  for (const correlation of insights.correlations) {
    if (!correlation.available) {
      console.log(`  ${correlation.label.padEnd(24)} ${correlation.detail}`);
      continue;
    }
    console.log(
      `  ${correlation.label.padEnd(24)} r=${correlation.r?.toFixed(2)} (${correlation.n} days, ${correlation.strength})`,
    );
    console.log(`    ${correlation.detail}`);
  }

  console.log('');
  console.log('WEEKDAYS (avg XP)');
  for (const day of insights.weekdays) {
    console.log(`  ${day.label.padEnd(10)} ${round(day.avgXp).toString().padStart(6)} XP · ${day.activeDays}/${day.occurrences} active`);
  }

  console.log('');
  console.log('TIME OF DAY');
  for (const bucket of insights.timeOfDay) {
    console.log(`  ${bucket.label.padEnd(16)} ${Math.round(bucket.share * 100)}% · ${bucket.sessions} sessions`);
  }

  if (insights.observations.length > 0) {
    console.log('');
    console.log('NOTES');
    for (const observation of insights.observations) console.log(`  ${observation}`);
  }
  console.log('');
}

function runTree(): void {
  const action = parsed.positional[1] ?? 'list';
  const state = buildAppState(db);

  if (action === 'list') {
    if (hasFlag('json')) {
      console.log(JSON.stringify(state.trees.map((tree) => ({
        id: tree.id,
        name: tree.name,
        domainId: tree.domainId,
        custom: tree.custom,
        rank: tree.rank,
        summary: tree.summary,
      })), null, 2));
      return;
    }
    for (const tree of state.trees) {
      const domain = state.domains.find((entry) => entry.id === tree.domainId);
      console.log(
        `${tree.rank.label.padEnd(4)} ${tree.name.padEnd(28)} ${domain?.name ?? tree.domainId}` +
          `${tree.custom ? ' · custom' : ''} · ${tree.summary.mastered}/${tree.nodes.length} mastered`,
      );
    }
    return;
  }

  if (action === 'show') {
    const treeId = parsed.positional[2];
    if (!treeId) throw new Error('Usage: tree show <treeId>');
    const tree = state.trees.find((entry) => entry.id === treeId);
    if (!tree) throw new Error(`Unknown tree: ${treeId}`);
    console.log(`${tree.name} · rank ${tree.rank.label} · ${tree.summary.mastered}/${tree.nodes.length} mastered`);
    for (const node of [...tree.nodes].sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title))) {
      const progress = node.status === 'active' || node.status === 'mastered'
        ? ` ${round(node.value)}/${node.target}`
        : '';
      console.log(`  T${String(node.tier).padStart(2)} ${node.status.padEnd(10)} ${node.title}${progress}`);
    }
    return;
  }

  throw new Error(`Unknown tree action: ${action}. Try "tree list" or "tree show <id>".`);
}

function printUsage(): void {
  const days = numberFlag('days') ?? 28;
  const report = buildUsageReport(db, {
    days,
    ...(flag('day') ? { toDay: flag('day')! } : {}),
  });

  if (hasFlag('json')) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log('');
  console.log(`SCREEN TIME · ${report.fromDay} → ${report.toDay}`);
  console.log(`  ${formatMinutes(report.totalMinutes)} total · ${formatMinutes(report.dailyAverage)}/day · ${report.activeDays}/${report.days} days`);
  console.log('');
  console.log('TOP APPS');
  if (report.apps.length === 0) console.log('  no usage imported');
  for (const app of report.apps.slice(0, 10)) {
    console.log(`  ${app.app.padEnd(24)} ${formatMinutes(app.minutes).padStart(8)}  ${app.category}`);
  }
  console.log('');
  console.log('CATEGORIES');
  for (const category of report.categories) {
    console.log(`  ${category.category.padEnd(16)} ${formatMinutes(category.minutes).padStart(8)}  ${Math.round(category.share * 100)}%`);
  }
  console.log('');
}

async function runImport(): Promise<void> {
  const source = parsed.positional[1];
  if (!source) throw new Error('Usage: import <wakatime|github|htb|activitywatch>');

  const common = {
    ...(flag('from') ? { fromDay: flag('from')! } : {}),
    ...(flag('to') ? { toDay: flag('to')! } : {}),
    ...(numberFlag('days') !== undefined ? { days: numberFlag('days')! } : {}),
    ...(flag('api-key') ? { apiKey: flag('api-key')! } : {}),
    ...(flag('user') ? { user: flag('user')! } : {}),
    ...(flag('token') ? { token: flag('token')! } : {}),
    ...(flag('url') ? { baseUrl: flag('url')! } : {}),
  };

  let result: unknown;
  switch (source) {
    case 'wakatime':
      result = await syncWakaTime(db, common as unknown as Parameters<typeof syncWakaTime>[1]);
      break;
    case 'github':
      result = await syncGitHub(db, common as unknown as Parameters<typeof syncGitHub>[1]);
      break;
    case 'htb':
      result = await syncHtb(db, common as unknown as Parameters<typeof syncHtb>[1]);
      break;
    case 'activitywatch':
      result = await syncActivityWatch(db, common as unknown as Parameters<typeof syncActivityWatch>[1]);
      break;
    default:
      throw new Error(`Unknown importer: ${source}`);
  }

  console.log(JSON.stringify(result, null, 2));
}

function runToken(): void {
  const action = parsed.positional[1] ?? 'list';

  if (action === 'create') {
    const name = parsed.positional[2] ?? flag('name') ?? 'cli';
    const token = createApiToken(db, name);
    console.log(`Created token "${token.name}" (${token.id})`);
    console.log(token.token);
    console.log('Store it now: the plaintext is not shown again.');
    return;
  }

  if (action === 'list') {
    const tokens = listApiTokens(db);
    if (hasFlag('json')) {
      console.log(JSON.stringify(tokens, null, 2));
      return;
    }
    if (tokens.length === 0) {
      console.log('No API tokens. Ingestion is open on the local hub.');
      return;
    }
    for (const token of tokens) {
      console.log(
        `${token.id}  ${token.name.padEnd(20)} ${token.scopes.padEnd(8)}` +
          `${token.revokedAt ? ' revoked' : token.lastUsedAt ? ` used ${token.lastUsedAt}` : ' unused'}`,
      );
    }
    return;
  }

  if (action === 'revoke') {
    const id = parsed.positional[2];
    if (!id) throw new Error('Usage: token revoke <id>');
    const ok = revokeApiToken(db, id);
    console.log(ok ? `Revoked ${id}` : `No active token with id ${id}`);
    return;
  }

  throw new Error(`Unknown token action: ${action}. Try create, list or revoke.`);
}

function runInbox(): void {
  const action = parsed.positional[1] ?? 'list';

  if (action === 'list') {
    const status = flag('status') ?? 'pending';
    const limit = numberFlag('limit') ?? 50;
    const events = listInboxEvents(db, { status, limit });
    if (hasFlag('json')) {
      console.log(JSON.stringify(events, null, 2));
      return;
    }
    if (events.length === 0) {
      console.log(`No ${status} inbox events.`);
      return;
    }
    for (const event of events) {
      console.log(`${event.id}  ${event.receivedAt}  ${event.source.padEnd(12)} ${event.type}`);
      if (event.error) console.log(`  error: ${event.error}`);
      console.log(`  ${JSON.stringify(event.payload).slice(0, 200)}`);
    }
    return;
  }

  if (action === 'resolve') {
    const id = parsed.positional[2];
    if (!id) throw new Error('Usage: inbox resolve <id> --status rejected');
    const status = flag('status') ?? 'rejected';
    if (status !== 'pending' && status !== 'processed' && status !== 'rejected' && status !== 'duplicate') {
      throw new Error('status must be pending, processed, rejected or duplicate');
    }
    const ok = setInboxStatus(db, id, status);
    console.log(ok ? `Marked ${id} as ${status}` : `No inbox event with id ${id}`);
    return;
  }

  if (action === 'replay') {
    const id = parsed.positional[2];
    if (!id) throw new Error('Usage: inbox replay <id>');
    const result = replayInboxEvent(db, id);
    if (!result) throw new Error(`No inbox event with id ${id}`);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  throw new Error(`Unknown inbox action: ${action}. Try list, resolve or replay.`);
}

function runExport(): void {
  const payload = exportAll(db);
  console.log(JSON.stringify(payload, null, 2));
}

function printHelp(): void {
  console.log(`
Life RPG CLI  ·  db: ${dbPath}

  today [--day YYYY-MM-DD]          character, quests, suggestions, unlocks
  log --domain <id> [--minutes 60]  log a session (also --intensity, --note, --node, --at)
  review [seasonId]                 season review
  weekly [--day YYYY-MM-DD]         week report with last-week comparison
  insights [--days 28]              correlations, weekdays and time of day
  tree list | tree show <id>        trees and node progress
  usage [--days 28] [--json]        screen time and top apps
  import <source> [--days N]        wakatime, github, htb, activitywatch
  token create --name <name>        create an ingestion token
  token list | token revoke <id>    manage tokens
  inbox list [--status pending]     parked events
  inbox replay <id>                 re-run a parked event
  inbox resolve <id> --status ...   pending, processed, rejected, duplicate
  export                            dump activities, quests and settings as JSON

Environment: RPG_DB (default data/rpg.db), WAKATIME_API_KEY, GITHUB_USER,
GITHUB_TOKEN, HTB_TOKEN.
`.trimStart());
}

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | true>;
}

function parseArgs(args: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};

  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }

    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }

    const key = arg.slice(2);
    const next = args[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      index += 1;
    } else {
      flags[key] = true;
    }
  }

  return { positional, flags };
}

function flag(key: string): string | undefined {
  const value = parsed.flags[key];
  return typeof value === 'string' ? value : undefined;
}

function hasFlag(key: string): boolean {
  return parsed.flags[key] !== undefined;
}

function requiredFlag(key: string): string {
  const value = flag(key);
  if (!value) throw new Error(`--${key} is required`);
  return value;
}

function numberFlag(key: string): number | undefined {
  const value = flag(key);
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`--${key} must be a number`);
  return number;
}

function round(value: number): number {
  return Math.round(value);
}

function signed(value: number): string {
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function signedMinutes(value: number): string {
  if (Math.round(value) === 0) return 'no change';
  return `${value > 0 ? '+' : '−'}${formatMinutes(Math.abs(value))}`;
}

function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
