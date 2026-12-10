// Deterministic UTC Weekly Operations & Multi-Stage Career Mastery Contracts.
// Zero DOM dependencies — 100% offline & unit-testable.

import { createRng } from './rng.js';

export const WEEKLY_OPS_COUNT = 3;
export const WEEKLY_SWEEP_BONUS = {
  cash: 550,
  scrap: 45,
  cores: 3,
};

export function getIsoWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatTimeUntilNextUtcWeek(now = new Date()) {
  const d = new Date(now.getTime());
  const dayNum = d.getUTCDay() || 7; // Mon=1..Sun=7
  const daysUntilMon = 8 - dayNum;
  const nextMon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysUntilMon, 0, 0, 0, 0);
  const diffMs = Math.max(0, nextMon - d.getTime());
  const totalHrs = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHrs / 24);
  const hrs = totalHrs % 24;
  if (days > 0) return `${days}d ${hrs}h`;
  const mins = Math.floor((diffMs % 3600000) / 60000);
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export const WEEKLY_OPS_POOL = [
  {
    id: 'wk_extracts',
    metric: 'extract',
    target: 5,
    rewardCash: 320,
    rewardScrap: 25,
    rewardCores: 1,
    title: 'SHIFT ENDURANCE',
    desc: 'Complete 5 live sector extractions this week.',
  },
  {
    id: 'wk_deep_chain',
    metric: 'deep_chain',
    target: 2,
    rewardCash: 420,
    rewardScrap: 32,
    rewardCores: 2,
    title: 'DEEP DIVER',
    desc: 'Chain 2+ consecutive floors inside Deep Shifts.',
  },
  {
    id: 'wk_ghost',
    metric: 'ghost_extract',
    target: 2,
    rewardCash: 360,
    rewardScrap: 28,
    rewardCores: 1,
    title: 'SILENT SYNDICATE',
    desc: 'Extract twice with 0 Stalker chases.',
  },
  {
    id: 'wk_traps',
    metric: 'disarm',
    target: 8,
    rewardCash: 280,
    rewardScrap: 35,
    rewardCores: 1,
    title: 'ORDNANCE CLEARANCE',
    desc: 'Disarm 8 corridor Shock Traps across shifts.',
  },
  {
    id: 'wk_objectives',
    metric: 'objective',
    target: 4,
    rewardCash: 380,
    rewardScrap: 30,
    rewardCores: 2,
    title: 'BLACKBOX CONTRACTOR',
    desc: 'Complete 4 Facility Objectives and extract.',
  },
  {
    id: 'wk_directives',
    metric: 'directive_extract',
    target: 2,
    rewardCash: 450,
    rewardScrap: 36,
    rewardCores: 2,
    title: 'HAZARD CLEARANCE',
    desc: 'Extract 2 shifts with at least 1 Hazard Directive active.',
  },
  {
    id: 'wk_vaults',
    metric: 'vault',
    target: 3,
    rewardCash: 340,
    rewardScrap: 26,
    rewardCores: 1,
    title: 'VAULT SYNDICATE',
    desc: 'Crack 3 locked Vault doors across shifts.',
  },
  {
    id: 'wk_haul',
    metric: 'cash_hauled',
    target: 2400,
    rewardCash: 400,
    rewardScrap: 30,
    rewardCores: 2,
    title: 'HEAVY CARGO QUOTA',
    desc: 'Extract $2,400 cumulative bag salvage this week.',
  },
];

export const WEEKLY_OP_BY_ID = Object.fromEntries(WEEKLY_OPS_POOL.map((q) => [q.id, q]));

export function pickWeeklyOpIds(weekKey = getIsoWeekKey()) {
  const rng = createRng(`BLACKOUT-WEEKLY-V1-${weekKey}`);
  const pool = WEEKLY_OPS_POOL.slice();
  const picked = [];
  while (picked.length < WEEKLY_OPS_COUNT && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0].id);
  }
  return picked;
}

export function createWeeklyOpsState(weekKey = getIsoWeekKey()) {
  const ids = pickWeeklyOpIds(weekKey);
  const progress = {};
  const claimed = {};
  for (const id of ids) {
    progress[id] = 0;
    claimed[id] = false;
  }
  return {
    weekKey,
    opIds: ids,
    progress,
    claimed,
    sweepClaimed: false,
  };
}

