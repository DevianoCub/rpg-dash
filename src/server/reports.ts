import type { DatabaseSync } from 'node:sqlite';
import type {
  CorrelationView,
  InsightsView,
  TimeOfDayView,
  WeekTotalsView,
  WeekdayPatternView,
  WeeklyDayView,
  WeeklyDomainView,
  WeeklyReport,
} from '../shared/api.ts';
import type { Activity } from '../core/types.ts';
import { CURRENT_SEASON, DOMAIN_ATTRIBUTES, DOMAIN_MAP } from '../data/domains.ts';
import { buildWorldState } from '../core/world.ts';
import { balanceIndex, consistency, focusRatio, pearson } from '../core/analytics.ts';
import { daysBetween } from '../core/quests.ts';
import { addDays, dayRange, isDayKey, startOfWeek, todayKey } from '../core/time.ts';
import { listActivities, listAllQuestCompletions, listAppUsage } from '../db/store.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LABELS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DISTRACTION_CATEGORIES = new Set(['social', 'video', 'games']);
const MIN_CORRELATION_DAYS = 10;

export interface DailyPoint {
  day: string;
  xp: number;
  gold: number;
  minutes: number;
  sessions: number;
  quests: number;
  minutesByDomain: Record<string, number>;
  xpByDomain: Record<string, number>;
  sessionsByDomain: Record<string, number>;
  screenMinutes: number;
  distractionMinutes: number;
  inputMinutes: number;
  outputMinutes: number;
}

export interface ReportOptions {
  /** Any day inside the week to report. Defaults to today. */
  day?: string;
  /** Override for deterministic tests. */
  today?: string;
}

export interface InsightsOptions {
  days?: number;
  day?: string;
  today?: string;
}

/**
 * Builds one row per calendar day from immutable activities, quests and app
 * usage. Weekly reports and insights both read from this, so they can never
 * disagree about what happened on a given day.
 */
export function buildDailyPoints(
  db: DatabaseSync,
  fromDay: string,
  toDay: string,
): { points: DailyPoint[]; hasUsage: boolean } {
  const activities = listActivities(db);
  const completions = listAllQuestCompletions(db);
  const world = buildWorldState({
    activities,
    completedQuests: completions.map((quest) => ({
      day: quest.day,
      domainId: quest.domainId,
      xp: quest.xp,
    })),
    domains: DOMAIN_MAP,
    season: CURRENT_SEASON,
    domainAttributes: DOMAIN_ATTRIBUTES,
    today: toDay,
  });

  const usageRows = listAppUsage(db, fromDay, toDay);
  const usageByDay = new Map<string, { screen: number; distraction: number }>();
  for (const row of usageRows) {
    const entry = usageByDay.get(row.day) ?? { screen: 0, distraction: 0 };
    entry.screen += row.minutes;
    if (DISTRACTION_CATEGORIES.has(row.category ?? 'other')) entry.distraction += row.minutes;
    usageByDay.set(row.day, entry);
  }

  const sessionsByDay = new Map<string, number>();
  const sessionsByDomain = new Map<string, Map<string, number>>();
  for (const activity of activities) {
    if (activity.day < fromDay || activity.day > toDay) continue;
    sessionsByDay.set(activity.day, (sessionsByDay.get(activity.day) ?? 0) + 1);
    const byDomain = sessionsByDomain.get(activity.day) ?? new Map<string, number>();
    byDomain.set(activity.domainId, (byDomain.get(activity.domainId) ?? 0) + 1);
    sessionsByDomain.set(activity.day, byDomain);
  }

  const questsByDay = new Map<string, { count: number; xp: number; gold: number; byDomain: Record<string, number> }>();
  for (const quest of completions) {
    if (quest.day < fromDay || quest.day > toDay) continue;
    const entry = questsByDay.get(quest.day) ?? { count: 0, xp: 0, gold: 0, byDomain: {} };
    entry.count += 1;
    entry.xp += quest.xp;
    entry.gold += quest.gold;
    entry.byDomain[quest.domainId] = (entry.byDomain[quest.domainId] ?? 0) + quest.xp;
    questsByDay.set(quest.day, entry);
  }

  const points = dayRange(fromDay, toDay).map((day): DailyPoint => {
    const close = world.dayCloses.get(day);
    const quests = questsByDay.get(day);
    const minutesByDomain = { ...(close?.minutesByDomain ?? {}) };

    const xpByDomain: Record<string, number> = {};
    for (const entry of close?.entries ?? []) {
      xpByDomain[entry.domainId] = round1((xpByDomain[entry.domainId] ?? 0) + entry.xp);
    }
    for (const [domainId, xp] of Object.entries(quests?.byDomain ?? {})) {
      xpByDomain[domainId] = round1((xpByDomain[domainId] ?? 0) + xp);
    }

    const usage = usageByDay.get(day);
    const domainSessions = sessionsByDomain.get(day);

    return {
      day,
      xp: round1((close?.totalXp ?? 0) + (quests?.xp ?? 0)),
      gold: round1((close?.totalGold ?? 0) + (quests?.gold ?? 0)),
      minutes: round1(sum(Object.values(minutesByDomain))),
      sessions: sessionsByDay.get(day) ?? 0,
      quests: quests?.count ?? 0,
      minutesByDomain,
      xpByDomain,
      sessionsByDomain: domainSessions ? Object.fromEntries(domainSessions) : {},
      screenMinutes: usage?.screen ?? 0,
      distractionMinutes: usage?.distraction ?? 0,
      inputMinutes: ioMinutes(minutesByDomain, 'input'),
      outputMinutes: ioMinutes(minutesByDomain, 'output'),
    };
  });

  return { points, hasUsage: usageRows.length > 0 };
}

