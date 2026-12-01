import { Hono } from 'hono';
import type { DatabaseSync } from 'node:sqlite';
import { serveStatic } from '@hono/node-server/serve-static';
import { newActivity } from '../core/activity.ts';
import { isDayKey, localIso, todayKey } from '../core/time.ts';
import type { EvidenceKind, Intensity, NodeKind, NodeUnit, SourceKind } from '../core/types.ts';
import { DOMAIN_MAP } from '../data/domains.ts';
import { QUEST_TEMPLATE_MAP } from '../data/quests.ts';
import {
  completeQuest,
  deleteActivity,
  exportAll,
  getSetting,
  insertActivity,
  listInboxEvents,
  setInboxStatus,
  setSetting,
  uncompleteQuest,
} from '../db/store.ts';
import { ingestBatch, ingestEvent, replayInboxEvent } from './ingest.ts';
import { hasActiveTokens, verifyApiToken } from './tokens.ts';
import { buildAppState } from './state.ts';
import { buildSeasonReview } from './review.ts';
import { buildUsageReport } from './usage.ts';
import { exportTree, importTree, resetNodeOverride, updateNodeOverride } from './trees.ts';
import {
  addCustomNode,
  createCustomTree,
  deleteCustomNode,
  deleteCustomTree,
  updateCustomTree,
} from './customTrees.ts';

const INTENSITIES: ReadonlySet<string> = new Set(['recovery', 'light', 'normal', 'hard', 'max']);
const SOURCES: ReadonlySet<string> = new Set([
  'manual',
  'cli',
  'github',
  'wakatime',
  'activitywatch',
  'htb',
  'health',
  'telegram',
  'import',
]);

