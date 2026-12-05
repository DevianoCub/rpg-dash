import test from 'node:test';
import assert from 'node:assert/strict';
import { newActivity } from '../src/core/activity.ts';
import { addDays } from '../src/core/time.ts';
import { insertActivity, openStore, replaceAppUsage } from '../src/db/store.ts';
import { buildInsights, buildWeeklyReport } from '../src/server/reports.ts';

function addActivity(
  db: ReturnType<typeof openStore>,
  day: string,
  durationMin: number,
  domainId: string,
  intensity: 'light' | 'normal' | 'hard' = 'normal',
): void {
  const result = insertActivity(
    db,
    newActivity({
      startedAt: `${day}T12:00:00+00:00`,
      durationMin,
      domainId,
      intensity,
      source: 'manual',
    }),
  );
  assert.equal(result.duplicate, false);
}

test('weekly report compares the week to the same point last week', () => {
  const db = openStore(':memory:');
  try {
    addActivity(db, '2026-11-30', 60, 'mma', 'hard');
    addActivity(db, '2026-12-01', 30, 'reading');
    addActivity(db, '2026-12-02', 45, 'programming', 'hard');

    addActivity(db, '2026-11-23', 30, 'mma');
    addActivity(db, '2026-11-24', 20, 'reading');

    replaceAppUsage(db, {
      source: 'activitywatch',
      fromDay: '2026-11-30',
      toDay: '2026-12-02',
      rows: [
        { day: '2026-11-30', app: 'YouTube', category: 'video', minutes: 120, source: 'activitywatch' },
        { day: '2026-11-30', app: 'Code', category: 'coding', minutes: 240, source: 'activitywatch' },
        { day: '2026-12-01', app: 'Instagram', category: 'social', minutes: 60, source: 'activitywatch' },
      ],
    });

    const report = buildWeeklyReport(db, { day: '2026-12-02', today: '2026-12-02' });

    assert.equal(report.weekStart, '2026-11-30');
    assert.equal(report.weekEnd, '2026-12-06');
    assert.equal(report.isCurrent, true);
    assert.equal(report.elapsedDays, 3);
    assert.equal(report.daily.length, 7);
    assert.equal(report.totals.sessions, 3);
    assert.equal(report.totals.activeDays, 3);
    assert.equal(report.totals.screenMinutes, 420);
    assert.equal(report.totals.distractionMinutes, 180);
    assert.equal(report.previous.sessions, 2);
    assert.equal(report.delta.sessions, 1);
    assert.equal(report.daily[3]?.future, true);
    assert.equal(report.daily[2]?.today, true);
    assert.equal(report.bestDay?.day, '2026-11-30');
    assert.ok(report.totals.xp > 0);
    assert.ok(report.domains.some((domain) => domain.domainId === 'mma'));
    assert.equal(report.hasUsage, true);
    assert.ok(report.focusRatio > 0);
  } finally {
    db.close();
  }
});

test('weekly report handles a complete past week', () => {
  const db = openStore(':memory:');
  try {
    addActivity(db, '2026-11-23', 30, 'mma');

    const report = buildWeeklyReport(db, { day: '2026-11-25', today: '2026-12-02' });

    assert.equal(report.weekStart, '2026-11-23');
    assert.equal(report.weekEnd, '2026-11-29');
    assert.equal(report.isCurrent, false);
    assert.equal(report.elapsedDays, 7);
    assert.equal(report.totals.sessions, 1);
    assert.ok(report.daily.every((day) => !day.future));
  } finally {
    db.close();
  }
});

test('insights correlate screen time with XP and build weekday patterns', () => {
  const db = openStore(':memory:');
  try {
    const fromDay = '2026-11-19';
    const rows: Array<{ day: string; app: string; category: string; minutes: number; source: string }> = [];

    for (let index = 0; index < 14; index += 1) {
      const day = addDays(fromDay, index);
      addActivity(db, day, 120 - index * 5, 'mma');
      rows.push({
        day,
        app: 'YouTube',
        category: 'video',
        minutes: 60 + index * 10,
        source: 'activitywatch',
      });
    }

    replaceAppUsage(db, {
      source: 'activitywatch',
      fromDay,
      toDay: '2026-12-02',
      rows,
    });

    const insights = buildInsights(db, { days: 14, day: '2026-12-02', today: '2026-12-02' });

    assert.equal(insights.fromDay, '2026-11-19');
    assert.equal(insights.toDay, '2026-12-02');
    assert.equal(insights.windowDays, 14);
    assert.equal(insights.hasUsage, true);
    assert.equal(insights.weekdays.length, 7);
    assert.equal(insights.timeOfDay.length, 4);
    assert.equal(insights.correlations.length, 4);

    const screenXp = insights.correlations.find((entry) => entry.id === 'screen-xp');
    assert.ok(screenXp);
    assert.equal(screenXp.available, true);
    assert.equal(screenXp.direction, 'negative');
    assert.ok((screenXp.r ?? 0) < -0.9);

    const sessions = insights.timeOfDay.reduce((total, bucket) => total + bucket.sessions, 0);
    assert.equal(sessions, 14);
    assert.ok(insights.observations.some((entry) => entry.startsWith('Most sessions start in the')));
    assert.ok(insights.observations.some((entry) => entry.includes('strongest day')));
    assert.equal(insights.inputOutput, null);
  } finally {
    db.close();
  }
});

test('insights explain why a correlation is unavailable', () => {
  const db = openStore(':memory:');
  try {
    addActivity(db, '2026-12-01', 30, 'mma');

    const insights = buildInsights(db, { days: 28, day: '2026-12-02', today: '2026-12-02' });
    const screenXp = insights.correlations.find((entry) => entry.id === 'screen-xp');

    assert.equal(insights.hasUsage, false);
    assert.ok(screenXp);
    assert.equal(screenXp.available, false);
    assert.match(screenXp.detail, /at least 10 days/);
    assert.ok(insights.observations.includes('Sync ActivityWatch to unlock screen-time associations.'));
  } finally {
    db.close();
  }
});