export function buildWeeklyReport(db: DatabaseSync, options: ReportOptions = {}): WeeklyReport {
  const today = options.today ?? todayKey();
  const requested = options.day ?? today;
  if (!isDayKey(requested) || !isDayKey(today)) throw new Error('day must be YYYY-MM-DD');

  const weekStart = startOfWeek(requested);
  const weekEnd = addDays(weekStart, 6);
  const previousStart = addDays(weekStart, -7);
  const isCurrent = weekStart <= today && today <= weekEnd;
  const isPast = today > weekEnd;
  const elapsedDays = isCurrent ? daysBetween(weekStart, today) + 1 : isPast ? 7 : 0;
  const currentEnd = isCurrent ? today : isPast ? weekEnd : addDays(weekStart, -1);
  const previousEnd = elapsedDays > 0 ? addDays(previousStart, elapsedDays - 1) : addDays(previousStart, -1);

  const { points, hasUsage } = buildDailyPoints(db, previousStart, weekEnd);
  const pointMap = new Map(points.map((point) => [point.day, point]));
  const currentPoints = points.filter((point) => point.day >= weekStart && point.day <= currentEnd);
  const previousPoints = elapsedDays > 0
    ? points.filter((point) => point.day >= previousStart && point.day <= previousEnd)
    : [];

  const totals = sumPoints(currentPoints);
  const previous = sumPoints(previousPoints);

  const domainStats = new Map<string, WeeklyDomainView>();
  const ensureDomain = (domainId: string): WeeklyDomainView => {
    const existing = domainStats.get(domainId);
    if (existing) return existing;
    const domain = DOMAIN_MAP.get(domainId);
    const created: WeeklyDomainView = {
      domainId,
      name: domain?.name ?? domainId,
      color: domain?.color ?? '#8b8f9a',
      xp: 0,
      minutes: 0,
      sessions: 0,
      previousXp: 0,
      share: 0,
    };
    domainStats.set(domainId, created);
    return created;
  };

  for (const point of currentPoints) {
    for (const [domainId, xp] of Object.entries(point.xpByDomain)) ensureDomain(domainId).xp += xp;
    for (const [domainId, minutes] of Object.entries(point.minutesByDomain)) ensureDomain(domainId).minutes += minutes;
    for (const [domainId, sessions] of Object.entries(point.sessionsByDomain)) ensureDomain(domainId).sessions += sessions;
  }
  for (const point of previousPoints) {
    for (const [domainId, xp] of Object.entries(point.xpByDomain)) ensureDomain(domainId).previousXp += xp;
  }

  const domains = [...domainStats.values()]
    .map((domain) => ({
      ...domain,
      xp: round1(domain.xp),
      minutes: round1(domain.minutes),
      previousXp: round1(domain.previousXp),
      share: totals.xp > 0 ? round4(domain.xp / totals.xp) : 0,
    }))
    .filter((domain) => domain.xp > 0 || domain.minutes > 0 || domain.sessions > 0)
    .sort((a, b) => b.xp - a.xp);

  const daily: WeeklyDayView[] = dayRange(weekStart, weekEnd).map((day) => {
    const point = pointMap.get(day);
    return {
      day,
      label: WEEKDAYS[weekdayIndex(day)] ?? day,
      xp: point?.xp ?? 0,
      minutes: point?.minutes ?? 0,
      sessions: point?.sessions ?? 0,
      quests: point?.quests ?? 0,
      future: day > today,
      today: day === today,
    };
  });

  let best: DailyPoint | null = null;
  for (const point of currentPoints) {
    if (point.xp > (best?.xp ?? 0)) best = point;
  }

  const minutesByDomain: Record<string, number> = {};
  for (const point of currentPoints) {
    for (const [domainId, minutes] of Object.entries(point.minutesByDomain)) {
      minutesByDomain[domainId] = (minutesByDomain[domainId] ?? 0) + minutes;
    }
  }

  return {
    day: requested,
    today,
    weekStart,
    weekEnd,
    label: `${shortDay(weekStart)} – ${shortDay(weekEnd)}`,
    isCurrent,
    elapsedDays,
    totals,
    previous,
    delta: {
      xp: round1(totals.xp - previous.xp),
      minutes: round1(totals.minutes - previous.minutes),
      sessions: totals.sessions - previous.sessions,
      activeDays: totals.activeDays - previous.activeDays,
      quests: totals.quests - previous.quests,
      screenMinutes: round1(totals.screenMinutes - previous.screenMinutes),
    },
    domains,
    daily,
    bestDay: best
      ? {
          day: best.day,
          label: WEEKDAY_LABELS[weekdayIndex(best.day)] ?? best.day,
          xp: best.xp,
          minutes: best.minutes,
        }
      : null,
    focusRatio: focusRatio(minutesByDomain, CURRENT_SEASON.focusDomains),
    balance: balanceIndex(minutesByDomain),
    consistency: consistency(totals.activeDays, Math.max(1, elapsedDays)),
    hasData: totals.sessions > 0 || totals.quests > 0 || totals.screenMinutes > 0,
    hasUsage,
  };
}

