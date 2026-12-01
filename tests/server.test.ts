import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server/app.ts';
import { insertInboxEvent, openStore } from '../src/db/store.ts';
import { createApiToken } from '../src/server/tokens.ts';
import type { AppState, SeasonReview } from '../src/shared/api.ts';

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
    assert.equal(state.trees.length, 4);
    const combat = state.trees.find((tree) => tree.id === 'combat');
    assert.ok(combat);
    assert.equal(combat.nodes.length, 29);
    assert.equal(combat.summary.available, 5);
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
    const combat = created.state.trees.find((tree) => tree.id === 'combat');
    assert.equal(combat?.nodes.find((node) => node.id === 'combat.base.stance')?.value, 1);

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

test('tree node edits persist, show as customized and can be reset', async () => {
  const { db, app } = freshApp();
  try {
    const before = await getState(app);
    const combat = before.trees.find((tree) => tree.id === 'combat');
    const node = combat?.nodes.find((candidate) => candidate.id === 'combat.base.stance');
    assert.ok(combat && node);
    assert.equal(node.customized, false);

    const response = await app.request('/api/trees/combat/nodes/combat.base.stance', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: 12, xpReward: 77 }),
    });
    assert.equal(response.status, 200);

    const edited = (await response.json()) as { saved: boolean; state: AppState };
    assert.equal(edited.saved, true);
    const editedNode = edited.state.trees
      .find((tree) => tree.id === 'combat')
      ?.nodes.find((candidate) => candidate.id === 'combat.base.stance');
    assert.equal(editedNode?.target, 12);
    assert.equal(editedNode?.xpReward, 77);
    assert.equal(editedNode?.customized, true);

    // A partial patch keeps the earlier fields instead of replacing the override.
    const partial = await app.request('/api/trees/combat/nodes/combat.base.stance', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Stance fundamentals' }),
    });
    assert.equal(partial.status, 200);
    const partialBody = (await partial.json()) as { state: AppState };
    const partialNode = partialBody.state.trees
      .find((tree) => tree.id === 'combat')
      ?.nodes.find((candidate) => candidate.id === 'combat.base.stance');
    assert.equal(partialNode?.title, 'Stance fundamentals');
    assert.equal(partialNode?.target, 12);
    assert.equal(partialNode?.xpReward, 77);

    const reloaded = await getState(app);
    assert.equal(
      reloaded.trees
        .find((tree) => tree.id === 'combat')
        ?.nodes.find((candidate) => candidate.id === 'combat.base.stance')?.target,
      12,
    );

    const reset = await app.request('/api/trees/combat/nodes/combat.base.stance/override', {
      method: 'DELETE',
    });
    assert.equal(reset.status, 200);
    const resetBody = (await reset.json()) as { removed: boolean; state: AppState };
    assert.equal(resetBody.removed, true);
    const resetNode = resetBody.state.trees
      .find((tree) => tree.id === 'combat')
      ?.nodes.find((candidate) => candidate.id === 'combat.base.stance');
    assert.equal(resetNode?.target, node.target);
    assert.equal(resetNode?.customized, false);
  } finally {
    db.close();
  }
});

test('invalid node edits are rejected', async () => {
  const { db, app } = freshApp();
  try {
    const unknownField = await app.request('/api/trees/combat/nodes/combat.base.stance', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ colour: 'red' }),
    });
    assert.equal(unknownField.status, 400);

    const badTarget = await app.request('/api/trees/combat/nodes/combat.base.stance', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: -5 }),
    });
    assert.equal(badTarget.status, 400);

    const unknownNode = await app.request('/api/trees/combat/nodes/combat.nope', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: 5 }),
    });
    assert.equal(unknownNode.status, 400);
  } finally {
    db.close();
  }
});

test('tree export reflects edits and import applies known nodes only', async () => {
  const { db, app } = freshApp();
  try {
    const before = await getState(app);
    const combat = before.trees.find((tree) => tree.id === 'combat');
    const stance = combat?.nodes.find((node) => node.id === 'combat.base.stance');
    assert.ok(stance);

    const empty = await app.request('/api/trees/combat/export');
    assert.equal(empty.status, 200);
    const exported = (await empty.json()) as {
      format: string;
      tree: { id: string };
      nodes: Array<{ id: string; target: number }>;
      edges: unknown[];
    };
    assert.equal(exported.format, 'life-rpg-tree');
    assert.equal(exported.tree.id, 'combat');
    assert.equal(exported.nodes.length, 29);
    assert.ok(exported.edges.length > 0);

    const imported = await post(app, '/api/trees/combat/import', {
      nodes: [
        { id: 'combat.base.stance', target: 9, xpReward: 33 },
        { id: 'combat.base.footwork', target: stance.target },
        { id: 'combat.unknown.node', target: 1 },
      ],
    });
    assert.equal(imported.status, 200);
    const importedBody = (await imported.json()) as {
      updated: number;
      reset: number;
      skipped: number;
      state: AppState;
    };
    assert.equal(importedBody.updated, 1);
    assert.equal(importedBody.skipped, 1);

    const editedNode = importedBody.state.trees
      .find((tree) => tree.id === 'combat')
      ?.nodes.find((node) => node.id === 'combat.base.stance');
    assert.equal(editedNode?.target, 9);
    assert.equal(editedNode?.xpReward, 33);

    const after = await app.request('/api/trees/combat/export');
    const exportedAfter = (await after.json()) as { nodes: Array<{ id: string; target: number }> };
    assert.equal(exportedAfter.nodes.find((node) => node.id === 'combat.base.stance')?.target, 9);
  } finally {
    db.close();
  }
});

