import type { DatabaseSync } from 'node:sqlite';
import type { Activity } from '../core/types.ts';
import { newActivity } from '../core/activity.ts';
import { addDays, localIso, todayKey } from '../core/time.ts';
import { insertActivity } from '../db/store.ts';
import { fetchJson, type FetchLike } from './http.ts';

export interface HtbOptions {
  token: string;
  fromDay?: string;
  toDay?: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
}

export interface HtbSyncResult {
  machines: number;
  added: number;
  duplicates: number;
  skipped: number;
}

interface HtbMachine {
  id?: number | string;
  name?: string;
  os?: string;
  difficulty?: string;
  owned?: boolean | number;
  root?: boolean | number;
  owned_date?: string;
  root_date?: string;
  completion_date?: string;
  completed_at?: string;
}

interface HtbResponse {
  profile?: { machines?: HtbMachine[] };
  machines?: HtbMachine[];
  data?: HtbMachine[];
}

export async function fetchHtbActivities(options: HtbOptions): Promise<Activity[]> {
  const base = (options.baseUrl ?? 'https://labs.hackthebox.com/api/v4').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl ?? fetch;
  const payload = await fetchJson<HtbResponse>(fetchImpl, `${base}/user/profile/machines`, {
    headers: {
      Authorization: `Bearer ${options.token}`,
      Accept: 'application/json',
    },
  });

  const machines = payload.profile?.machines ?? payload.machines ?? payload.data;
  if (!Array.isArray(machines)) throw new Error('Unexpected HTB response: no machines array');

  const activities: Activity[] = [];
  for (const machine of machines) {
    const activity = mapMachine(machine, options);
    if (activity) activities.push(activity);
  }
  return activities;
}

export async function syncHtb(
  db: DatabaseSync,
  options: Partial<HtbOptions> & { token?: string; days?: number } = {},
): Promise<HtbSyncResult> {
  const token = options.token ?? process.env.HTB_TOKEN;
  if (!token) throw new Error('HTB_TOKEN is required');

  const toDay = options.toDay ?? todayKey();
  const fromDay = options.fromDay ?? addDays(toDay, -((options.days ?? 365) - 1));
  const activities = await fetchHtbActivities({ ...options, token, fromDay, toDay });

  let added = 0;
  let duplicates = 0;
  for (const activity of activities) {
    if (activity.day < fromDay || activity.day > toDay) continue;
    const result = insertActivity(db, activity);
    if (result.duplicate) duplicates += 1;
    else added += 1;
  }

  return { machines: activities.length, added, duplicates, skipped: 0 };
}

function mapMachine(machine: HtbMachine, options: HtbOptions): Activity | null {
  const owned = Boolean(machine.owned) || Boolean(machine.root);
  const rawDate =
    machine.root_date ??
    machine.owned_date ??
    machine.completion_date ??
    machine.completed_at ??
    undefined;

  if (!owned && !rawDate) return null;

  const day = normalizeDay(rawDate) ?? options.toDay ?? todayKey();
  if (options.fromDay && day < options.fromDay) return null;
  if (options.toDay && day > options.toDay) return null;

  const id = machine.id ?? machine.name;
  if (id === undefined || id === null) return null;

  const name = machine.name ?? `Machine ${id}`;
  const details = [machine.os, machine.difficulty].filter(Boolean).join(' · ');

  return newActivity({
    startedAt: localIso(new Date(`${day}T12:00:00`)),
    durationMin: 90,
    domainId: 'cyber',
    intensity: 'hard',
    source: 'htb',
    sourceRef: `htb:machine:${id}`,
    note: `HTB · ${name}${details ? ` (${details})` : ''}`,
    nodeIds: ['cyber.htb.boxes_5'],
    metrics: { machine: name, ...(machine.os ? { os: machine.os } : {}), ...(machine.difficulty ? { difficulty: machine.difficulty } : {}) },
    verified: true,
  });
}

function normalizeDay(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match?.[1] ?? null;
}