export function buildInsights(db: DatabaseSync, options: InsightsOptions = {}): InsightsView {
  const today = options.today ?? todayKey();
  const requested = options.day ?? today;
  if (!isDayKey(requested) || !isDayKey(today)) throw new Error('day must be YYYY-MM-DD');

  const toDay = requested > today ? today : requested;
  const windowDays = Math.min(180, Math.max(7, Math.round(options.days ?? 28)));
  const fromDay = addDays(toDay, -(windowDays - 1));
  const { points, hasUsage } = buildDailyPoints(db, fromDay, toDay);

  const usagePoints = points.filter((point) => point.screenMinutes > 0);
  const correlations = [
    makeCorrelation(
      'screen-xp',
      'Screen time vs XP',
      usagePoints.map((point) => point.screenMinutes),
      usagePoints.map((point) => point.xp),
      'screenXp',
    ),
    makeCorrelation(
      'distraction-xp',
      'Distraction vs XP',
      usagePoints.map((point) => point.distractionMinutes),
      usagePoints.map((point) => point.xp),
      'distractionXp',
    ),
    makeCorrelation(
      'screen-active',
      'Screen time vs training',
      usagePoints.map((point) => point.screenMinutes),
      usagePoints.map((point) => point.minutes),
      'screenActive',
    ),
    makeCorrelation(
      'input-output',
      'Input vs output',
      points.map((point) => point.inputMinutes),
      points.map((point) => point.outputMinutes),
      'inputOutput',
    ),
  ];

  const weekdays = buildWeekdayPattern(points);
  const timeOfDay = buildTimeOfDay(listActivities(db), fromDay, toDay);

  const inputMinutes = round1(sum(points.map((point) => point.inputMinutes)));
  const outputMinutes = round1(sum(points.map((point) => point.outputMinutes)));
  const screenMinutes = round1(sum(points.map((point) => point.screenMinutes)));
  const distractionMinutes = round1(sum(points.map((point) => point.distractionMinutes)));
  const activeMinutes = round1(sum(points.map((point) => point.minutes)));
  const totalSessions = sum(points.map((point) => point.sessions));

  const observations: string[] = [];
  const ranked = weekdays
    .filter((entry) => entry.occurrences > 0 && entry.avgXp > 0)
    .sort((a, b) => b.avgXp - a.avgXp);
  const strongest = ranked[0];
  if (strongest) {
    observations.push(`${strongest.label} is your strongest day (avg ${Math.round(strongest.avgXp)} XP).`);
  }
  const quietest = ranked[ranked.length - 1];
  if (quietest && strongest && quietest.day !== strongest.day) {
    observations.push(`${quietest.label} is the quietest (avg ${Math.round(quietest.avgXp)} XP).`);
  }

  const peak = [...timeOfDay].filter((entry) => entry.sessions > 0).sort((a, b) => b.sessions - a.sessions)[0];
  if (peak) observations.push(`Most sessions start in the ${peak.label.split(' ')[0]?.toLowerCase() ?? 'day'}.`);

  if (inputMinutes > 0 || outputMinutes > 0) {
    observations.push(
      `Input vs output: ${formatMinutes(inputMinutes)} reading/course vs ${formatMinutes(outputMinutes)} hands-on.`,
    );
  }
  if (totalSessions === 0) observations.push('Log a few sessions to unlock weekday and time-of-day patterns.');
  if (!hasUsage) observations.push('Sync ActivityWatch to unlock screen-time associations.');

  return {
    fromDay,
    toDay,
    windowDays,
    hasUsage,
    correlations,
    weekdays,
    timeOfDay,
    observations,
    inputMinutes,
    outputMinutes,
    inputOutput: outputMinutes > 0 ? round2(inputMinutes / outputMinutes) : null,
    screenMinutes,
    distractionMinutes,
    activeMinutes,
  };
}