export function createApp(db: DatabaseSync): Hono {
  const app = new Hono();

  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  });

  app.options('/api/*', (c) => c.body(null, 204));

  app.onError((error, c) => {
    console.error('[api]', error);
    return c.json({ error: error instanceof Error ? error.message : 'Unknown error' }, 500);
  });

  app.get('/api/health', (c) => c.json({ ok: true, today: todayKey() }));

  app.get('/api/state', (c) => {
    const day = c.req.query('day');
    return c.json(buildAppState(db, day));
  });

  app.post('/api/activities', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      const startedAt = typeof body.startedAt === 'string' ? body.startedAt : localIso();
      const domainId = String(body.domainId ?? '');
      if (!DOMAIN_MAP.has(domainId)) return c.json({ error: `Unknown domain: ${domainId}` }, 400);

      const durationMin = Number(body.durationMin);
      const intensity = (typeof body.intensity === 'string' ? body.intensity : 'normal') as Intensity;
      if (!INTENSITIES.has(intensity)) return c.json({ error: `Unknown intensity: ${intensity}` }, 400);

      const source = (typeof body.source === 'string' ? body.source : 'manual') as SourceKind;
      if (!SOURCES.has(source)) return c.json({ error: `Unknown source: ${source}` }, 400);

      const activity = newActivity({
        startedAt,
        durationMin,
        domainId,
        intensity,
        source,
        sourceRef: typeof body.sourceRef === 'string' ? body.sourceRef : undefined,
        note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined,
        nodeIds: toNodeIds(body.nodeIds),
        metrics: toMetrics(body.metrics),
      });

      const result = insertActivity(db, activity);
      return c.json(
        {
          activity: result.activity,
          duplicate: result.duplicate,
          state: buildAppState(db, result.activity.day),
        },
        result.duplicate ? 200 : 201,
      );
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Invalid activity' }, 400);
    }
  });

  app.delete('/api/activities/:id', (c) => {
    const id = c.req.param('id');
    const deleted = deleteActivity(db, id);
    if (!deleted) return c.json({ error: 'Activity not found' }, 404);
    return c.json({ deleted: true, state: buildAppState(db, todayKey()) });
  });

  app.post('/api/quests/:templateId/complete', async (c) => {
    const templateId = c.req.param('templateId');
    const template = QUEST_TEMPLATE_MAP.get(templateId);
    if (!template) return c.json({ error: `Unknown quest: ${templateId}` }, 404);

    const body = (await readJson(c.req.raw)) ?? {};
    const day = typeof body.day === 'string' && isDayKey(body.day) ? body.day : todayKey();

    completeQuest(db, {
      templateId,
      day,
      title: template.title,
      scope: template.scope,
      domainId: template.domainId,
      xp: template.xpBase,
      gold: Math.round(template.xpBase * 0.2 * 100) / 100,
      seasonId: undefined,
    });

    return c.json({ completed: true, state: buildAppState(db, day) });
  });

  app.delete('/api/quests/:templateId/complete', (c) => {
    const templateId = c.req.param('templateId');
    const day = c.req.query('day');
    const targetDay = day && isDayKey(day) ? day : todayKey();
    const removed = uncompleteQuest(db, targetDay, templateId);
    if (!removed) return c.json({ error: 'Quest was not completed' }, 404);
    return c.json({ removed: true, state: buildAppState(db, targetDay) });
  });

  app.post('/api/quests/reroll', async (c) => {
    const body = (await readJson(c.req.raw)) ?? {};
    const day = typeof body.day === 'string' && isDayKey(body.day) ? body.day : todayKey();
    const key = `quest_salt:${day}`;
    const current = Number(getSetting(db, key) ?? '0');
    setSetting(db, key, String(Number.isFinite(current) ? current + 1 : 1));
    return c.json({ rerolled: true, state: buildAppState(db, day) });
  });

  /**
   * Ingestion endpoint. Only `activity` events become activities; everything
   * else is parked in the inbox instead of being lost.
   */
  app.post('/api/events', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    const result = ingestEvent(db, body);
    return c.json(result, ingestStatus(result));
  });

  /**
   * v1 batch ingestion for local clients. Accepts a single event, an array,
   * or `{ events: [...] }`. If at least one API token exists, a bearer token
   * is required; on a fresh install the local hub stays open.
   */
  app.use('/api/v1/events', async (c, next) => {
    if (hasActiveTokens(db)) {
      const header = c.req.header('authorization') ?? '';
      const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
      const token = bearer || (c.req.header('x-api-token') ?? '');
      if (!token || !verifyApiToken(db, token)) {
        return c.json({ error: 'Unauthorized: send a valid bearer token' }, 401);
      }
    }
    await next();
  });

  app.post('/api/v1/events', async (c) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const events = Array.isArray(raw)
      ? raw
      : isRecord(raw) && Array.isArray(raw.events)
        ? raw.events
        : [raw];

    if (events.length === 0) return c.json({ error: 'No events supplied' }, 400);
    if (events.length > 500) return c.json({ error: 'Too many events in one batch (max 500)' }, 400);

    const result = ingestBatch(db, events);
    return c.json(result, ingestStatus(result));
  });

  app.get('/api/inbox', (c) => {
    const status = c.req.query('status') ?? 'pending';
    const limit = Number(c.req.query('limit') ?? 50);
    return c.json({
      events: listInboxEvents(db, {
        status,
        limit: Number.isFinite(limit) ? limit : 50,
      }),
    });
  });

  app.post('/api/inbox/:id/resolve', async (c) => {
    const body = (await readJson(c.req.raw)) ?? {};
    const status = body.status;
    if (status !== 'pending' && status !== 'processed' && status !== 'rejected' && status !== 'duplicate') {
      return c.json({ error: 'status must be pending, processed, rejected or duplicate' }, 400);
    }
    const updated = setInboxStatus(db, c.req.param('id'), status);
    if (!updated) return c.json({ error: 'Inbox event not found' }, 404);
    return c.json({ updated: true, status });
  });

  app.post('/api/inbox/:id/replay', (c) => {
    const result = replayInboxEvent(db, c.req.param('id'));
    if (!result) return c.json({ error: 'Inbox event not found' }, 404);
    return c.json(result);
  });

  app.get('/api/export', (c) => {
    c.header('Content-Disposition', `attachment; filename="life-rpg-${todayKey()}.json"`);
    return c.json(exportAll(db));
  });

  app.post('/api/trees', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      const tree = createCustomTree(db, {
        name: String(body.name ?? ''),
        domainId: String(body.domainId ?? ''),
        description: typeof body.description === 'string' ? body.description : undefined,
      });
      return c.json({ tree, state: buildAppState(db, todayKey()) }, 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not create tree' }, 400);
    }
  });

  app.patch('/api/trees/:treeId', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      const tree = updateCustomTree(db, c.req.param('treeId'), {
        ...(body.name !== undefined ? { name: String(body.name) } : {}),
        ...(body.description !== undefined ? { description: String(body.description) } : {}),
        ...(body.domainId !== undefined ? { domainId: String(body.domainId) } : {}),
      });
      return c.json({ tree, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not update tree' }, 400);
    }
  });

  app.delete('/api/trees/:treeId', (c) => {
    try {
      const removed = deleteCustomTree(db, c.req.param('treeId'));
      return c.json({ removed, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not delete tree' }, 400);
    }
  });

  app.post('/api/trees/:treeId/nodes', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      const node = addCustomNode(db, c.req.param('treeId'), {
        title: String(body.title ?? ''),
        description: typeof body.description === 'string' ? body.description : undefined,
        ...(body.tier !== undefined ? { tier: Number(body.tier) } : {}),
        ...(body.kind !== undefined ? { kind: body.kind as NodeKind } : {}),
        ...(body.unit !== undefined ? { unit: body.unit as NodeUnit } : {}),
        ...(body.target !== undefined ? { target: Number(body.target) } : {}),
        ...(body.xpReward !== undefined ? { xpReward: Number(body.xpReward) } : {}),
        ...(body.evidence !== undefined ? { evidence: body.evidence as EvidenceKind } : {}),
        ...(typeof body.prereqNodeId === 'string' && body.prereqNodeId ? { prereqNodeId: body.prereqNodeId } : {}),
      });
      return c.json({ node, state: buildAppState(db, todayKey()) }, 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not add node' }, 400);
    }
  });

  app.delete('/api/trees/:treeId/nodes/:nodeId', (c) => {
    try {
      const removed = deleteCustomNode(db, c.req.param('treeId'), c.req.param('nodeId'));
      return c.json({ removed, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not delete node' }, 400);
    }
  });

  app.get('/api/trees/:treeId/export', (c) => {
    try {
      const payload = exportTree(db, c.req.param('treeId'));
      c.header('Content-Disposition', `attachment; filename="tree-${payload.tree.id}-${todayKey()}.json"`);
      return c.json(payload);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Unknown tree' }, 404);
    }
  });

  app.post('/api/trees/:treeId/import', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      const result = importTree(db, c.req.param('treeId'), body);
      return c.json({ ...result, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Import failed' }, 400);
    }
  });

  app.patch('/api/trees/:treeId/nodes/:nodeId', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    try {
      updateNodeOverride(db, c.req.param('treeId'), c.req.param('nodeId'), body);
      return c.json({ saved: true, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Invalid node patch' }, 400);
    }
  });

  app.delete('/api/trees/:treeId/nodes/:nodeId/override', (c) => {
    try {
      const removed = resetNodeOverride(db, c.req.param('treeId'), c.req.param('nodeId'));
      return c.json({ removed, state: buildAppState(db, todayKey()) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Unknown node' }, 400);
    }
  });

  app.get('/api/usage', (c) => {
    const days = Number(c.req.query('days') ?? 28);
    const toDay = c.req.query('day');
    try {
      return c.json(
        buildUsageReport(db, {
          days: Number.isFinite(days) ? days : 28,
          ...(toDay && isDayKey(toDay) ? { toDay } : {}),
        }),
      );
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Could not build usage report' }, 400);
    }
  });

  app.get('/api/review', (c) => {
    try {
      return c.json(buildSeasonReview(db, c.req.query('season')));
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Unknown season' }, 404);
    }
  });

  app.put('/api/review/note', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    const seasonId = typeof body.seasonId === 'string' ? body.seasonId : 's1';
    const note = typeof body.note === 'string' ? body.note : '';
    if (note.length > 5000) return c.json({ error: 'Note is too long (max 5000 characters)' }, 400);

    try {
      buildSeasonReview(db, seasonId);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Unknown season' }, 404);
    }

    setSetting(db, `season_note:${seasonId}`, note);
    return c.json({ saved: true, note });
  });

  if (process.env.NODE_ENV === 'production') {
    app.use('*', serveStatic({ root: './dist' }));
    app.get('*', serveStatic({ path: './dist/index.html' }));
  }

  return app;
}

function ingestStatus(result: { accepted: number; duplicates: number; inbox: number }): 200 | 201 | 202 {
  if (result.accepted > 0) return 201;
  if (result.duplicates > 0) return 200;
  return 202;
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

function toNodeIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value.filter((id): id is string => typeof id === 'string');
  return ids.length > 0 ? ids : undefined;
}

function toMetrics(value: unknown): Record<string, number | string | boolean> | undefined {
  if (!isRecord(value)) return undefined;
  const metrics: Record<string, number | string | boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'number' || typeof entry === 'string' || typeof entry === 'boolean') {
      metrics[key] = entry;
    }
  }
  return Object.keys(metrics).length > 0 ? metrics : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
