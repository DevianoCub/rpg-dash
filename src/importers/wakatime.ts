import type { DatabaseSync } from 'node:sqlite';
import type { Activity } from '../core/types.ts';
import { newActivity } from '../core/activity.ts';
import { addDays, dayRange, localIso, todayKey } from '../core/time.ts';
import { insertActivity } from '../db/store.ts';
import { fetchJson, type FetchLike } from './http.ts';

export interface WakaTimeOptions {
  apiKey: string;
  fromDay: string;
  toDay: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

export interface WakaTimeSyncResult {
  days: number;
  added: number;
  duplicates: number;
  skipped: number;
}

interface WakaTimeSummary {
  range?: { date?: string };
  grand_total?: { total_seconds?: number };
  projects?: Array<{ name?: string; total_seconds?: number; text?: string }>;
}

interface WakaTimeResponse {
  data?: WakaTimeSummary[];
}

export async function fetchWakaTimeActivities(options: WakaTimeOptions): Promise<Activity[]> {
  const base = (options.baseUrl ?? 'https://wakatime.com/api/v1').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const auth = `Basic ${Buffer.from(`${options.apiKey}:`).toString('base64')}`;
  const activities: Activity[] = [];

  for (const day of dayRange(options.fromDay, options.toDay)) {
    const url = new URL(`${base}/users/current/summaries`);
    url.searchParams.set('start', day);
    url.searchParams.set('end', day);

    const payload = await fetchJson<WakaTimeResponse>(fetchImpl, url, {
      headers: { Authorization: auth, Accept: 'application/json' },
    });

    const summary = payload.data?.[0];
    if (!summary) continue;
    const startedAt = localIso(new Date(`${day}T12:00:00`));

    for (const project of summary.projects ?? []) {
      const seconds = Number(project.total_seconds ?? 0);
      if (!Number.isFinite(seconds) || seconds < 60) continue;
      const name = (project.name ?? 'WakaTime').trim() || 'WakaTime';
      activities.push(
        newActivity({
          startedAt,
          durationMin: Math.max(1, Math.round(seconds / 60)),
          domainId: 'programming',
          intensity: 'normal',
          source: 'wakatime',
          sourceRef: `wakatime:${day}:${name}`,
          note: `WakaTime · ${name}`,
          metrics: { seconds: Math.round(seconds), project: name },
          verified: true,
        }),
      );
    }
  }

  return activities;
}

export async function syncWakaTime(
  db: DatabaseSync,
  options: Partial<WakaTimeOptions> & { apiKey?: string; days?: number } = {},
): Promise<WakaTimeSyncResult> {
  const apiKey = options.apiKey ?? process.env.WAKATIME_API_KEY;
  if (!apiKey) throw new Error('WAKATIME_API_KEY is required');

  const toDay = options.toDay ?? todayKey();
  const fromDay = options.fromDay ?? addDays(toDay, -((options.days ?? 7) - 1));
  const activities = await fetchWakaTimeActivities({ ...options, apiKey, fromDay, toDay });

  let added = 0;
  let duplicates = 0;
  for (const activity of activities) {
    const result = insertActivity(db, activity);
    if (result.duplicate) duplicates += 1;
    else added += 1;
  }

  return {
    days: dayRange(fromDay, toDay).length,
    added,
    duplicates,
    skipped: 0,
  };
}
