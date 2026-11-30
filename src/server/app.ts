import { Hono } from 'hono';
import type { DatabaseSync } from 'node:sqlite';
import { serveStatic } from '@hono/node-server/serve-static';
import { newActivity } from '../core/activity.ts';
import { isDayKey, localIso, todayKey } from '../core/time.ts';
import type { Intensity, SourceKind } from '../core/types.ts';
import { DOMAIN_MAP } from '../data/domains.ts';
import { QUEST_TEMPLATE_MAP } from '../data/quests.ts';
import {
  completeQuest,
  deleteActivity,
  exportAll,
  getSetting,
  insertActivity,
  insertInboxEvent,
  setSetting,
  uncompleteQuest,
} from '../db/store.ts';
import { buildAppState } from './state.ts';
import { buildSeasonReview } from './review.ts';
import { exportTree, importTree, resetNodeOverride, updateNodeOverride } from './trees.ts';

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
   * Ingestion endpoint, designed in Phase A and wired up now. Only `activity`
   * is handled; everything else is parked in the inbox instead of being lost.
   */
  app.post('/api/events', async (c) => {
    const body = await readJson(c.req.raw);
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    const type = typeof body.type === 'string' ? body.type : 'unknown';
    const source = typeof body.source === 'string' ? body.source : 'import';
    const sourceRef = typeof body.sourceRef === 'string' ? body.sourceRef : undefined;

    if (type !== 'activity') {
      const inboxId = insertInboxEvent(db, { source, sourceRef, type, payload: body });
      return c.json({ accepted: 0, duplicates: 0, inbox: 1, inboxIds: [inboxId] }, 202);
    }

    try {
      const startedAt = typeof body.occurred_at === 'string'
        ? body.occurred_at
        : typeof body.startedAt === 'string'
          ? body.startedAt
          : localIso();
      const domainId = String(body.domain ?? body.domainId ?? '');
      if (!DOMAIN_MAP.has(domainId)) throw new Error(`Unknown domain: ${domainId}`);

      const intensity = (typeof body.intensity === 'string' ? body.intensity : 'normal') as Intensity;
      if (!INTENSITIES.has(intensity)) throw new Error(`Unknown intensity: ${intensity}`);

      const rawNodes = body.nodes ?? body.nodeIds;
      const activity = newActivity({
        startedAt,
        durationMin: Number(body.duration_min ?? body.durationMin),
        domainId,
        intensity,
        source: (SOURCES.has(source) ? source : 'import') as SourceKind,
        sourceRef,
        note: typeof body.note === 'string' ? body.note : undefined,
        nodeIds: toNodeIds(rawNodes),
        metrics: toMetrics(body.metrics),
      });

      const result = insertActivity(db, activity);
      return c.json(
        {
          accepted: result.duplicate ? 0 : 1,
          duplicates: result.duplicate ? 1 : 0,
          inbox: 0,
          ids: [result.activity.id],
        },
        result.duplicate ? 200 : 201,
      );
    } catch (error) {
      const inboxId = insertInboxEvent(db, {
        source,
        sourceRef,
        type,
        payload: body,
        error: error instanceof Error ? error.message : 'Invalid event',
      });
      return c.json({ accepted: 0, duplicates: 0, inbox: 1, inboxIds: [inboxId] }, 202);
    }
  });

  app.get('/api/export', (c) => {
    c.header('Content-Disposition', `attachment; filename="life-rpg-${todayKey()}.json"`);
    return c.json(exportAll(db));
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