function sumPoints(points: readonly DailyPoint[]): WeekTotalsView {
  let xp = 0;
  let gold = 0;
  let minutes = 0;
  let sessions = 0;
  let activeDays = 0;
  let quests = 0;
  let questDays = 0;
  let screenMinutes = 0;
  let distractionMinutes = 0;

  for (const point of points) {
    xp += point.xp;
    gold += point.gold;
    minutes += point.minutes;
    sessions += point.sessions;
    quests += point.quests;
    screenMinutes += point.screenMinutes;
    distractionMinutes += point.distractionMinutes;
    if (point.sessions > 0) activeDays += 1;
    if (point.quests > 0) questDays += 1;
  }

  return {
    xp: round1(xp),
    gold: round1(gold),
    minutes: round1(minutes),
    sessions,
    activeDays,
    quests,
    questDays,
    screenMinutes: round1(screenMinutes),
    distractionMinutes: round1(distractionMinutes),
  };
}

function buildWeekdayPattern(points: readonly DailyPoint[]): WeekdayPatternView[] {
  const buckets = WEEKDAYS.map((label, index) => ({
    day: label,
    label: WEEKDAY_LABELS[index] ?? label,
    occurrences: 0,
    activeDays: 0,
    sessions: 0,
    xp: 0,
    minutes: 0,
  }));

  for (const point of points) {
    const bucket = buckets[weekdayIndex(point.day)];
    if (!bucket) continue;
    bucket.occurrences += 1;
    bucket.sessions += point.sessions;
    bucket.xp += point.xp;
    bucket.minutes += point.minutes;
    if (point.sessions > 0) bucket.activeDays += 1;
  }

  return buckets.map((bucket) => ({
    day: bucket.day,
    label: bucket.label,
    occurrences: bucket.occurrences,
    activeDays: bucket.activeDays,
    sessions: bucket.sessions,
    avgXp: bucket.occurrences > 0 ? round1(bucket.xp / bucket.occurrences) : 0,
    avgMinutes: bucket.occurrences > 0 ? round1(bucket.minutes / bucket.occurrences) : 0,
  }));
}

