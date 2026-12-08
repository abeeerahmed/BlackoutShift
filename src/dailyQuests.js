// Rotating Daily Quest Engine for BLACKOUT SHIFT.
// Pure deterministic date-seeded quest rotation, rerolling, progress tracking,
// reward claiming, and UTC reset countdown formatting.

import { createRng, getDailyDateKey } from './rng.js';

export const DAILY_SWEEP_BONUS = {
  id: 'daily_sweep_bonus',
  name: 'DAILY SWEEP BONUS',
  desc: 'Complete all 3 rotating daily quests before UTC reset.',
  reward: 180,
  coreReward: 1,
};

export const DAILY_QUEST_POOL = [
  // STANDARD TIER (approachable 1-shift challenges)
  {
    id: 'q_salvage_sweep',
    tier: 'standard',
    metric: 'loot',
    name: 'Salvage Sweep',
    goal: 6,
    reward: 105,
    coreReward: 0,
    desc: 'Collect 6 salvage items across shifts.',
  },
  {
    id: 'q_credit_haul',
    tier: 'standard',
    metric: 'bagValue',
    name: 'Quota Crusher',
    goal: 320,
    reward: 120,
    coreReward: 0,
    desc: 'Extract $320 total salvage value.',
  },
  {
    id: 'q_battery_hunter',
    tier: 'standard',
    metric: 'batteries',
    name: 'Power Scavenger',
    goal: 3,
    reward: 95,
    coreReward: 0,
    desc: 'Pick up 3 spare flashlight batteries in sectors.',
  },
  {
    id: 'q_decoy_artist',
    tier: 'standard',
    metric: 'decoysThrown',
    name: 'Sound Diverter',
    goal: 4,
    reward: 100,
    coreReward: 0,
    desc: 'Throw 4 decoy bolts to mislead threats.',
  },
  {
    id: 'q_sonar_scout',
    tier: 'standard',
    metric: 'sonarUses',
    name: 'Sonar Recon',
    goal: 4,
    reward: 95,
    coreReward: 0,
    desc: 'Trigger 4 sonar scans during shifts.',
  },

  // TACTICAL TIER (active skill & field interaction challenges)
  {
    id: 'q_field_tech',
    tier: 'tactical',
    metric: 'tech',
    name: 'Field Technician',
    goal: 2,
    reward: 145,
    coreReward: 0,
    desc: 'Hack 2 CCTV terminals or disarm 2 shock traps.',
  },
  {
    id: 'q_close_calls',
    tier: 'tactical',
    metric: 'closeCalls',
    name: 'Nerves of Steel',
    goal: 3,
    reward: 160,
    coreReward: 0,
    desc: 'Escape 3 close-call monster chases.',
  },
  {
    id: 'q_rare_hunter',
    tier: 'tactical',
    metric: 'rareLoot',
    name: 'High-Value Recovery',
    goal: 2,
    reward: 170,
    coreReward: 0,
    desc: 'Collect 2 Rare, Epic, or Legendary salvage pieces.',
  },
  {
    id: 'q_vault_raider',
    tier: 'tactical',
    metric: 'vaults',
    name: 'Vault Cracker',
    goal: 1,
    reward: 165,
    coreReward: 0,
    desc: 'Unlock a locked Vault via Keycard or Breaker.',
  },
  {
    id: 'q_locker_ghost',
    tier: 'tactical',
    metric: 'lockerHides',
    name: 'Shadow Hide',
    goal: 3,
    reward: 140,
    coreReward: 0,
    desc: 'Hide inside lockers 3 times during shifts.',
  },

  // ELITE TIER (high-payout mastery & extraction challenges)
  {
    id: 'q_safe_return',
    tier: 'elite',
    metric: 'extracts',
    name: 'Double Extraction',
    goal: 2,
    reward: 210,
    coreReward: 1,
    desc: 'Complete 2 full extraction shifts.',
  },
  {
    id: 'q_ghost_run',
    tier: 'elite',
    metric: 'ghostExtracts',
    name: 'Ghost Protocol',
    goal: 1,
    reward: 245,
    coreReward: 1,
    desc: 'Extract a sector with 0 Stalker chases.',
  },
  {
    id: 'q_flawless_rig',
    tier: 'elite',
    metric: 'flawlessExtracts',
    name: 'Untouched Rig',
    goal: 1,
    reward: 230,
    coreReward: 1,
    desc: 'Extract without taking rig shield damage.',
  },
  {
    id: 'q_over_quota',
    tier: 'elite',
    metric: 'overQuotaExtracts',
    name: 'Surplus Specialist',
    goal: 1,
    reward: 240,
    coreReward: 1,
    desc: 'Extract with at least $100 over sector quota.',
  },
  {
    id: 'q_daily_contract',
    tier: 'elite',
    metric: 'dailyExtracts',
    name: 'Daily Shift Clear',
    goal: 1,
    reward: 260,
    coreReward: 1,
    desc: 'Extract today’s seeded Daily Shift contract.',
  },
];

