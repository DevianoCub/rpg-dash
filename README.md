# Life RPG

A local-first dashboard that treats real life as an RPG: a character sheet, daily quests,
season focus, and skill trees that answer the only question that matters — *what is the
next concrete step?*

The UI is in English. The design is intentionally opinionated: the app is a **focus tool**,
not a collector of every hobby. Three domains get full XP per season, everything else is
tracked passively and never punished.

## Status

Phase D is complete: importers, screen-time reports, explainable suggestions, custom trees,
a deep rank ladder and a batch ingestion API all run against the same local SQLite database.

```
npm install
npm run dev       # hub on :3000 + UI on :5173
npm test          # 94 tests
npm run typecheck
npm run build     # production bundle in dist/
npm start         # one process: API + static UI on :3000
npm run rpg -- today   # local CLI against data/rpg.db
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
| Seed | `src/data/` | 9 domains (including `craft` for hobby trees), 6 attributes, 4 trees / 80 nodes, 44 quests, season 1 |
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

## What Phase D contains

| Area | File | What it does |
|---|---|---|
| Ranks | `src/core/rank.ts` | 19-tier E→SS ladder over a 0–100 score; attributes, trees and the character all use it |
| Slow progression | `src/core/level.ts`, `tests/rank.test.ts` | The curve and tests keep the top out of reach for months; rank is depth *and* breadth |
| Custom trees | `src/server/customTrees.ts`, `src/web/pages/Tree.tsx` | Build a tree for any hobby, add nodes with prerequisites, rename/delete, all in the UI |
| Usage | `src/importers/activitywatch.ts`, `src/server/usage.ts` | Aggregate window events into per-day app time, categories, top apps and a 28-day report |
| Importers | `src/importers/wakatime.ts`, `github.ts`, `htb.ts` | Idempotent programming, open-source and cyber activities from real accounts |
| Suggestions | `src/data/suggestions.ts`, `src/server/suggestions.ts` | Curated projects + available nodes, with reasons, diversity caps and screen-time awareness |
| Ingestion v1 | `src/server/ingest.ts`, `src/server/app.ts` | Batch `POST /api/v1/events`, idempotency by event id, token auth, inbox list/replay |
| CLI | `src/cli.ts` | `log`, `today`, `review`, `tree`, `usage`, `import`, `token`, `inbox`, `export` |

### Using it

Open `http://127.0.0.1:5173` during development. The hub listens on `127.0.0.1:3000` only.
The browser-facing API has no auth; only `/api/v1/events` can require a bearer token. Do not
expose the hub without a proxy and authentication in front.

- **Today** — the keystone quest plus two extras, one-tap complete/undo, reroll, quick log,
  today's entries, **What next** suggestions, next unlocks and 28-day signals.
- **Suggestions** — up to six explainable next steps. Each card shows why it appeared
  (`Open node in Combat`, `Season focus`, `Cybersecurity idle 12d`, `Screen time heavy on
  YouTube`), its domain and a realistic session length. Candidates come from curated
  project/study templates *and* from nodes that are already reachable in any tree, including
  your own custom trees. A diversity cap keeps one domain or tree from filling the board.
- **Character** — overall rank, attribute radar with per-attribute ranks, time ledger,
  screen-time report (top apps, categories, daily average), 28-day consistency heatmap and
  the domain configuration table.
- **Skill tree** — switch between the shipped trees and any trees you built, pan/scroll,
  inspect unlock rules and log a session directly against a node. The node is suggested,
  never required. Every tree shows its own rank.
- **Build a tree** — **New tree** lets you create a ladder for any hobby (guitar, chess,
  cooking, languages). Custom trees support **Add node**, a prerequisite picker, **Rename**
  and **Delete tree**; custom nodes can be edited and deleted inline. Seed trees cannot be
  deleted, so the shipped content stays intact.
- **Edit node** — change title, description, target, XP reward, tier and the unlock rule
  (JSON). Edits are stored as overrides in SQLite, marked `edited`, and can be reset to the
  shipped defaults. Export/import a tree as JSON to back it up or move it between machines.
- **Review** — the current season at a glance: XP and sessions, active days and consistency,
  longest streak, weekly XP bars, where XP came from, attribute movement, per-tree rank and
  progress, and a reflection note stored with the season.
- Logging takes the domain, minutes, intensity and an optional note. Logging against a node
  is optional; a session still counts for XP without it.
- Clicking **Log a 60 min session** in the tree prefills the quick log on Today.

### CLI

The CLI opens the same SQLite file as the hub, so it works offline and needs no server.