export function syncWeeklyOpsState(raw, weekKey = getIsoWeekKey()) {
  const safeKey = typeof weekKey === 'string' && /^\d{4}-W\d{2}$/.test(weekKey) ? weekKey : getIsoWeekKey();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.weekKey !== safeKey) {
    return createWeeklyOpsState(safeKey);
  }
  const canonicalIds = pickWeeklyOpIds(safeKey);
  const opIds =
    Array.isArray(raw.opIds) &&
    raw.opIds.length === WEEKLY_OPS_COUNT &&
    raw.opIds.every((id) => Boolean(WEEKLY_OP_BY_ID[id]))
      ? raw.opIds.slice()
      : canonicalIds;
  const progress = {};
  const claimed = {};
  for (const id of opIds) {
    const def = WEEKLY_OP_BY_ID[id];
    const p = Math.floor(Number(raw.progress?.[id]) || 0);
    progress[id] = Math.max(0, Math.min(def.target, p));
    claimed[id] = Boolean(raw.claimed?.[id]);
  }
  return {
    weekKey: safeKey,
    opIds,
    progress,
    claimed,
    sweepClaimed: Boolean(raw.sweepClaimed),
  };
}

export function recordWeeklyOpsProgress(weeklyOps, metric, amount = 1) {
  if (!weeklyOps || !Array.isArray(weeklyOps.opIds) || amount <= 0) return [];
  const newlyCompleted = [];
  for (const id of weeklyOps.opIds) {
    const def = WEEKLY_OP_BY_ID[id];
    if (!def || def.metric !== metric) continue;
    const prev = weeklyOps.progress[id] || 0;
    if (prev >= def.target) continue;
    const next = Math.min(def.target, prev + amount);
    weeklyOps.progress[id] = next;
    if (next >= def.target && !weeklyOps.claimed[id]) {
      newlyCompleted.push(def);
    }
  }
  return newlyCompleted;
}

export function tryClaimWeeklyOp(save, opId) {
  if (!save?.weeklyOps) return { ok: false, reason: 'invalid' };
  const def = WEEKLY_OP_BY_ID[opId];
  if (!def || !save.weeklyOps.opIds.includes(opId)) return { ok: false, reason: 'invalid' };
  if (save.weeklyOps.claimed[opId]) return { ok: false, reason: 'already_claimed' };
  if ((save.weeklyOps.progress[opId] || 0) < def.target) return { ok: false, reason: 'incomplete' };
  save.weeklyOps.claimed[opId] = true;
  save.bankedCash = (save.bankedCash || 0) + def.rewardCash;
  save.salvageScrap = (save.salvageScrap || 0) + def.rewardScrap;
  save.relicCores = (save.relicCores || 0) + def.rewardCores;
  return {
    ok: true,
    def,
    rewardCash: def.rewardCash,
    rewardScrap: def.rewardScrap,
    rewardCores: def.rewardCores,
  };
}

export function canClaimWeeklySweep(weeklyOps) {
  if (!weeklyOps || weeklyOps.sweepClaimed || !Array.isArray(weeklyOps.opIds)) return false;
  return weeklyOps.opIds.every((id) => Boolean(weeklyOps.claimed?.[id]));
}

export function tryClaimWeeklySweep(save) {
  if (!save?.weeklyOps) return { ok: false, reason: 'invalid' };
  if (save.weeklyOps.sweepClaimed) return { ok: false, reason: 'already_claimed' };
  if (!canClaimWeeklySweep(save.weeklyOps)) return { ok: false, reason: 'incomplete' };
  save.weeklyOps.sweepClaimed = true;
  save.bankedCash = (save.bankedCash || 0) + WEEKLY_SWEEP_BONUS.cash;
  save.salvageScrap = (save.salvageScrap || 0) + WEEKLY_SWEEP_BONUS.scrap;
  save.relicCores = (save.relicCores || 0) + WEEKLY_SWEEP_BONUS.cores;
  return { ok: true, ...WEEKLY_SWEEP_BONUS };
}

/**
 * Multi-Stage Mastery Contracts (5 career tracks x 4 stages I -> IV)
 * Provide weeks of long-term milestones + small permanent account bonuses at Stage IV.
 */