test('custom trees can be built, extended and removed', async () => {
  const { db, app } = freshApp();
  try {
    const created = await post(app, '/api/trees', {
      name: 'Guitar',
      domainId: 'social',
      description: 'A hobby tree for guitar practice.',
    });
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as {
      tree: { id: string; name: string };
      state: AppState;
    };
    const treeId = createdBody.tree.id;
    assert.ok(treeId.startsWith('custom-guitar'));
    assert.equal(createdBody.state.trees.length, 5);

    const root = await post(app, `/api/trees/${treeId}/nodes`, {
      title: 'Open chords',
      tier: 0,
      unit: 'sessions',
      target: 6,
      xpReward: 40,
    });
    assert.equal(root.status, 201);
    const rootBody = (await root.json()) as { node: { id: string; treeId: string } };
    assert.ok(rootBody.node.id.startsWith(`${treeId}.`));

    const child = await post(app, `/api/trees/${treeId}/nodes`, {
      title: 'Barre chords',
      tier: 1,
      target: 8,
      prereqNodeId: rootBody.node.id,
    });
    assert.equal(child.status, 201);

    const afterAdd = await getState(app);
    const guitar = afterAdd.trees.find((tree) => tree.id === treeId);
    assert.ok(guitar);
    assert.equal(guitar.custom, true);
    assert.equal(guitar.nodes.length, 2);
    const barre = guitar.nodes.find((node) => node.title === 'Barre chords');
    assert.deepEqual(barre?.unlockRule, { node: rootBody.node.id });
    assert.ok(guitar.edges.some((edge) => edge.fromNode === rootBody.node.id));

    const renamed = await app.request(`/api/trees/${treeId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Guitar & theory' }),
    });
    assert.equal(renamed.status, 200);
    assert.equal(
      ((await renamed.json()) as { state: AppState }).state.trees.find((tree) => tree.id === treeId)?.name,
      'Guitar & theory',
    );

    const removedNode = await app.request(`/api/trees/${treeId}/nodes/${rootBody.node.id}`, {
      method: 'DELETE',
    });
    assert.equal(removedNode.status, 200);
    const afterNodeDelete = (await removedNode.json()) as { state: AppState };
    const remaining = afterNodeDelete.state.trees.find((tree) => tree.id === treeId);
    assert.equal(remaining?.nodes.length, 1);
    assert.equal(remaining?.nodes[0]?.unlockRule, undefined);

    const removedTree = await app.request(`/api/trees/${treeId}`, { method: 'DELETE' });
    assert.equal(removedTree.status, 200);
    const afterTreeDelete = (await removedTree.json()) as { removed: boolean; state: AppState };
    assert.equal(afterTreeDelete.removed, true);
    assert.equal(afterTreeDelete.state.trees.find((tree) => tree.id === treeId), undefined);
  } finally {
    db.close();
  }
});

test('custom tree input is validated', async () => {
  const { db, app } = freshApp();
  try {
    const badDomain = await post(app, '/api/trees', { name: 'Nope', domainId: 'astrology' });
    assert.equal(badDomain.status, 400);

    const emptyName = await post(app, '/api/trees', { name: '   ', domainId: 'social' });
    assert.equal(emptyName.status, 400);

    const deletedSeed = await app.request('/api/trees/combat', { method: 'DELETE' });
    const deletedSeedBody = (await deletedSeed.json()) as { removed: boolean };
    assert.equal(deletedSeedBody.removed, false);
  } finally {
    db.close();
  }
});

test('season review aggregates the current season and stores a reflection note', async () => {
  const { db, app } = freshApp();
  try {
    const state = await getState(app);
    const response = await app.request('/api/review');
    assert.equal(response.status, 200);
    const review = (await response.json()) as SeasonReview;

    assert.equal(review.season.id, state.season.id);
    assert.equal(review.totalXp, 0);
    assert.equal(review.trees.length, 4);
    assert.equal(review.attributes.length, 6);
    assert.equal(review.domains.length, 0);
    assert.equal(review.note, '');

    const saved = await app.request('/api/review/note', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seasonId: review.season.id, note: 'Protect the morning block.' }),
    });
    assert.equal(saved.status, 200);

    const after = (await (await app.request('/api/review')).json()) as SeasonReview;
    assert.equal(after.note, 'Protect the morning block.');
  } finally {
    db.close();
  }
});

test('v1 ingestion accepts batches and is idempotent by event id', async () => {
  const { db, app } = freshApp();
  try {
    const body = {
      events: [
        {
          id: 'evt-1',
          type: 'activity',
          domain: 'mma',
          duration_min: 45,
          occurred_at: '2026-12-01T10:00:00+00:00',
          source: 'cli',
        },
        {
          id: 'evt-2',
          type: 'activity',
          domain: 'cyber',
          duration_min: 30,
          occurred_at: '2026-12-01T11:00:00+00:00',
          source: 'cli',
        },
        { id: 'evt-3', type: 'sleep', source: 'health', hours: 7 },
      ],
    };

    const first = await post(app, '/api/v1/events', body);
    assert.equal(first.status, 201);
    const firstBody = (await first.json()) as {
      accepted: number;
      duplicates: number;
      inbox: number;
      ids: string[];
      inboxIds: string[];
    };
    assert.equal(firstBody.accepted, 2);
    assert.equal(firstBody.duplicates, 0);
    assert.equal(firstBody.inbox, 1);
    assert.equal(firstBody.ids.length, 2);

    const second = await post(app, '/api/v1/events', body);
    const secondBody = (await second.json()) as { accepted: number; duplicates: number };
    assert.equal(secondBody.accepted, 0);
    assert.equal(secondBody.duplicates, 2);

    const state = await getState(app);
    assert.equal(state.activities.length, 2);
  } finally {
    db.close();
  }
});

test('v1 ingestion requires a bearer token once one exists', async () => {
  const { db, app } = freshApp();
  try {
    const token = createApiToken(db, 'test-client');
    const event = {
      type: 'activity',
      domain: 'mma',
      duration_min: 30,
      occurred_at: '2026-12-01T10:00:00+00:00',
      id: 'auth-1',
    };

    const denied = await post(app, '/api/v1/events', event);
    assert.equal(denied.status, 401);

    const wrong = await app.request('/api/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer nope' },
      body: JSON.stringify(event),
    });
    assert.equal(wrong.status, 401);

    const allowed = await app.request('/api/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token.token}` },
      body: JSON.stringify(event),
    });
    assert.equal(allowed.status, 201);

    // The legacy local endpoint remains open for the browser UI.
    const legacy = await post(app, '/api/events', {
      type: 'activity',
      domain: 'cyber',
      duration_min: 20,
      occurred_at: '2026-12-01T11:00:00+00:00',
      id: 'legacy-1',
    });
    assert.equal(legacy.status, 201);
  } finally {
    db.close();
  }
});