function buildTimeOfDay(
  activities: readonly Activity[],
  fromDay: string,
  toDay: string,
): TimeOfDayView[] {
  const definitions: Array<{ id: TimeOfDayView['id']; label: string; from: number; to: number }> = [
    { id: 'morning', label: 'Morning 06–11', from: 6, to: 11 },
    { id: 'afternoon', label: 'Afternoon 12–17', from: 12, to: 17 },
    { id: 'evening', label: 'Evening 18–23', from: 18, to: 23 },
    { id: 'night', label: 'Night 00–05', from: 0, to: 5 },
  ];

  const buckets = definitions.map((definition) => ({ ...definition, sessions: 0, minutes: 0 }));
  let totalSessions = 0;

  for (const activity of activities) {
    if (activity.day < fromDay || activity.day > toDay) continue;
    const hour = new Date(activity.startedAt).getHours();
    const bucket = buckets.find((entry) => hour >= entry.from && hour <= entry.to);
    if (!bucket) continue;
    bucket.sessions += 1;
    bucket.minutes += activity.durationMin;
    totalSessions += 1;
  }

  return buckets.map((bucket) => ({
    id: bucket.id,
    label: bucket.label,
    sessions: bucket.sessions,
    minutes: bucket.minutes,
    share: totalSessions > 0 ? round4(bucket.sessions / totalSessions) : 0,
  }));
}

function makeCorrelation(
  id: string,
  label: string,
  xs: readonly number[],
  ys: readonly number[],
  kind: 'screenXp' | 'distractionXp' | 'screenActive' | 'inputOutput',
): CorrelationView {
  const n = Math.min(xs.length, ys.length);
  const r = n >= MIN_CORRELATION_DAYS ? pearson(xs.slice(0, n), ys.slice(0, n)) : null;
  const available = r !== null;
  const direction = correlationDirection(r);
  const strength = correlationStrength(r, available);

  return {
    id,
    label,
    detail: correlationDetail(kind, r, available, n),
    r: r === null ? null : round2(r),
    n,
    strength,
    direction,
    available,
  };
}

function correlationDetail(
  kind: 'screenXp' | 'distractionXp' | 'screenActive' | 'inputOutput',
  r: number | null,
  available: boolean,
  n: number,
): string {
  if (!available && n < MIN_CORRELATION_DAYS) {
    return `Need at least ${MIN_CORRELATION_DAYS} days of data (have ${n}).`;
  }
  if (!available) return 'Not enough variation yet to say anything useful.';

  const strongEnough = r !== null && Math.abs(r) >= 0.2;
  switch (kind) {
    case 'screenXp':
      if (!strongEnough) return 'No clear link between screen time and XP yet.';
      return r! < 0
        ? 'Higher screen-time days tend to line up with lower XP.'
        : 'Screen-heavy days also tend to be higher-XP days.';
    case 'distractionXp':
      if (!strongEnough) return 'No clear link between distraction and XP yet.';
      return r! < 0
        ? 'More social/video/game time tends to line up with lower XP.'
        : 'Distraction and XP currently rise together; check what is driving it.';
    case 'screenActive':
      if (!strongEnough) return 'Screen time and training look independent so far.';
      return r! < 0
        ? 'Screen time and training move in opposite directions: one tends to displace the other.'
        : 'Screen time and training rise together, so screens are not simply replacing sessions.';
    case 'inputOutput':
      if (!strongEnough) return 'Input and output look independent so far.';
      return r! > 0
        ? 'Reading/course days also tend to produce more hands-on work.'
        : 'Input and output trade off: you tend to do one or the other.';
  }
}

function correlationStrength(
  r: number | null,
  available: boolean,
): 'none' | 'weak' | 'moderate' | 'strong' {
  if (!available || r === null) return 'none';
  const magnitude = Math.abs(r);
  if (magnitude >= 0.6) return 'strong';
  if (magnitude >= 0.35) return 'moderate';
  if (magnitude >= 0.2) return 'weak';
  return 'none';
}

function correlationDirection(r: number | null): 'positive' | 'negative' | 'none' {
  if (r === null || Math.abs(r) < 0.2) return 'none';
  return r > 0 ? 'positive' : 'negative';
}

function ioMinutes(minutesByDomain: Readonly<Record<string, number>>, role: 'input' | 'output'): number {
  let total = 0;
  for (const [domainId, minutes] of Object.entries(minutesByDomain)) {
    if (DOMAIN_MAP.get(domainId)?.ioRole === role) total += minutes;
  }
  return round1(total);
}

function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function shortDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return `${MONTHS[date.getUTCMonth()] ?? '???'} ${date.getUTCDate()}`;
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
