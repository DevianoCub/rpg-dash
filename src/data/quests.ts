import type { QuestScope, QuestTemplate } from '../core/types.ts';

interface QuestInput {
  id: string;
  domain: string;
  title: string;
  time: number;
  xp: number;
  scope?: QuestScope;
  detail?: string;
  difficulty?: 1 | 2 | 3;
  node?: string;
  cooldown?: number;
  weight?: number;
}

const DEFAULT_COOLDOWN: Record<QuestScope, number> = {
  daily: 2,
  weekly: 7,
  monthly: 30,
  season: 90,
};

function quest(input: QuestInput): QuestTemplate {
  const scope = input.scope ?? 'daily';
  return {
    id: input.id,
    domainId: input.domain,
    nodeId: input.node,
    title: input.title,
    detail: input.detail,
    scope,
    timeCost: input.time,
    xpBase: input.xp,
    difficulty: input.difficulty ?? 1,
    minLevel: 1,
    cooldownDays: input.cooldown ?? DEFAULT_COOLDOWN[scope],
    weight: input.weight ?? 1,
    active: true,
  };
}

/**
 * Quest pool. Titles are concrete on purpose: "30 min of guard passing" beats
 * "train", because a quest you cannot verify is a quest you will fudge.
 */
export const QUEST_TEMPLATES: QuestTemplate[] = [
  // ── MMA: daily ─────────────────────────────────────────────────
  quest({ id: 'mma.shadowbox_15', domain: 'mma', title: 'Shadowbox 15 min', time: 15, xp: 25, node: 'combat.base.stance' }),
  quest({ id: 'mma.heavy_bag_5x3', domain: 'mma', title: 'Heavy bag: 5 × 3 min rounds', time: 20, xp: 40, difficulty: 2, node: 'combat.striking.jab' }),
  quest({ id: 'mma.footwork_ladder', domain: 'mma', title: 'Footwork ladder 10 min', time: 10, xp: 20, node: 'combat.base.footwork' }),
  quest({ id: 'mma.clinch_entries', domain: 'mma', title: 'Clinch entries drill 10 min', time: 10, xp: 25, node: 'combat.clinch.collar_tie' }),
  quest({ id: 'mma.kick_checks', domain: 'mma', title: '50 kick checks on the bag', time: 10, xp: 20, node: 'combat.kicking.check' }),
  quest({ id: 'mma.technique_review', domain: 'mma', title: 'Study one technique video (10 min)', time: 10, xp: 15, detail: 'Watch, then shadow the movement.' }),
  quest({ id: 'mma.mobility_15', domain: 'mma', title: 'Mobility & recovery 15 min', time: 15, xp: 15, detail: 'Hips, shoulders, neck. Log it as recovery intensity.' }),

  // ── Cyber: daily ───────────────────────────────────────────────
  quest({ id: 'cyber.portswigger_30', domain: 'cyber', title: 'PortSwigger lab 30 min', time: 30, xp: 45, difficulty: 2, node: 'cyber.base.http' }),
  quest({ id: 'cyber.pwn_college_30', domain: 'cyber', title: 'pwn.college 30 min', time: 30, xp: 45, difficulty: 2, node: 'cyber.base.linux_shell' }),
  quest({ id: 'cyber.htb_recon_45', domain: 'cyber', title: 'HTB box: recon 45 min', time: 45, xp: 60, difficulty: 2, node: 'cyber.web.recon' }),
  quest({ id: 'cyber.writeup_summary', domain: 'cyber', title: 'Read a writeup and summarize it', time: 20, xp: 30, node: 'cyber.base.notes' }),
  quest({ id: 'cyber.burp_practice', domain: 'cyber', title: 'Burp practice 20 min', time: 20, xp: 30, node: 'cyber.base.burp' }),
  quest({ id: 'cyber.notes_review', domain: 'cyber', title: 'Review and clean up your notes (15 min)', time: 15, xp: 20, node: 'cyber.base.notes' }),
  quest({ id: 'cyber.linux_cli_25', domain: 'cyber', title: 'Linux CLI practice 25 min', time: 25, xp: 30, node: 'cyber.base.linux_shell' }),
  quest({ id: 'cyber.recon_30', domain: 'cyber', title: 'Content discovery on a lab 30 min', time: 30, xp: 40, node: 'cyber.web.recon' }),
  quest({ id: 'cyber.lab_writeup', domain: 'cyber', title: 'Write up one lab finding', time: 20, xp: 30, node: 'cyber.methodology' }),

  // ── Programming: daily ─────────────────────────────────────────
  quest({ id: 'programming.commit', domain: 'programming', title: 'Ship one small commit', time: 20, xp: 25, node: 'programming.craft.small_commits' }),
  quest({ id: 'programming.refactor_30', domain: 'programming', title: 'Refactor for 30 min', time: 30, xp: 35, node: 'programming.craft.refactor' }),
  quest({ id: 'programming.tests_30', domain: 'programming', title: 'Write tests for 30 min', time: 30, xp: 35, node: 'programming.base.tests' }),
  quest({ id: 'programming.read_code_30', domain: 'programming', title: 'Read unfamiliar code for 30 min', time: 30, xp: 35, node: 'programming.base.read_code' }),
  quest({ id: 'programming.sql_30', domain: 'programming', title: 'Practice SQL for 30 min', time: 30, xp: 35, node: 'programming.craft.sql' }),

  // ── Reading: daily ─────────────────────────────────────────────
  quest({ id: 'reading.pages_20', domain: 'reading', title: 'Read 20 pages', time: 25, xp: 20, node: 'reading.base.daily_pages' }),
  quest({ id: 'reading.minutes_25', domain: 'reading', title: 'Read for 25 min', time: 25, xp: 20, node: 'reading.base.daily_pages' }),
  quest({ id: 'reading.takeaways', domain: 'reading', title: 'Write 3 takeaways from your reading', time: 10, xp: 15, node: 'reading.base.notes' }),
  quest({ id: 'reading.active_recall_15', domain: 'reading', title: 'Read, then recall without the book (15 min)', time: 15, xp: 20, node: 'reading.base.active_recall' }),
  quest({ id: 'reading.deep_read_45', domain: 'reading', title: 'Deep read for 45 min, no phone', time: 45, xp: 40, difficulty: 2, node: 'reading.craft.deep_read' }),
  quest({ id: 'reading.summary', domain: 'reading', title: 'Write a 200-word summary', time: 20, xp: 30, node: 'reading.craft.summary' }),

  // ── Philosophy: daily ──────────────────────────────────────────
  quest({ id: 'philosophy.journal_10', domain: 'philosophy', title: 'Journal for 10 min', time: 10, xp: 15 }),
  quest({ id: 'philosophy.primary_text', domain: 'philosophy', title: 'Read 10 pages of a primary text', time: 20, xp: 20 }),

  // ── Strength: daily ────────────────────────────────────────────
  quest({ id: 'strength.mobility_15', domain: 'strength', title: 'Mobility 15 min', time: 15, xp: 15 }),
  quest({ id: 'strength.push_pull', domain: 'strength', title: 'Push / pull session 30 min', time: 30, xp: 35, difficulty: 2 }),

  // ── Social: daily ──────────────────────────────────────────────
  quest({ id: 'social.reach_out', domain: 'social', title: 'Message someone you have not talked to in a while', time: 10, xp: 20 }),
  quest({ id: 'social.call_family', domain: 'social', title: 'Call family for 15 min', time: 15, xp: 25 }),

  // ── Weekly ─────────────────────────────────────────────────────
  quest({ id: 'mma.weekly_3_sessions', domain: 'mma', title: '3 MMA sessions this week', time: 180, xp: 150, scope: 'weekly', difficulty: 2 }),
  quest({ id: 'mma.weekly_sparring', domain: 'mma', title: '6 sparring rounds this week', time: 60, xp: 120, scope: 'weekly', difficulty: 2 }),
  quest({ id: 'cyber.weekly_topic', domain: 'cyber', title: 'Finish one PortSwigger topic', time: 180, xp: 200, scope: 'weekly', difficulty: 3 }),
  quest({ id: 'cyber.weekly_box', domain: 'cyber', title: 'Own one HTB easy box', time: 240, xp: 250, scope: 'weekly', difficulty: 3 }),
  quest({ id: 'programming.weekly_feature', domain: 'programming', title: 'Ship one feature', time: 240, xp: 200, scope: 'weekly', difficulty: 2 }),
  quest({ id: 'reading.weekly_chapters', domain: 'reading', title: 'Finish this week’s chapters', time: 150, xp: 100, scope: 'weekly', difficulty: 2 }),
  quest({ id: 'philosophy.weekly_reflection', domain: 'philosophy', title: 'Write a 500-word reflection', time: 45, xp: 120, scope: 'weekly', difficulty: 2 }),

  // ── Monthly bosses ─────────────────────────────────────────────
  quest({ id: 'mma.monthly_12', domain: 'mma', title: '12 MMA sessions this month', time: 720, xp: 600, scope: 'monthly', difficulty: 3 }),
  quest({ id: 'cyber.monthly_2topics', domain: 'cyber', title: '2 PortSwigger topics + 1 HTB box', time: 900, xp: 800, scope: 'monthly', difficulty: 3 }),
  quest({ id: 'reading.monthly_book', domain: 'reading', title: 'Finish one book', time: 600, xp: 500, scope: 'monthly', difficulty: 3 }),
  quest({ id: 'programming.monthly_milestone', domain: 'programming', title: 'Ship one project milestone', time: 600, xp: 600, scope: 'monthly', difficulty: 3 }),
];

export const QUEST_TEMPLATE_MAP: ReadonlyMap<string, QuestTemplate> = new Map(
  QUEST_TEMPLATES.map((template) => [template.id, template]),
);
