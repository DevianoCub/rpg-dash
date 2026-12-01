import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeededDatabase } from '../src/db/apply.ts';
import { listActivities, listAppUsage, replaceAppUsage } from '../src/db/store.ts';
import { fetchActivityWatchUsage, syncActivityWatch } from '../src/importers/activitywatch.ts';
import { fetchWakaTimeActivities, syncWakaTime } from '../src/importers/wakatime.ts';
import { fetchGitHubActivities, syncGitHub } from '../src/importers/github.ts';
import { fetchHtbActivities, syncHtb } from '../src/importers/htb.ts';
import { buildUsageReport } from '../src/server/usage.ts';
import type { FetchLike } from '../src/importers/http.ts';

function jsonFetch(handler: (url: string) => unknown): FetchLike {
  return (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return new Response(JSON.stringify(handler(url)), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as FetchLike;
}

test('ActivityWatch sync aggregates window events by app and day', async () => {
  const db = createSeededDatabase();
  try {
    const fetchImpl = jsonFetch((url) => {
      if (url.endsWith('/api/0/buckets/')) {
        return {
          'aw-watcher-window_host': { id: 'aw-watcher-window_host', type: 'currentwindow', hostname: 'host' },
          'aw-watcher-afk_host': { id: 'aw-watcher-afk_host', type: 'afkstatus', hostname: 'host' },
        };
      }
      if (url.includes('/buckets/aw-watcher-window_host/events')) {
        return [
          { timestamp: '2026-12-01T12:00:00Z', duration: 600, data: { app: 'Firefox', title: 'PortSwigger' } },
          { timestamp: '2026-12-01T12:10:00Z', duration: 300, data: { app: 'firefox', title: 'Docs' } },
          { timestamp: '2026-12-01T12:20:00Z', duration: 120, data: { app: 'Code', title: 'life-rpg' } },
          { timestamp: '2026-12-01T12:30:00Z', duration: 60, data: { status: 'afk', app: 'Code' } },
        ];
      }
      return [];
    });

    const rows = await fetchActivityWatchUsage({
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(rows.length, 2);
    const firefox = rows.find((row) => row.app === 'Firefox');
    assert.equal(firefox?.minutes, 15);
    assert.ok(firefox?.category === 'browser' || firefox?.category === 'learning');

    const result = await syncActivityWatch(db, {
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(result.rows, 2);
    assert.equal(result.minutes, 17);
    assert.equal(listAppUsage(db, '2026-12-01', '2026-12-01').length, 2);

    const report = buildUsageReport(db, { days: 1, toDay: '2026-12-01' });
    assert.equal(report.totalMinutes, 17);
    assert.equal(report.apps[0]?.app, 'Firefox');
    assert.equal(report.activeDays, 1);
  } finally {
    db.close();
  }
});

test('usage reports aggregate apps, categories and daily totals', () => {
  const db = createSeededDatabase();
  try {
    replaceAppUsage(db, {
      source: 'activitywatch',
      fromDay: '2026-12-01',
      toDay: '2026-12-02',
      rows: [
        { day: '2026-12-01', app: 'Code', category: 'coding', minutes: 120, source: 'activitywatch' },
        { day: '2026-12-01', app: 'Firefox', category: 'browser', minutes: 60, source: 'activitywatch' },
        { day: '2026-12-02', app: 'Code', category: 'coding', minutes: 30, source: 'activitywatch' },
      ],
    });

    const report = buildUsageReport(db, { days: 2, toDay: '2026-12-02' });
    assert.equal(report.totalMinutes, 210);
    assert.equal(report.apps[0]?.app, 'Code');
    assert.equal(report.apps[0]?.minutes, 150);
    assert.equal(report.categories[0]?.category, 'coding');
    assert.equal(report.categories[0]?.minutes, 150);
    assert.equal(report.daily.find((day) => day.day === '2026-12-01')?.minutes, 180);
  } finally {
    db.close();
  }
});

test('WakaTime summaries become idempotent programming activities', async () => {
  const db = createSeededDatabase();
  try {
    const fetchImpl = jsonFetch(() => ({
      data: [
        {
          range: { date: '2026-12-01' },
          grand_total: { total_seconds: 630 },
          projects: [
            { name: 'life-rpg', total_seconds: 600 },
            { name: 'tiny', total_seconds: 30 },
          ],
        },
      ],
    }));

    const activities = await fetchWakaTimeActivities({
      apiKey: 'test',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(activities.length, 1);
    assert.equal(activities[0]?.domainId, 'programming');
    assert.equal(activities[0]?.durationMin, 10);
    assert.equal(activities[0]?.sourceRef, 'wakatime:2026-12-01:life-rpg');

    const first = await syncWakaTime(db, {
      apiKey: 'test',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(first.added, 1);

    const second = await syncWakaTime(db, {
      apiKey: 'test',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(second.added, 0);
    assert.equal(second.duplicates, 1);
    assert.equal(listActivities(db).length, 1);
  } finally {
    db.close();
  }
});

test('GitHub events map pushes, merged PRs and releases', async () => {
  const db = createSeededDatabase();
  try {
    const fetchImpl = jsonFetch(() => [
      {
        id: 'e1',
        type: 'PushEvent',
        created_at: '2026-12-01T12:00:00Z',
        repo: { name: 'jupy/life-rpg' },
        payload: { commits: [{}, {}, {}] },
      },
      {
        id: 'e2',
        type: 'PullRequestEvent',
        created_at: '2026-12-01T13:00:00Z',
        repo: { name: 'jupy/life-rpg' },
        payload: { action: 'closed', pull_request: { number: 7, merged: true } },
      },
      {
        id: 'e3',
        type: 'PullRequestEvent',
        created_at: '2026-12-01T14:00:00Z',
        repo: { name: 'jupy/life-rpg' },
        payload: { action: 'closed', pull_request: { number: 8, merged: false } },
      },
      {
        id: 'e4',
        type: 'ReleaseEvent',
        created_at: '2026-12-01T15:00:00Z',
        repo: { name: 'jupy/life-rpg' },
        payload: { action: 'published', release: { tag_name: 'v1.0.0' } },
      },
      {
        id: 'e5',
        type: 'WatchEvent',
        created_at: '2026-12-01T16:00:00Z',
        repo: { name: 'jupy/life-rpg' },
      },
    ]);

    const activities = await fetchGitHubActivities({
      user: 'jupy',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(activities.length, 3);
    assert.equal(activities.find((activity) => activity.sourceRef === 'github:e1')?.durationMin, 20);
    assert.deepEqual(
      activities.find((activity) => activity.sourceRef === 'github:e2')?.nodeIds,
      ['programming.project.open_source'],
    );
    assert.deepEqual(
      activities.find((activity) => activity.sourceRef === 'github:e4')?.nodeIds,
      ['programming.project.ship_small'],
    );

    const result = await syncGitHub(db, {
      user: 'jupy',
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(result.added, 3);
    assert.equal(result.events, 3);
  } finally {
    db.close();
  }
});

test('HTB owned machines become cyber activities', async () => {
  const db = createSeededDatabase();
  try {
    const fetchImpl = jsonFetch(() => ({
      profile: {
        machines: [
          { id: 101, name: 'Lame', os: 'Linux', difficulty: 'Easy', owned: true, root_date: '2026-11-20' },
          { id: 102, name: 'Blueprint', os: 'Windows', difficulty: 'Easy', owned: false },
          { id: 103, name: 'Legacy', os: 'Windows', difficulty: 'Easy', owned: 1, completion_date: '2026-12-01T10:00:00Z' },
        ],
      },
    }));

    const activities = await fetchHtbActivities({
      token: 'test',
      fromDay: '2026-11-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(activities.length, 2);
    assert.ok(activities.every((activity) => activity.source === 'htb'));
    assert.deepEqual(activities[0]?.nodeIds, ['cyber.htb.boxes_5']);

    const result = await syncHtb(db, {
      token: 'test',
      fromDay: '2026-11-01',
      toDay: '2026-12-01',
      fetchImpl,
    });
    assert.equal(result.added, 2);
    assert.equal(listActivities(db).length, 2);
  } finally {
    db.close();
  }
});
