# Life RPG

A local-first dashboard that treats real life as an RPG: a character sheet, daily quests,
season focus, and skill trees that answer the only question that matters — *what is the
next concrete step?*

The UI is in English. The design is intentionally opinionated: the app is a **focus tool**,
not a collector of every hobby. Three domains get full XP per season, everything else is
tracked passively and never punished.

## Status

Phase A is complete: the engine and the data model, with tests and a terminal demo.
No web UI yet.

```
npm install
npm run demo      # three weeks of synthetic life -> character sheet
npm test          # 61 tests
npm run typecheck
```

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
| Seed | `src/data/` | 8 domains, 6 attributes, 29 combat nodes, 36 quests, season 1 |
| Demo | `src/demo.ts` | End-to-end run of the engine |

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

The plan mentioned Bun. This machine has Node 24, which runs TypeScript natively and ships
`node:sqlite`, so Phase A needs zero runtime dependencies. Hono and a browser client can be
added on Node later; nothing in `src/core` depends on the runtime.

## Roadmap

| Phase | Scope |
|---|---|
| A ✅ | Engine, schema, seed, tests, demo |
| B | Hub (HTTP API) + PWA shell + manual logging |
| C | Combat tree UI + quests + season view |
| D | `POST /api/v1/events` + CLI + ActivityWatch poller |
| E | Analytics, correlations, weekly report |
| F | Programming tree, Telegram bot, sync, mobile access |
