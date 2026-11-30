import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server/app.ts';
import { openStore } from '../src/db/store.ts';
import type { AppState } from '../src/shared/api.ts';

function freshApp() {
  const db = openStore(':memory:');
  return { db, app: createApp(db) };
}

async function getState(app: ReturnType<typeof createApp>): Promise<AppState> {
  const response = await app.request('/api/state');
  assert.equal(response.status, 200);
  return (await response.json()) as AppState;
}

async function post(app: ReturnType<typeof createApp>, path: string, body: unknown) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('GET /api/state returns a seeded character', async () => {
  const { db, app } = freshApp();
  try {
    const state = await getState(app);

    assert.equal(state.character.level, 1);
    assert.equal(state.character.totalXp, 0);
    assert.equal(state.tree.nodes.length, 29);
    assert.equal(state.tree.summary.available, 5);
    assert.ok(state.quests.keystone);
    assert.equal(state.quests.extras.length, 2);
    assert.equal(state.activities.length, 0);
    assert.ok(state.domains.some((domain) => domain.id === 'screen'));
  } finally {
    db.close();
  }
});

test('activity lifecycle updates XP and the day view', async () => {
  const { db, app } = freshApp();
  try {
    const response = await post(app, '/api/activities', {
      domainId: 'mma',
      durationMin: 60,
      intensity: 'hard',
      note: 'smoke test',
      nodeIds: ['combat.base.stance'],
    });
    assert.equal(response.status, 201);

    const created = (await response.json()) as {
      activity: { id: string; day: string };
      state: AppState;
    };
    assert.ok(created.state.character.totalXp > 0);
    assert.equal(created.state.activities.length, 1);
    assert.equal(created.state.activities[0]?.note, 'smoke test');
    assert.equal(created.state.tree.nodes.find((node) => node.id === 'combat.base.stance')?.value, 1);

    const afterReload = await getState(app);
    assert.equal(afterReload.character.totalXp, created.state.character.totalXp);

    const removed = await app.request(`/api/activities/${created.activity.id}`, { method: 'DELETE' });
    assert.equal(removed.status, 200);
    const removedState = (await removed.json()) as { state: AppState };
    assert.equal(removedState.state.activities.length, 0);
    assert.equal(removedState.state.character.totalXp, 0);
  } finally {
    db.close();
  }
});

test('activities are validated', async () => {
  const { db, app } = freshApp();
  try {
    const unknownDomain = await post(app, '/api/activities', { domainId: 'nope', durationMin: 10 });
    assert.equal(unknownDomain.status, 400);

    const badDuration = await post(app, '/api/activities', { domainId: 'mma', durationMin: 0 });
    assert.equal(badDuration.status, 400);

    const badIntensity = await post(app, '/api/activities', {
      domainId: 'mma',
      durationMin: 10,
      intensity: 'ludicrous',
    });
    assert.equal(badIntensity.status, 400);
  } finally {
    db.close();
  }
});

test('quests can be completed, persist across reloads and be undone', async () => {
  const { db, app } = freshApp();
  try {
    const before = await getState(app);
    const keystone = before.quests.keystone;
    assert.ok(keystone);

    const completed = await post(app, `/api/quests/${keystone.id}/complete`, { day: before.day });
    assert.equal(completed.status, 200);
    const completedState = (await completed.json()) as { state: AppState };
    assert.equal(completedState.state.quests.keystone?.completed, true);
    assert.equal(completedState.state.character.totalXp, keystone.xp);

    const reloaded = await getState(app);
    assert.equal(reloaded.quests.keystone?.id, keystone.id);
    assert.equal(reloaded.quests.keystone?.completed, true);
    assert.equal(reloaded.character.totalXp, keystone.xp);

    const undone = await app.request(
      `/api/quests/${keystone.id}/complete?day=${reloaded.day}`,
      { method: 'DELETE' },
    );
    assert.equal(undone.status, 200);
    const undoneState = (await undone.json()) as { state: AppState };
    assert.equal(undoneState.state.character.totalXp, 0);
    assert.equal(undoneState.state.quests.keystone?.completed, false);
  } finally {
    db.close();
  }
});

test('reroll changes the deterministic quest set', async () => {
  const { db, app } = freshApp();
  try {
    const before = await getState(app);
    const rerolled = await post(app, '/api/quests/reroll', { day: before.day });
    assert.equal(rerolled.status, 200);

    const after = (await rerolled.json()) as { state: AppState };
    const beforeIds = [before.quests.keystone?.id, ...before.quests.extras.map((quest) => quest.id)];
    const afterIds = [after.state.quests.keystone?.id, ...after.state.quests.extras.map((quest) => quest.id)];
    assert.notDeepEqual(afterIds, beforeIds);
  } finally {
    db.close();
  }
});

test('event ingestion is idempotent and parks unknown types in the inbox', async () => {
  const { db, app } = freshApp();
  try {
    const event = {
      type: 'activity',
      source: 'wakatime',
      sourceRef: 'session-1',
      domain: 'programming',
      duration_min: 45,
    };

    const first = await post(app, '/api/events', event);
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as { accepted: number; ids: string[] };
    assert.equal(firstBody.accepted, 1);

    const duplicate = await post(app, '/api/events', event);
    assert.equal(duplicate.status, 200);
    const duplicateBody = (await duplicate.json()) as { accepted: number; duplicates: number };
    assert.equal(duplicateBody.accepted, 0);
    assert.equal(duplicateBody.duplicates, 1);

    const inbox = await post(app, '/api/events', { type: 'sleep', source: 'health', hours: 7 });
    assert.equal(inbox.status, 202);
    const inboxBody = (await inbox.json()) as { inbox: number; inboxIds: string[] };
    assert.equal(inboxBody.inbox, 1);

    const state = await getState(app);
    assert.equal(state.activities.length, 1);
  } finally {
    db.close();
  }
});