```bash
npm run rpg -- today
npm run rpg -- log --domain mma --minutes 60 --intensity hard --note "clinch rounds"
npm run rpg -- tree list
npm run rpg -- tree show combat
npm run rpg -- usage --days 28
npm run rpg -- import activitywatch --days 7
npm run rpg -- import wakatime --days 14   # needs WAKATIME_API_KEY
npm run rpg -- import github --days 14     # needs GITHUB_USER / GITHUB_TOKEN
npm run rpg -- import htb                   # needs HTB_TOKEN
npm run rpg -- token create --name phone
npm run rpg -- inbox list
npm run rpg -- inbox replay <id>
```

`RPG_DB` overrides the database path. Importers are idempotent: running the same sync twice
does not duplicate activities.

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
| `POST` | `/api/events` | Single-event ingestion; `type: "activity"` is stored, other types go to `inbox_event` |
| `POST` | `/api/v1/events` | Batch ingestion: one event, an array, or `{ events: [...] }` (max 500) |
| `GET` | `/api/usage?days=28&day=` | Screen-time report: top apps, categories, daily totals |
| `GET` | `/api/inbox?status=pending` | Parked events, newest first |
| `POST` | `/api/inbox/:id/resolve` | Mark an inbox event `pending`, `processed`, `rejected` or `duplicate` |
| `POST` | `/api/inbox/:id/replay` | Re-run a parked event and record the outcome |
| `POST` | `/api/trees` | Create a custom tree |
| `PATCH` | `/api/trees/:treeId` | Rename / redescribe a custom tree |
| `DELETE` | `/api/trees/:treeId` | Delete a custom tree and its nodes |
| `POST` | `/api/trees/:treeId/nodes` | Add a node to a custom tree, optionally with a prerequisite |
| `DELETE` | `/api/trees/:treeId/nodes/:nodeId` | Delete a node from a custom tree |
| `GET` | `/api/trees/:treeId/export` | Download one effective tree (after local edits) as JSON |
| `POST` | `/api/trees/:treeId/import` | Apply node fields from JSON; unknown ids are skipped and counted |
| `PATCH` | `/api/trees/:treeId/nodes/:nodeId` | Edit a node; stored as a `tree_override` patch |
| `DELETE` | `/api/trees/:treeId/nodes/:nodeId/override` | Reset a node to the shipped defaults |
| `GET` | `/api/review?season=s1` | Season review aggregates and the stored reflection note |
| `PUT` | `/api/review/note` | Save the season reflection note |
| `GET` | `/api/export` | Download activities, quests and settings as JSON |

Activity imports are idempotent through `UNIQUE(source, source_ref)`. Events carry their own
`id` (or `sourceRef`), which becomes the idempotency key. An event with an unknown `type` or
a malformed payload is parked in the inbox with a `202` instead of being dropped.

`/api/v1/events` is open on a fresh install. Once you create a token with
`npm run rpg -- token create`, every v1 request must send `Authorization: Bearer <token>`
(or `X-API-Token`). The browser-facing `/api/events` stays open because it only listens on
`127.0.0.1`.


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

**Ranks**

One ladder is shared by attributes, trees and the character: **E III → E II → … → S I → SS**,
19 tiers over a 0–100 score.

```
attribute rank   = rank(attr score)                    # 25k XP ≈ SS for one attribute
tree rank        = rank(0.6 × mastered/total + 0.4 × completion)
character rank   = rank(0.65 × mean(attr scores) + 0.35 × mastered nodes / all nodes)
```

`SS` starts at score 90, so it needs both breadth and depth. A couple of months focused on
one area lands around B/A in that area, not at the top: the character score is dragged down
by untouched attributes and unmastered trees. The tests assert that a realistic MMA volume
cannot reach `SS`, that one maxed attribute alone stays below 20, and that level 20/50 still
require >30k / >300k XP.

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
- **Ingestion is live.** `POST /api/v1/events` accepts batches, stores activities
  idempotently, requires a bearer token once one exists and parks everything else in
  `inbox_event` with a replay path.
- **Screen time is a meta domain** with `xp_weight = 0`: tracked for the time ledger and the
  usage report, never for XP. ActivityWatch window events are aggregated per app and day,
  then classified into transparent categories (coding, learning, video, social, games, …).
- **Suggestions are derived, not stored.** They are rebuilt from the current trees, node
  progress, neglect flags and the last 28 days of app usage, so they react immediately to a
  new session or a new custom node.
- **Custom trees are data, not schema.** They live in `settings` under `custom_trees:v1` and
  are merged with the code seed on every state build; node overrides still apply on top.
- **Tokens store only a hash.** `npm run rpg -- token create` prints the plaintext once;
  the `api_token` table keeps a SHA-256 hash, scopes and last-used time.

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
| D ✅ | Importers, screen-time report, suggestions, custom trees, deep ranks, CLI, v1 batch ingestion + tokens + inbox |
| E | Analytics and correlations, weekly report, export/import UI, inbox UI |
| F | Telegram bot, background sync, LAN/Tailscale access with authentication |