test('inbox events can be listed, resolved and replayed', async () => {
  const { db, app } = freshApp();
  try {
    const validId = insertInboxEvent(db, {
      source: 'cli',
      type: 'activity',
      payload: {
        type: 'activity',
        domain: 'mma',
        duration_min: 40,
        occurred_at: '2026-12-01T09:00:00+00:00',
        id: 'parked-1',
      },
    });
    const brokenId = insertInboxEvent(db, {
      source: 'health',
      type: 'sleep',
      payload: { type: 'sleep', hours: 7 },
    });

    const list = await app.request('/api/inbox?status=pending');
    assert.equal(list.status, 200);
    const listBody = (await list.json()) as { events: Array<{ id: string; status: string }> };
    assert.equal(listBody.events.length, 2);

    const replay = await app.request(`/api/inbox/${validId}/replay`, { method: 'POST' });
    assert.equal(replay.status, 200);
    const replayBody = (await replay.json()) as { accepted: number; status: string };
    assert.equal(replayBody.accepted, 1);
    assert.equal(replayBody.status, 'processed');

    const resolve = await post(app, `/api/inbox/${brokenId}/resolve`, { status: 'rejected' });
    assert.equal(resolve.status, 200);

    const after = await app.request('/api/inbox?status=all');
    const afterBody = (await after.json()) as {
      events: Array<{ id: string; status: string }>;
    };
    assert.equal(afterBody.events.find((event) => event.id === validId)?.status, 'processed');
    assert.equal(afterBody.events.find((event) => event.id === brokenId)?.status, 'rejected');

    const state = await getState(app);
    assert.equal(state.activities.length, 1);
  } finally {
    db.close();
  }
});