export const QUEST_BY_ID = Object.fromEntries(DAILY_QUEST_POOL.map((q) => [q.id, q]));
export const VALID_DAILY_QUEST_IDS = DAILY_QUEST_POOL.map((q) => q.id);

const TIERS = ['standard', 'tactical', 'elite'];
const POOL_BY_TIER = {
  standard: DAILY_QUEST_POOL.filter((q) => q.tier === 'standard'),
  tactical: DAILY_QUEST_POOL.filter((q) => q.tier === 'tactical'),
  elite: DAILY_QUEST_POOL.filter((q) => q.tier === 'elite'),
};

function isValidDateKey(val) {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function getPreviousDateKey(dateKey) {
  if (!isValidDateKey(dateKey)) return '';
  const ts = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts - 86400000).toISOString().slice(0, 10);
}

function pickTierQuest(tier, rng, excludeId = null) {
  const list = POOL_BY_TIER[tier] || [];
  if (list.length === 0) return null;
  const filtered = excludeId && list.length > 1 ? list.filter((q) => q.id !== excludeId) : list;
  const idx = Math.floor(rng() * filtered.length);
  return filtered[Math.max(0, Math.min(filtered.length - 1, idx))];
}

function pickRawLineup(dateKey) {
  const rng = createRng(`BLACKOUT-QUESTS-V2-${dateKey}`);
  return TIERS.map((tier) => pickTierQuest(tier, rng)).filter(Boolean);
}

/**
 * Deterministically selects 3 daily quests (1 standard, 1 tactical, 1 elite)
 * for the given YYYY-MM-DD UTC date key while avoiding repeating yesterday's quests.
 */
export function getDailyQuestLineup(dateKey = getDailyDateKey()) {
  const safeKey = isValidDateKey(dateKey) ? dateKey : getDailyDateKey();
  const prevKey = getPreviousDateKey(safeKey);
  const prevIds = prevKey ? new Set(pickRawLineup(prevKey).map((q) => q.id)) : new Set();
  const rng = createRng(`BLACKOUT-QUESTS-V2-${safeKey}`);
  return TIERS.map((tier) => {
    const exclude = POOL_BY_TIER[tier].find((q) => prevIds.has(q.id))?.id || null;
    return pickTierQuest(tier, rng, exclude);
  }).filter(Boolean);
}

export function createDailyMissionState(dateKey = getDailyDateKey()) {
  const safeKey = isValidDateKey(dateKey) ? dateKey : getDailyDateKey();
  const lineup = getDailyQuestLineup(safeKey);
  const progress = {};
  for (const q of lineup) progress[q.id] = 0;
  return {
    dateKey: safeKey,
    questIds: lineup.map((q) => q.id),
    progress,
    claimed: {},
    rerollsLeft: 1,
    bonusClaimed: false,
  };
}

export function syncDailyMissionState(existing, dateKey = getDailyDateKey()) {
  const safeKey = isValidDateKey(dateKey) ? dateKey : getDailyDateKey();
  if (!existing || typeof existing !== 'object' || existing.dateKey !== safeKey) {
    return createDailyMissionState(safeKey);
  }

  const defaultLineup = getDailyQuestLineup(safeKey).map((q) => q.id);
  const rawIds = Array.isArray(existing.questIds)
    ? existing.questIds.filter((id) => Boolean(QUEST_BY_ID[id]))
    : [];
  const uniqueIds = [...new Set(rawIds)];
  const questIds = uniqueIds.length === 3 ? uniqueIds : defaultLineup;

  const progress = {};
  const claimed = {};
  for (const id of questIds) {
    const rawProg = Number(existing.progress?.[id]);
    progress[id] = Number.isFinite(rawProg) && rawProg > 0 ? Math.min(999999, Math.floor(rawProg)) : 0;
    if (existing.claimed?.[id]) claimed[id] = true;
  }

  const rawRerolls = Number(existing.rerollsLeft);
  const rerollsLeft = Number.isFinite(rawRerolls) ? Math.max(0, Math.min(3, Math.floor(rawRerolls))) : 1;

  return {
    dateKey: safeKey,
    questIds,
    progress,
    claimed,
    rerollsLeft,
    bonusClaimed: Boolean(existing.bonusClaimed),
  };
}

export function getActiveDailyQuests(missions) {
  const synced = syncDailyMissionState(missions, missions?.dateKey || getDailyDateKey());
  return synced.questIds.map((id) => QUEST_BY_ID[id]).filter(Boolean);
}

