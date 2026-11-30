# Life RPG

A local-first dashboard that treats real life as an RPG: a character sheet, daily quests,
season focus, and skill trees that answer the only question that matters — *what is the
next concrete step?*

The UI is in English. The design is intentionally opinionated: the app is a **focus tool**,
not a collector of every hobby. Three domains get full XP per season, everything else is
tracked passively and never punished.

## Status

Phase C is complete: four skill trees, a season review screen and local tree editing all run
against the same local SQLite database.

```
npm install
npm run dev       # hub on :3000 + UI on :5173
npm test          # 74 tests
npm run typecheck
npm run build     # production bundle in dist/
npm start         # one process: API + static UI on :3000
```

The only required runtime is Node 24. Bun 1.4.4 is available through `nix-shell shell.nix`
and runs the same code (`node:sqlite` is supported there too), but the project does not
depend on it.

## What Phase A contains

| Area | File | What it does |
|---|---|---|
| Types | `src/core/types.ts` | Domains, activities, skill nodes, quests, seasons, conditions |
| XP engine | `src/core/xp.ts` | `dayKey` (04:00 cutoff), `activityXp`, `closeDay`, attribute split |
| Levels | `src/core/level.ts` | Slow curve, titles from Novice to Legend |
| Skill trees | `src/core/unlock.ts`, `src/core/progress.ts` | Unlock DSL, progress, next best step |
| Quests | `src/core/quests.ts` | Neglect-weighted picks, keystone, deterministic rerolls |
| Analytics | `src/core/analytics.ts` | Balance, focus ratio, consistency, regret flags, correlations |
| Conditions | `src/core/conditions.ts` | Injury / illness / deload / travel modifiers |
| Schema | `src/db/schema.sql` | Full SQLite schema, including ingestion tables |
| Seed | `src/data/` | 8 domains, 6 attributes, 4 trees / 80 nodes, 44 quests, season 1 |
| Demo | `src/demo.ts` | End-to-end run of the engine |

## What Phase B contains

| Area | File | What it does |
|---|---|---|
| Aggregation | `src/core/world.ts` | One `buildWorldState` call derives XP, attributes, levels, node progress, streaks |
| Persistence | `src/db/store.ts` | Activity/quest CRUD, settings, inbox, JSON export on top of `node:sqlite` |
| API | `src/server/app.ts` | Hono routes for state, activities, quests, ingestion and export |
| Server | `src/server/index.ts` | Binds `127.0.0.1:3000`, opens `data/rpg.db`, graceful shutdown |
| State mapping | `src/server/state.ts` | Turns the world into view models: quests, ledger, regrets, next unlocks |
| UI | `src/web/` | Today, Character and Skill tree pages, quick log, radar, heatmap |
| PWA | `public/` | Manifest, icon, offline shell service worker |
| Dev runner | `scripts/dev.mjs` | Runs the API with `--watch` and Vite together |

## What Phase C contains

| Area | File | What it does |
|---|---|---|
| Tree registry | `src/data/trees/index.ts` | One registry for combat, cyber, programming and reading; edges derive from unlock rules |
| New trees | `src/data/trees/cyber.ts`, `programming.ts`, `reading.ts` | 18 / 17 / 16 nodes across five tiers, each ending in a capstone |
| Tree content | `src/data/quests.ts` | 44 quests, each optionally pointing at a node in any tree |
| Overrides | `src/db/schema.sql`, `src/db/store.ts` | `tree_override` keeps user edits while the code seed stays the base layer |
| Tree service | `src/server/trees.ts` | Effective trees, patch validation, JSON export/import, reset to shipped defaults |
| Review | `src/server/review.ts` | Season XP, weekly buckets, domain shares, attribute deltas, tree progress, streaks |
| API | `src/server/app.ts` | Tree export/import, node PATCH/reset, season review and reflection note |
| UI | `src/web/pages/Tree.tsx`, `Review.tsx` | Tree switcher, node editing, import/export, season review dashboard |

### Using it

Open `http://127.0.0.1:5173` during development. The hub listens on `127.0.0.1:3000` only;
there is no auth, so do not expose it without putting a proxy and authentication in front.

- **Today** — the keystone quest plus two extras, one-tap complete/undo, reroll, quick log,
  today's entries, next unlocks and 28-day signals.
- **Character** — attribute radar, per-attribute XP, time ledger, 28-day consistency heatmap
  and the domain configuration table.
- **Skill tree** — switch between combat, cyber, programming and reading, pan/scroll a tree,
  inspect unlock rules and log a session directly against a node. The node is suggested,
  never required.
- **Edit node** — change title, description, target, XP reward, tier and the unlock rule
  (JSON). Edits are stored as overrides in SQLite, marked `edited`, and can be reset to the
  shipped defaults. Export/import a tree as JSON to back it up or move it between machines.
- **Review** — the current season at a glance: XP and sessions, active days and consistency,
  longest streak, weekly XP bars, where XP came from, attribute movement, per-tree progress
  and a reflection note stored with the season.
- Logging takes the domain, minutes, intensity and an optional note. Logging against a node
  is optional; a session still counts for XP without it.
- Clicking **Log a 60 min session** in the tree prefills the quick log on Today.

