import type { DatabaseSync } from 'node:sqlite';
import { dayKey } from '../core/xp.ts';
import { addDays, localIso, todayKey } from '../core/time.ts';
import { replaceAppUsage, type AppUsageRow } from '../db/store.ts';
import { categorizeApp, type AppCategory } from './categories.ts';
import { fetchJson, type FetchLike } from './http.ts';

const SKIP_APPS = new Set(['', 'unknown', 'loginwindow', 'lock screen', 'screensaver', 'screen locked']);

export interface ActivityWatchOptions {
  baseUrl?: string;
  /** Inclusive day keys. */
  fromDay: string;
  toDay: string;
  fetchImpl?: FetchLike;
  /** Bucket hostnames to ignore, e.g. a work laptop. */
  excludeHosts?: string[];
}

interface AwBucket {
  id?: string;
  type?: string;
  hostname?: string;
}

interface AwEvent {
  timestamp?: string;
  duration?: number;
  data?: {
    app?: string;
    title?: string;
    status?: string;
  };
}

export interface ActivityWatchSyncResult {
  days: number;
  apps: number;
  minutes: number;
  rows: number;
}

export async function fetchActivityWatchUsage(options: ActivityWatchOptions): Promise<AppUsageRow[]> {
  const base = (options.baseUrl ?? 'http://127.0.0.1:5600').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const excluded = new Set((options.excludeHosts ?? []).map((host) => host.toLowerCase()));

  const buckets = await fetchJson<Record<string, AwBucket>>(fetchImpl, `${base}/api/0/buckets/`);
  const windowBuckets = Object.values(buckets).filter(
    (bucket) =>
      bucket.type === 'currentwindow' &&
      typeof bucket.id === 'string' &&
      !excluded.has((bucket.hostname ?? '').toLowerCase()),
  );

  const aggregate = new Map<
    string,
    { day: string; app: string; minutes: number; categories: Map<AppCategory, number> }
  >();

  for (const bucket of windowBuckets) {
    const url = new URL(`${base}/api/0/buckets/${encodeURIComponent(bucket.id!)}/events`);
    url.searchParams.set('start', `${options.fromDay}T00:00:00`);
    url.searchParams.set('end', `${options.toDay}T23:59:59`);

    const events = await fetchJson<AwEvent[]>(fetchImpl, url);
    if (!Array.isArray(events)) continue;

    for (const event of events) {
      if (!event.timestamp || typeof event.duration !== 'number' || event.duration <= 0) continue;
      const data = event.data ?? {};
      if (data.status === 'afk') continue;

      const app = (data.app ?? '').trim();
      if (SKIP_APPS.has(app.toLowerCase())) continue;

      const minutes = Math.min(120, event.duration / 60);
      if (minutes <= 0) continue;

      const day = localDay(event.timestamp, options.fromDay, options.toDay);
      if (!day) continue;

      const category = categorizeApp(app, data.title ?? '');
      const key = `${day}\u0000${app.toLowerCase()}`;
      const entry = aggregate.get(key) ?? { day, app, minutes: 0, categories: new Map<AppCategory, number>() };
      entry.minutes += minutes;
      entry.categories.set(category, (entry.categories.get(category) ?? 0) + minutes);
      aggregate.set(key, entry);
    }
  }

  return [...aggregate.values()]
    .map((entry) => ({
      day: entry.day,
      app: entry.app,
      category: dominantCategory(entry.categories),
      minutes: Math.round(entry.minutes),
      source: 'activitywatch',
    }))
    .filter((row) => row.minutes > 0)
    .sort((a, b) => a.day.localeCompare(b.day) || b.minutes - a.minutes);
}

export async function syncActivityWatch(
  db: DatabaseSync,
  options: Partial<ActivityWatchOptions> & { days?: number } = {},
): Promise<ActivityWatchSyncResult> {
  const toDay = options.toDay ?? todayKey();
  const fromDay = options.fromDay ?? addDays(toDay, -((options.days ?? 7) - 1));
  const rows = await fetchActivityWatchUsage({ ...options, fromDay, toDay });

  replaceAppUsage(db, { source: 'activitywatch', fromDay, toDay, rows });

  return {
    days: Math.max(1, daySpan(fromDay, toDay)),
    apps: new Set(rows.map((row) => row.app.toLowerCase())).size,
    minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
    rows: rows.length,
  };
}

function dominantCategory(categories: ReadonlyMap<AppCategory, number>): AppCategory {
  let best: AppCategory = 'other';
  let bestMinutes = -1;
  for (const [category, minutes] of categories) {
    if (minutes > bestMinutes) {
      best = category;
      bestMinutes = minutes;
    }
  }
  return best;
}

function localDay(timestamp: string, fromDay: string, toDay: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const day = dayKey(localIso(date));
    return day >= fromDay && day <= toDay ? day : null;
  } catch {
    return null;
  }
}

function daySpan(fromDay: string, toDay: string): number {
  const start = Date.parse(`${fromDay}T00:00:00Z`);
  const end = Date.parse(`${toDay}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 1;
  return Math.round((end - start) / 86_400_000) + 1;
}