export const MASTERY_CONTRACT_DEFS = [
  {
    id: 'mastery_ghost',
    name: 'PHANTOM DOCTRINE',
    metric: 'ghost_extracts',
    desc: 'Complete 0-chase Ghost extractions.',
    capstoneDesc: 'Stage IV Passive: -5% global footstep noise on all operators.',
    stages: [
      { stage: 1, label: 'I', target: 2, cash: 220, scrap: 18, cores: 1 },
      { stage: 2, label: 'II', target: 6, cash: 480, scrap: 36, cores: 2 },
      { stage: 3, label: 'III', target: 14, cash: 950, scrap: 70, cores: 4 },
      { stage: 4, label: 'IV', target: 28, cash: 1800, scrap: 120, cores: 7 },
    ],
  },
  {
    id: 'mastery_deep',
    name: 'ABYSSAL DIVER',
    metric: 'deep_floors',
    desc: 'Extract chained floors inside multi-floor Deep Shifts.',
    capstoneDesc: 'Stage IV Passive: +8% Credits on all Deep Shift extractions.',
    stages: [
      { stage: 1, label: 'I', target: 2, cash: 260, scrap: 20, cores: 1 },
      { stage: 2, label: 'II', target: 8, cash: 560, scrap: 45, cores: 2 },
      { stage: 3, label: 'III', target: 18, cash: 1100, scrap: 85, cores: 5 },
      { stage: 4, label: 'IV', target: 35, cash: 2100, scrap: 140, cores: 8 },
    ],
  },
  {
    id: 'mastery_threat',
    name: 'THREAT BREAKER',
    metric: 'high_threat_extracts',
    desc: 'Extract shifts on Threat Tier II+ or with active Hazard Directives.',
    capstoneDesc: 'Stage IV Passive: +10% Salvage Scrap across all shifts.',
    stages: [
      { stage: 1, label: 'I', target: 2, cash: 300, scrap: 24, cores: 1 },
      { stage: 2, label: 'II', target: 7, cash: 640, scrap: 52, cores: 3 },
      { stage: 3, label: 'III', target: 16, cash: 1250, scrap: 95, cores: 5 },
      { stage: 4, label: 'IV', target: 32, cash: 2400, scrap: 160, cores: 9 },
    ],
  },
  {
    id: 'mastery_engineer',
    name: 'FIELD SABOTEUR',
    metric: 'tech_actions',
    desc: 'Disarm Shock Traps, hack CCTV terminals, and breach secret walls.',
    capstoneDesc: 'Stage IV Passive: +12% faster channeling (hacks, disarms, vaults).',
    stages: [
      { stage: 1, label: 'I', target: 8, cash: 200, scrap: 22, cores: 1 },
      { stage: 2, label: 'II', target: 24, cash: 440, scrap: 48, cores: 2 },
      { stage: 3, label: 'III', target: 55, cash: 900, scrap: 90, cores: 4 },
      { stage: 4, label: 'IV', target: 110, cash: 1700, scrap: 150, cores: 6 },
    ],
  },
  {
    id: 'mastery_apex',
    name: 'APEX SURVIVOR',
    metric: 'apex_feats',
    desc: 'Survive Boss sectors, Rare Variants, or 200% Apex Hauls.',
    capstoneDesc: 'Stage IV Passive: +10 max Stamina on all operators.',
    stages: [
      { stage: 1, label: 'I', target: 2, cash: 280, scrap: 22, cores: 1 },
      { stage: 2, label: 'II', target: 7, cash: 620, scrap: 50, cores: 3 },
      { stage: 3, label: 'III', target: 16, cash: 1200, scrap: 92, cores: 5 },
      { stage: 4, label: 'IV', target: 30, cash: 2300, scrap: 155, cores: 8 },
    ],
  },
];

export const MASTERY_BY_ID = Object.fromEntries(MASTERY_CONTRACT_DEFS.map((m) => [m.id, m]));

export function createMasteryState() {
  const progress = {};
  const claimedStage = {};
  for (const def of MASTERY_CONTRACT_DEFS) {
    progress[def.id] = 0;
    claimedStage[def.id] = 0;
  }
  return { progress, claimedStage };
}

