import type { DatabaseSync } from 'node:sqlite';
import type {
  UsageAppView,
  UsageCategoryView,
  UsageDayView,
  UsageReport,
} from '../shared/api.ts';
import { addDays, dayRange, todayKey } from '../core/time.ts';
import { listAppUsage, type AppUsageRow } from '../db/store.ts';

export function buildUsageReport(db: DatabaseSync, options: { days?: number; toDay?: string } = {}): UsageReport {
  const days = Math.min(365, Math.max(1, Math.round(options.days ?? 28)));
  const toDay = options.toDay ?? todayKey();
  const fromDay = addDays(toDay, -(days - 1));
  const rows = listAppUsage(db, fromDay, toDay);

  const appTotals = new Map<string, { app: string; minutes: number; categoryMinutes: Map<string, number> }>();
  const dayTotals = new Map<string, number>();
  const categoryTotals = new Map<string, number>();
  let totalMinutes = 0;

  for (const row of rows) {
    totalMinutes += row.minutes;
    dayTotals.set(row.day, (dayTotals.get(row.day) ?? 0) + row.minutes);
    categoryTotals.set(row.category ?? 'other', (categoryTotals.get(row.category ?? 'other') ?? 0) + row.minutes);

    const key = row.app.toLowerCase();
    const entry = appTotals.get(key) ?? { app: row.app, minutes: 0, categoryMinutes: new Map<string, number>() };
    entry.minutes += row.minutes;
    const category = row.category ?? 'other';
    entry.categoryMinutes.set(category, (entry.categoryMinutes.get(category) ?? 0) + row.minutes);
    appTotals.set(key, entry);
  }

  const apps: UsageAppView[] = [...appTotals.values()]
    .map((entry) => ({
      app: entry.app,
      minutes: entry.minutes,
      share: totalMinutes > 0 ? round4(entry.minutes / totalMinutes) : 0,
      category: dominant(entry.categoryMinutes),
    }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 25);

  const daily: UsageDayView[] = dayRange(fromDay, toDay).map((day) => ({
    day,
    minutes: dayTotals.get(day) ?? 0,
  }));

  const categories: UsageCategoryView[] = [...categoryTotals.entries()]
    .map(([category, minutes]) => ({
      category,
      minutes,
      share: totalMinutes > 0 ? round4(minutes / totalMinutes) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes);

  return {
    fromDay,
    toDay,
    days,
    totalMinutes,
    dailyAverage: Math.round((totalMinutes / Math.max(1, days)) * 10) / 10,
    activeDays: daily.filter((entry) => entry.minutes > 0).length,
    apps,
    daily,
    categories,
    sources: [...new Set(rows.map((row) => row.source))].sort(),
  };
}

/** Top apps grouped by source, used by the CLI and the suggestion engine. */
export function topApps(db: DatabaseSync, fromDay: string, toDay: string, limit = 5): UsageAppView[] {
  const rows = listAppUsage(db, fromDay, toDay);
  const totals = new Map<string, { app: string; minutes: number; categories: Map<string, number> }>();
  let total = 0;

  for (const row of rows) {
    total += row.minutes;
    const key = row.app.toLowerCase();
    const entry = totals.get(key) ?? { app: row.app, minutes: 0, categories: new Map<string, number>() };
    entry.minutes += row.minutes;
    const category = row.category ?? 'other';
    entry.categories.set(category, (entry.categories.get(category) ?? 0) + row.minutes);
    totals.set(key, entry);
  }

  return [...totals.values()]
    .map((entry) => ({
      app: entry.app,
      minutes: entry.minutes,
      share: total > 0 ? round4(entry.minutes / total) : 0,
      category: dominant(entry.categories),
    }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, limit);
}

export function usageMinutesByCategory(rows: readonly AppUsageRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const category = row.category ?? 'other';
    totals.set(category, (totals.get(category) ?? 0) + row.minutes);
  }
  return totals;
}

function dominant(categories: ReadonlyMap<string, number>): string {
  let best = 'other';
  let bestMinutes = -1;
  for (const [category, minutes] of categories) {
    if (minutes > bestMinutes) {
      best = category;
      bestMinutes = minutes;
    }
  }
  return best;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
