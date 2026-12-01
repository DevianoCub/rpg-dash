import type { DatabaseSync } from 'node:sqlite';
import type { Activity } from '../core/types.ts';
import { newActivity } from '../core/activity.ts';
import { addDays, localIso, todayKey } from '../core/time.ts';
import { dayKey } from '../core/xp.ts';
import { insertActivity } from '../db/store.ts';
import { fetchJson, type FetchLike } from './http.ts';

export interface GitHubOptions {
  user: string;
  token?: string;
  fromDay: string;
  toDay: string;
  pages?: number;
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

export interface GitHubSyncResult {
  events: number;
  added: number;
  duplicates: number;
  skipped: number;
}

interface GitHubEvent {
  id?: string;
  type?: string;
  created_at?: string;
  repo?: { name?: string };
  payload?: {
    size?: number;
    commits?: unknown[];
    action?: string;
    ref_type?: string;
    ref?: string;
    pull_request?: { number?: number; merged?: boolean; title?: string };
    release?: { name?: string; tag_name?: string };
    issue?: { number?: number; title?: string };
  };
}

export async function fetchGitHubActivities(options: GitHubOptions): Promise<Activity[]> {
  const base = (options.baseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const pages = Math.min(10, Math.max(1, options.pages ?? 1));
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'life-rpg',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const activities: Activity[] = [];
  for (let page = 1; page <= pages; page++) {
    const url = new URL(`${base}/users/${encodeURIComponent(options.user)}/events`);
    url.searchParams.set('per_page', '100');
    url.searchParams.set('page', String(page));

    const events = await fetchJson<GitHubEvent[]>(fetchImpl, url, { headers });
    if (!Array.isArray(events)) break;

    for (const event of events) {
      const activity = mapEvent(event, options);
      if (activity) activities.push(activity);
    }

    if (events.length < 100) break;
  }

  return activities;
}

export async function syncGitHub(
  db: DatabaseSync,
  options: Partial<GitHubOptions> & { user?: string; days?: number } = {},
): Promise<GitHubSyncResult> {
  const user = options.user ?? process.env.GITHUB_USER;
  if (!user) throw new Error('GITHUB_USER is required');

  const toDay = options.toDay ?? todayKey();
  const fromDay = options.fromDay ?? addDays(toDay, -((options.days ?? 14) - 1));
  const events = await fetchGitHubActivities({
    ...options,
    user,
    token: options.token ?? process.env.GITHUB_TOKEN,
    fromDay,
    toDay,
  });

  let added = 0;
  let duplicates = 0;
  for (const activity of events) {
    const result = insertActivity(db, activity);
    if (result.duplicate) duplicates += 1;
    else added += 1;
  }

  return { events: events.length, added, duplicates, skipped: 0 };
}

function mapEvent(event: GitHubEvent, options: GitHubOptions): Activity | null {
  if (!event.id || !event.type || !event.created_at) return null;
  const created = new Date(event.created_at);
  if (Number.isNaN(created.getTime())) return null;

  const startedAt = localIso(created);
  const day = dayKey(startedAt);
  if (day < options.fromDay || day > options.toDay) return null;

  const repo = event.repo?.name ?? 'GitHub';
  const payload = event.payload ?? {};
  let durationMin = 0;
  let note = '';
  let nodeIds: string[] | undefined;

  switch (event.type) {
    case 'PushEvent': {
      const commits = payload.commits?.length ?? payload.size ?? 1;
      durationMin = clamp(8 + commits * 4, 10, 90);
      note = `GitHub · ${repo} · push (${commits} commit${commits === 1 ? '' : 's'})`;
      break;
    }
    case 'PullRequestEvent': {
      if (payload.action !== 'closed' || !payload.pull_request?.merged) return null;
      durationMin = 45;
      note = `GitHub · merged PR #${payload.pull_request.number ?? '?'} · ${repo}`;
      nodeIds = ['programming.project.open_source'];
      break;
    }
    case 'ReleaseEvent': {
      if (payload.action !== 'published') return null;
      durationMin = 30;
      note = `GitHub · release ${payload.release?.tag_name ?? payload.release?.name ?? ''} · ${repo}`;
      nodeIds = ['programming.project.ship_small'];
      break;
    }
    case 'IssuesEvent': {
      if (payload.action !== 'closed') return null;
      durationMin = 15;
      note = `GitHub · closed issue #${payload.issue?.number ?? '?'} · ${repo}`;
      break;
    }
    default:
      return null;
  }

  return newActivity({
    startedAt,
    durationMin,
    domainId: 'programming',
    intensity: 'normal',
    source: 'github',
    sourceRef: `github:${event.id}`,
    note,
    nodeIds,
    metrics: { eventType: event.type, repo },
    verified: true,
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