export function sanitizeMasteryState(raw, legacyStats = null) {
  const state = createMasteryState();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const def of MASTERY_CONTRACT_DEFS) {
      const p = Math.floor(Number(raw.progress?.[def.id]) || 0);
      const c = Math.floor(Number(raw.claimedStage?.[def.id]) || 0);
      state.progress[def.id] = Math.max(0, Math.min(999999, p));
      state.claimedStage[def.id] = Math.max(0, Math.min(def.stages.length, c));
    }
  } else if (legacyStats && typeof legacyStats === 'object') {
    // Seed Field Saboteur gently from existing player career stats on migration
    const tech =
      (Number(legacyStats.trapsDisarmed) || 0) +
      (Number(legacyStats.terminalsHacked) || 0) +
      (Number(legacyStats.secretsFound) || 0);
    state.progress.mastery_engineer = Math.max(0, Math.floor(tech));
  }
  return state;
}

export function recordMasteryProgress(masteryState, metric, amount = 1) {
  if (!masteryState?.progress || amount <= 0) return [];
  const ready = [];
  for (const def of MASTERY_CONTRACT_DEFS) {
    if (def.metric !== metric) continue;
    const prev = masteryState.progress[def.id] || 0;
    const next = prev + amount;
    masteryState.progress[def.id] = next;
    const claimed = masteryState.claimedStage?.[def.id] || 0;
    const nextStage = def.stages[claimed];
    if (nextStage && prev < nextStage.target && next >= nextStage.target) {
      ready.push({ def, stage: nextStage });
    }
  }
  return ready;
}

export function getNextClaimableMasteryStage(masteryState, contractId) {
  const def = MASTERY_BY_ID[contractId];
  if (!def || !masteryState) return null;
  const claimed = masteryState.claimedStage?.[contractId] || 0;
  if (claimed >= def.stages.length) return null;
  const stageDef = def.stages[claimed];
  const progress = masteryState.progress?.[contractId] || 0;
  return {
    def,
    stageDef,
    progress,
    claimable: progress >= stageDef.target,
    completedAll: false,
  };
}

export function tryClaimMasteryStage(save, contractId) {
  if (!save?.masteryContracts) return { ok: false, reason: 'invalid' };
  const info = getNextClaimableMasteryStage(save.masteryContracts, contractId);
  if (!info) return { ok: false, reason: 'completed' };
  if (!info.claimable) return { ok: false, reason: 'incomplete' };
  save.masteryContracts.claimedStage[contractId] = info.stageDef.stage;
  save.bankedCash = (save.bankedCash || 0) + info.stageDef.cash;
  save.salvageScrap = (save.salvageScrap || 0) + info.stageDef.scrap;
  save.relicCores = (save.relicCores || 0) + info.stageDef.cores;
  return {
    ok: true,
    def: info.def,
    stageDef: info.stageDef,
    rewardCash: info.stageDef.cash,
    rewardScrap: info.stageDef.scrap,
    rewardCores: info.stageDef.cores,
  };
}

export function getMasteryPassiveBonuses(masteryState) {
  const cs = masteryState?.claimedStage || {};
  return {
    noiseScaleMult: (cs.mastery_ghost || 0) >= 4 ? 0.95 : 1.0,
    deepShiftCashBonus: (cs.mastery_deep || 0) >= 4 ? 0.08 : 0,
    scrapGainMult: (cs.mastery_threat || 0) >= 4 ? 1.1 : 1.0,
    channelSpeedMultAdd: (cs.mastery_engineer || 0) >= 4 ? 0.12 : 0,
    maxStaminaBonus: (cs.mastery_apex || 0) >= 4 ? 10 : 0,
  };
}

export function countClaimableWeeklyAndMastery(save) {
  let count = 0;
  const wk = save?.weeklyOps;
  if (wk && Array.isArray(wk.opIds)) {
    for (const id of wk.opIds) {
      const def = WEEKLY_OP_BY_ID[id];
      if (def && !wk.claimed?.[id] && (wk.progress?.[id] || 0) >= def.target) count += 1;
    }
    if (canClaimWeeklySweep(wk)) count += 1;
  }
  const mc = save?.masteryContracts;
  if (mc) {
    for (const def of MASTERY_CONTRACT_DEFS) {
      const info = getNextClaimableMasteryStage(mc, def.id);
      if (info?.claimable) count += 1;
    }
  }
  return count;
}
