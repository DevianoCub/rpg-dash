import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ATTRIBUTES, CURRENT_SEASON, DOMAINS, DOMAIN_ATTRIBUTES } from '../data/domains.ts';
import { COMBAT_EDGES, COMBAT_NODES, COMBAT_TREE } from '../data/trees/combat.ts';
import { QUEST_TEMPLATES } from '../data/quests.ts';

const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));

export function openDatabase(path = ':memory:'): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');
  return db;
}

export function applySchema(db: DatabaseSync): void {
  db.exec(readFileSync(SCHEMA_PATH, 'utf8'));
}

/** Idempotent seed of reference data. Safe to call on every start. */
export function seedReferenceData(db: DatabaseSync): void {
  const insertAttribute = db.prepare(
    'INSERT OR IGNORE INTO attribute(id, name, description) VALUES (?, ?, ?)',
  );
  const insertDomain = db.prepare(
    `INSERT OR IGNORE INTO domain(id, name, kind, io_role, xp_weight, daily_cap_min, status, priority, color, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertWeight = db.prepare(
    'INSERT OR IGNORE INTO domain_attribute(domain_id, attribute_id, weight) VALUES (?, ?, ?)',
  );
  const insertSeason = db.prepare(
    `INSERT OR IGNORE INTO season(id, name, theme, starts_on, ends_on, status)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const insertFocus = db.prepare(
    'INSERT OR IGNORE INTO season_focus(season_id, domain_id, role) VALUES (?, ?, ?)',
  );
  const insertTree = db.prepare(
    'INSERT OR IGNORE INTO skill_tree(id, domain_id, name, description, version) VALUES (?, ?, ?, ?, ?)',
  );
  const insertNode = db.prepare(
    `INSERT OR IGNORE INTO skill_node(id, tree_id, title, description, tier, kind, unit, target, xp_reward, evidence, unlock_rule, pos_x, pos_y, tags)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertEdge = db.prepare(
    'INSERT OR IGNORE INTO skill_edge(from_node, to_node, kind) VALUES (?, ?, ?)',
  );
  const insertQuest = db.prepare(
    `INSERT OR IGNORE INTO quest_template(id, domain_id, node_id, title, detail, scope, time_cost, xp_base, difficulty, min_level, cooldown_days, requires, weight, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  db.exec('BEGIN');
  try {
    for (const attribute of ATTRIBUTES) {
      insertAttribute.run(attribute.id, attribute.name, attribute.description);
    }
    for (const domain of DOMAINS) {
      insertDomain.run(
        domain.id,
        domain.name,
        domain.kind,
        domain.ioRole,
        domain.xpWeight,
        domain.dailyCapMin,
        domain.status,
        domain.priority,
        domain.color,
        domain.sortOrder,
      );
    }
    for (const weight of DOMAIN_ATTRIBUTES) {
      insertWeight.run(weight.domainId, weight.attributeId, weight.weight);
    }

    insertSeason.run(
      CURRENT_SEASON.id,
      CURRENT_SEASON.name,
      CURRENT_SEASON.theme,
      CURRENT_SEASON.startsOn,
      CURRENT_SEASON.endsOn,
      CURRENT_SEASON.status,
    );
    for (const domainId of CURRENT_SEASON.focusDomains) {
      insertFocus.run(CURRENT_SEASON.id, domainId, 'focus');
    }

    insertTree.run(
      COMBAT_TREE.id,
      COMBAT_TREE.domainId,
      COMBAT_TREE.name,
      COMBAT_TREE.description,
      COMBAT_TREE.version,
    );
    for (const node of COMBAT_NODES) {
      insertNode.run(
        node.id,
        node.treeId,
        node.title,
        node.description ?? null,
        node.tier,
        node.kind,
        node.unit,
        node.target,
        node.xpReward,
        node.evidence,
        node.unlockRule ? JSON.stringify(node.unlockRule) : null,
        node.posX,
        node.posY,
        node.tags ? JSON.stringify(node.tags) : null,
      );
    }
    for (const edge of COMBAT_EDGES) {
      insertEdge.run(edge.fromNode, edge.toNode, edge.kind);
    }

    for (const quest of QUEST_TEMPLATES) {
      insertQuest.run(
        quest.id,
        quest.domainId,
        quest.nodeId ?? null,
        quest.title,
        quest.detail ?? null,
        quest.scope,
        quest.timeCost,
        quest.xpBase,
        quest.difficulty,
        quest.minLevel,
        quest.cooldownDays,
        quest.requires ? JSON.stringify(quest.requires) : null,
        quest.weight,
        quest.active ? 1 : 0,
      );
    }

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createSeededDatabase(path = ':memory:'): DatabaseSync {
  const db = openDatabase(path);
  applySchema(db);
  seedReferenceData(db);
  return db;
}
