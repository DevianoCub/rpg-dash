import type { DatabaseSync } from 'node:sqlite';
import { syncActivityWatch } from '../importers/activitywatch.ts';
import { syncGitHub } from '../importers/github.ts';
import { syncHtb } from '../importers/htb.ts';
import { syncWakaTime } from '../importers/wakatime.ts';

export const IMPORT_SOURCES = ['wakatime', 'github', 'htb', 'activitywatch'] as const;
export type ImportSourceId = (typeof IMPORT_SOURCES)[number];

export interface ImportSourceInfo {
  id: ImportSourceId;
  label: string;
  description: string;
  configured: boolean;
  requires: string[];
  defaultDays: number;
}

export interface RunImportOptions {
  days?: number;
  fromDay?: string;
  toDay?: string;
  baseUrl?: string;
}

export function isImportSource(value: string): value is ImportSourceId {
  return (IMPORT_SOURCES as readonly string[]).includes(value);
}

/**
 * Credentials are read from the environment only. Nothing secret is sent to
 * the browser, stored in the database or returned in this listing.
 */
export function listImportSources(): ImportSourceInfo[] {
  return [
    {
      id: 'wakatime',
      label: 'WakaTime',
      description: 'Coding sessions from WakaTime daily summaries.',
      configured: Boolean(process.env.WAKATIME_API_KEY),
      requires: ['WAKATIME_API_KEY'],
      defaultDays: 7,
    },
    {
      id: 'github',
      label: 'GitHub',
      description: 'Public contribution events mapped to programming sessions.',
      configured: Boolean(process.env.GITHUB_USER),
      requires: ['GITHUB_USER', 'GITHUB_TOKEN (optional)'],
      defaultDays: 14,
    },
    {
      id: 'htb',
      label: 'Hack The Box',
      description: 'Owned machines and completion dates from your HTB profile.',
      configured: Boolean(process.env.HTB_TOKEN),
      requires: ['HTB_TOKEN'],
      defaultDays: 365,
    },
    {
      id: 'activitywatch',
      label: 'ActivityWatch',
      description: 'Window time aggregated into app usage. Never creates XP activities.',
      configured: true,
      requires: ['ActivityWatch running on the host'],
      defaultDays: 7,
    },
  ];
}

export async function runImportSource(
  db: DatabaseSync,
  source: ImportSourceId,
  options: RunImportOptions = {},
): Promise<Record<string, number>> {
  const common = {
    ...(options.days !== undefined ? { days: options.days } : {}),
    ...(options.fromDay ? { fromDay: options.fromDay } : {}),
    ...(options.toDay ? { toDay: options.toDay } : {}),
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
  };

  switch (source) {
    case 'wakatime':
      return { ...(await syncWakaTime(db, common)) };
    case 'github':
      return { ...(await syncGitHub(db, common)) };
    case 'htb':
      return { ...(await syncHtb(db, common)) };
    case 'activitywatch':
      return { ...(await syncActivityWatch(db, common)) };
  }
}