### API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and the current day key |
| `GET` | `/api/state?day=YYYY-MM-DD` | Full view model for a day (default: today) |
| `POST` | `/api/activities` | Log one activity |
| `DELETE` | `/api/activities/:id` | Delete an activity and recompute XP |
| `POST` | `/api/quests/:templateId/complete` | Complete a daily quest |
| `DELETE` | `/api/quests/:templateId/complete?day=` | Undo a completion |
| `POST` | `/api/quests/reroll` | Reroll today's quests |
| `POST` | `/api/events` | Ingestion endpoint; `type: "activity"` is stored, other types go to `inbox_event` |
| `GET` | `/api/trees/:treeId/export` | Download one effective tree (after local edits) as JSON |
| `POST` | `/api/trees/:treeId/import` | Apply node fields from JSON; unknown ids are skipped and counted |
| `PATCH` | `/api/trees/:treeId/nodes/:nodeId` | Edit a node; stored as a `tree_override` patch |
| `DELETE` | `/api/trees/:treeId/nodes/:nodeId/override` | Reset a node to the shipped defaults |
| `GET` | `/api/review?season=s1` | Season review aggregates and the stored reflection note |
| `PUT` | `/api/review/note` | Save the season reflection note |
| `GET` | `/api/export` | Download activities, quests and settings as JSON |

Activity imports are idempotent through `UNIQUE(source, source_ref)`. An event with an
unknown `type` is parked in the inbox with a `202` instead of being dropped.


## The formulas

**XP for one activity**

```
xp = effectiveMinutes
   × intensity        (recovery 0.5 · light 0.8 · normal 1.0 · hard 1.4 · max 1.8)
   × domain weight    (MMA 1.2 · cyber 1.1 · reading 0.6 · screen 0)
   × source trust     (manual 1.0 · verified 1.15)
   × season focus     (focus 1.0 · outside 0.8)
   × domain status    (active 1.0 · passive 0.6 · archived 0)
   × condition        (injury/deload multipliers)
```

Minutes above `dailyCapMin` count at 30%, so grinding one domain has diminishing returns.

**Attributes**

`attr_xp += xp × domain_attribute.weight`, then `score = min(100, 20 × √(attr_xp / 1000))`.
1k XP → 20, 4k → 40, 9k → 60, 25k → 100.

**Levels**

`xpToNext(L) = round(100 × L^1.3 / 10) × 10`. Level 20 takes roughly seven months of
consistent training; level 50 is a multi-year achievement on purpose.

**Day boundary**

A day ends at **04:00 local time**. A session at 03:30 belongs to the previous day.

**Quest weighting**

```
weight = neglect × freshness × focus × priority × template weight
neglect   = min(1, days_since_last / 10) + 0.15
freshness = 1 / (1 + sessions_last_7d / 3)
focus     = 1.6 inside the season focus, 0.8 outside
```

The keystone quest always comes from the most neglected focus domain, so the RNG cannot
let you coast on your favourite hobby. Daily quests are seeded by the day string, so they
are stable if you reload the page.

**Skill tree unlock DSL**

```json
{
  "all": [
    { "node": "combat.base.stance", "status": "mastered" },
    { "attr": "DEX", "min": 25 },
    { "domainMinutes": { "domain": "mma", "total": 1200 } }
  ]
}
```

Nodes are visible when their rule is 80% satisfied; a node is never mastered without the
required evidence. Progress is counted from activities tagged with the node — logging is
optional, but it is how the tree stays alive.

## Data model notes

- **Activities are immutable.** XP is derived and written to an append-only `xp_ledger`
  with a `formula_version`, so changing a multiplier never corrupts history.
- **Imports are idempotent** via `UNIQUE(source, source_ref)`.
- **Nothing is dropped silently.** Unknown domains or malformed payloads go to
  `inbox_event` for review.
- **Ingestion is designed in, not bolted on.** `api_token`, `inbox_event`, `project_session`
  and `app_usage` are already in the schema for the future hub (`POST /api/v1/events`).
- **Screen time is a meta domain** with `xp_weight = 0`: tracked for the time ledger,
  never for XP.

## Why Node instead of Bun

Bun 1.4.4 is available via `nix-shell shell.nix`, and the project runs under it. The default
commands use Node 24 because it runs TypeScript natively and ships `node:sqlite`, so the
engine and the hub need no extra tooling. Nothing in `src/core` depends on the runtime, and
switching the scripts to `bun` is a one-line change per script.

## Local data

The SQLite database lives at `data/rpg.db` (`RPG_DB` overrides it) and is ignored by git.
Use **Export JSON** at `/api/export` for backups or for moving the campaign to another
machine. Activities are the source of truth: deleting one or changing a formula only
recomputes derived values, it never rewrites history silently.

## Roadmap

| Phase | Scope |
|---|---|
| A ✅ | Engine, schema, seed, tests, demo |
| B ✅ | Hub (HTTP API) + PWA shell + manual logging + daily quests + combat tree UI |
| C ✅ | More trees (cyber, programming, reading), season review, node editing + JSON import/export |
| D | `POST /api/v1/events` clients + CLI + ActivityWatch/device pollers |
| E | Analytics, correlations, weekly report, export/import UI |
| F | Telegram bot, sync, LAN/Tailscale access with authentication |