export function applyQuestDelta(missions, delta = {}, dateKey = getDailyDateKey()) {
  const next = syncDailyMissionState(missions, dateKey);
  const newlyCompleted = [];
  for (const id of next.questIds) {
    const q = QUEST_BY_ID[id];
    if (!q) continue;
    const inc = Number(delta[q.metric]);
    if (!Number.isFinite(inc) || inc <= 0) continue;
    const prev = next.progress[id] || 0;
    const updated = Math.min(q.goal, prev + Math.floor(inc));
    next.progress[id] = updated;
    if (prev < q.goal && updated >= q.goal) {
      newlyCompleted.push(q);
    }
  }
  return { missions: next, newlyCompleted };
}

export function claimDailyQuest(missions, questId, dateKey = getDailyDateKey()) {
  const next = syncDailyMissionState(missions, dateKey);
  const quest = QUEST_BY_ID[questId];
  if (!quest || !next.questIds.includes(questId)) {
    return { ok: false, reason: 'invalid', missions: next, reward: 0, coreReward: 0 };
  }
  if (next.claimed[questId]) {
    return { ok: false, reason: 'already_claimed', missions: next, reward: 0, coreReward: 0 };
  }
  const prog = next.progress[questId] || 0;
  if (prog < quest.goal) {
    return { ok: false, reason: 'incomplete', missions: next, reward: 0, coreReward: 0 };
  }
  next.claimed[questId] = true;
  return {
    ok: true,
    missions: next,
    quest,
    reward: quest.reward,
    coreReward: quest.coreReward || 0,
  };
}

export function isDailySweepReady(missions) {
  if (!missions || missions.bonusClaimed) return false;
  const active = getActiveDailyQuests(missions);
  if (active.length < 3) return false;
  return active.every((q) => (missions.progress?.[q.id] || 0) >= q.goal);
}

export function claimDailySweepBonus(missions, dateKey = getDailyDateKey()) {
  const next = syncDailyMissionState(missions, dateKey);
  if (next.bonusClaimed) {
    return { ok: false, reason: 'already_claimed', missions: next, reward: 0, coreReward: 0 };
  }
  if (!isDailySweepReady(next)) {
    return { ok: false, reason: 'incomplete', missions: next, reward: 0, coreReward: 0 };
  }
  next.bonusClaimed = true;
  return {
    ok: true,
    missions: next,
    reward: DAILY_SWEEP_BONUS.reward,
    coreReward: DAILY_SWEEP_BONUS.coreReward,
  };
}

export function rerollDailyQuest(missions, slotIndex, dateKey = getDailyDateKey(), rng = null) {
  const next = syncDailyMissionState(missions, dateKey);
  if (next.rerollsLeft <= 0) {
    return { ok: false, reason: 'no_rerolls', missions: next };
  }
  const idx = Math.floor(Number(slotIndex));
  if (!Number.isInteger(idx) || idx < 0 || idx >= next.questIds.length) {
    return { ok: false, reason: 'invalid_slot', missions: next };
  }
  const currentId = next.questIds[idx];
  const currentQuest = QUEST_BY_ID[currentId];
  if (!currentQuest) return { ok: false, reason: 'invalid_quest', missions: next };
  if (next.claimed[currentId]) {
    return { ok: false, reason: 'already_claimed', missions: next };
  }
  const taken = new Set(next.questIds);
  const candidates = (POOL_BY_TIER[currentQuest.tier] || []).filter((q) => !taken.has(q.id));
  if (candidates.length === 0) {
    return { ok: false, reason: 'no_candidates', missions: next };
  }
  const rand = rng || createRng(`REROLL-${next.dateKey}-${currentId}-${next.rerollsLeft}`);
  const picked = candidates[Math.floor(rand() * candidates.length) % candidates.length];

  next.questIds[idx] = picked.id;
  delete next.progress[currentId];
  delete next.claimed[currentId];
  next.progress[picked.id] = 0;
  next.rerollsLeft -= 1;

  return { ok: true, missions: next, replaced: currentQuest, quest: picked };
}

export function getClaimableDailyCount(missions, dateKey = getDailyDateKey()) {
  const synced = syncDailyMissionState(missions, dateKey);
  let count = 0;
  for (const id of synced.questIds) {
    const q = QUEST_BY_ID[id];
    if (!q) continue;
    if ((synced.progress[id] || 0) >= q.goal && !synced.claimed[id]) {
      count += 1;
    }
  }
  if (isDailySweepReady(synced)) {
    count += 1;
  }
  return count;
}

export function formatTimeUntilNextUtcDay(now = new Date()) {
  const ms = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(ms)) return '24h 00m 00s';
  const cur = new Date(ms);
  const nextUtcMidnight = Date.UTC(
    cur.getUTCFullYear(),
    cur.getUTCMonth(),
    cur.getUTCDate() + 1,
    0,
    0,
    0
  );
  const remSec = Math.max(0, Math.floor((nextUtcMidnight - ms) / 1000));
  const hrs = String(Math.floor(remSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((remSec % 3600) / 60)).padStart(2, '0');
  const secs = String(remSec % 60).padStart(2, '0');
  return `${hrs}h ${mins}m ${secs}s`;
}
