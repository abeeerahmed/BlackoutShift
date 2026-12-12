// Pure post-run debrief reward juice & Lobby belt loadout summary builders.
// Decoupled from DOM so tally math, level-up talent checks, and loadout chips are 100% unit-testable.

import { GADGET_ART_MAP } from './armoryIcons.js';
import { OPERATOR_TALENT_TREES } from './progressionSystems.js';
import {
  CONSUMABLE_DEFS,
  SUIT_DEFS,
  getBeltCapacity,
  getBeltUsed,
  getOperatorLevelInfo,
} from './upgrades.js';

const OPERATOR_FREE_ITEM = {
  scavenger: 'flare',
  engineer: 'sensor',
  hazmat: 'cell',
  ghost: 'smoke',
  specops: 'emp',
};

const SHORT_GADGET_LABELS = {
  flare: 'FLARE',
  emp: 'EMP',
  cell: 'CELL',
  adrenaline: 'ADREN',
  sensor: 'RADAR',
  smoke: 'SMOKE',
};

/**
 * Smooth ease-out cubic integer tally interpolator for post-shift reward counters.
 */
export function computeCountUpValue(target, progress01) {
  const goal = Math.max(0, Math.round(Number(target) || 0));
  const t = Math.max(0, Math.min(1, Number(progress01) || 0));
  if (t <= 0) return 0;
  if (t >= 1) return goal;
  const eased = 1 - Math.pow(1 - t, 3);
  return Math.round(goal * eased);
}

/**
 * Builds structured post-extraction debrief data (stars, animated reward tiles,
 * level-up stamp, and itemized bonus chips) from lastReport + save.
 */
export function buildExtractionDebriefModel(lastReport, save) {
  const rep = lastReport || {};
  const sv = save || {};
  const suitKey = rep.suitKey || sv.equippedSuit || 'scavenger';
  const opDef = SUIT_DEFS.find((s) => s.id === suitKey) || SUIT_DEFS[0];
  const lvInfo = getOperatorLevelInfo(sv.operatorXp?.[suitKey] || 0);
  const newLevel = Math.max(1, Number(rep.newLevel) || lvInfo.level);
  const oldLevel = Math.max(1, Number(rep.oldLevel) || newLevel);
  const leveledUp = Boolean(rep.leveledUp || newLevel > oldLevel);

  const tree = OPERATOR_TALENT_TREES[suitKey] || [];
  const picks = sv.operatorTalents?.[suitKey] || {};
  const talentReady = tree.some(
    (row) => newLevel >= row.reqLevel && !picks[String(row.tier)]
  );

  const cash = Math.max(0, Math.round(Number(rep.cash) || 0));
  const scrap = Math.max(0, Math.round(Number(rep.scrapEarned) || 0));
  const cores = Math.max(0, Math.round(Number(rep.coresEarned) || 0));
  const xpGain = Math.max(0, Math.round(Number(rep.xpGain) || 0));
  const stars = Math.max(0, Math.min(3, Math.round(Number(rep.earnedStars) || 0)));

  const metrics = [
    { key: 'cash', label: 'CREDITS', target: cash, prefix: '+$', suffix: '', accent: 'credit' },
  ];
  if (scrap > 0) {
    metrics.push({ key: 'scrap', label: 'SCRAP', target: scrap, prefix: '+', suffix: '⚙', accent: 'scrap' });
  }
  if (cores > 0) {
    metrics.push({ key: 'cores', label: 'CORES', target: cores, prefix: '+', suffix: '◆', accent: 'core' });
  }
  if (xpGain > 0) {
    metrics.push({ key: 'xp', label: `${opDef.codename} XP`, target: xpGain, prefix: '+', suffix: '', accent: 'xp' });
  }

  const bonusTags = [];
  if (rep.firstClearCoreAwarded) bonusTags.push('1ST-CLEAR CORE');
  if (rep.surplusBonus > 0) {
    const label = (rep.overQuotaTier || 0) >= 2 && rep.overQuotaLabel ? rep.overQuotaLabel : 'SURPLUS';
    bonusTags.push(`${label} +$${rep.surplusBonus}`);
  }
  if (rep.contractBonus > 0) bonusTags.push(`${rep.contractName || 'CONTRACT'} +$${rep.contractBonus}`);
  if (rep.wagerBonusCash > 0) bonusTags.push(`WAGER WON +$${rep.wagerBonusCash}`);
  else if (rep.wagerResult?.active && !rep.wagerResult?.won) bonusTags.push('WAGER FORFEITED');
  if (rep.streakBonus > 0) bonusTags.push(`STREAK +$${rep.streakBonus}`);
  if (rep.objectiveBonus > 0) bonusTags.push(`OBJECTIVE +$${rep.objectiveBonus}`);
  if (rep.rareBonus > 0) bonusTags.push(`ANOMALY +$${rep.rareBonus}`);
  if (rep.bossBounty > 0) bonusTags.push(`WARDEN +$${rep.bossBounty}`);
  if ((rep.threatTier || 1) > 1) bonusTags.push(`THREAT T${rep.threatTier}`);
  if ((rep.deepFloorsCleared || 1) > 1) bonusTags.push(`${rep.deepFloorsCleared}-FLOOR CHAIN`);
  if (rep.farmingPenaltyApplied) bonusTags.push('0.65× LOW-FLOOR');

  return {
    isTutorial: rep.sector === 0,
    stars,
    leveledUp,
    oldLevel,
    newLevel,
    operatorCodename: opDef.codename,
    suitKey,
    talentReady,
    metrics,
    bonusTags,
  };
}

/**
 * Computes the compact pre-run kit strip shown on the Lobby Active Operator card,
 * merging packed belt gadgets with the active operator's free shift bonus item.
 */
export function buildLobbyLoadoutSummary(save) {
  const sv = save || {};
  const inv = sv.inventory || {};
  const suitId = sv.equippedSuit || 'scavenger';
  const freeItemId = OPERATOR_FREE_ITEM[suitId] || null;
  const beltCap = getBeltCapacity(sv);
  const beltUsed = getBeltUsed(sv);

  const items = [];
  for (const def of CONSUMABLE_DEFS) {
    const packed = Math.max(0, Math.round(Number(inv[def.id]) || 0));
    const freeQty = def.id === freeItemId ? 1 : 0;
    const total = packed + freeQty;
    if (total <= 0) continue;
    items.push({
      id: def.id,
      label: SHORT_GADGET_LABELS[def.id] || def.name.toUpperCase(),
      packedQty: packed,
      freeQty,
      totalQty: total,
      hasFreeBonus: freeQty > 0,
      art: GADGET_ART_MAP[def.id] || '',
    });
  }

  return {
    items,
    beltUsed,
    beltCap,
    emptySlots: Math.max(0, beltCap - beltUsed),
    suitId,
  };
}
