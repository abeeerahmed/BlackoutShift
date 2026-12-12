// Pure tactical polish data & calculators for Operators, Talent Paths,
// Distinct Sector Banners, Live Payout Multipliers, Pinned HUD Quests,
// and Final-Countdown Extraction Tension FX.

import { getActiveDailyQuests } from './dailyQuests.js';

export const OPERATOR_PORTRAIT_MAP = {
  scavenger: './assets/portrait_scavenger.png',
  medic: './assets/portrait_medic.png',
  engineer: './assets/portrait_engineer.png',
  hazmat: './assets/portrait_hazmat.png',
  ghost: './assets/portrait_ghost.png',
  specops: './assets/portrait_specops.png',
};

export function getOperatorPortraitUrl(opId) {
  return OPERATOR_PORTRAIT_MAP[opId] || OPERATOR_PORTRAIT_MAP.scavenger;
}

export const OPERATOR_TALENT_PATHS = {
  scavenger: { top: 'HEAVY HAULER PATH', bottom: 'FLARE RUNNER PATH' },
  medic: { top: 'COMBAT TRIAGE PATH', bottom: 'AEGIS PLATE PATH' },
  engineer: { top: 'TRAP SAPPER PATH', bottom: 'SIGNAL OVERCLOCK PATH' },
  hazmat: { top: 'THERMAL OPTICS PATH', bottom: 'CONTAINMENT SHIELD PATH' },
  ghost: { top: 'ZERO-SOUND PATH', bottom: 'SHADOW BREACH PATH' },
  specops: { top: 'ASSAULT BREACH PATH', bottom: 'WARDEN HUNTER PATH' },
};

export function getOperatorTalentPaths(opId) {
  return OPERATOR_TALENT_PATHS[opId] || OPERATOR_TALENT_PATHS.scavenger;
}

export const SECTOR_BANNER_MAP = {
  1: './assets/bg_bunker.webp',
  2: './assets/bg_saferoom_vault.jpg',
  3: './assets/bg_hospital.webp',
  4: './assets/bg_subway.webp',
  5: './assets/bg_sector_shaft.jpg',
  6: './assets/bg_reactor.webp',
};

export function getSectorBannerUrl(sector, biome = 'bunker') {
  const num = Number(sector) || 1;
  if (SECTOR_BANNER_MAP[num]) return SECTOR_BANNER_MAP[num];
  return `./assets/bg_${biome || 'bunker'}.webp`;
}

/**
 * Computes combined live Risk/Reward payout multiplier for Sector Deployment header.
 */
export function computeDeploymentPayoutSummary(tierDef, directiveMods) {
  const t = tierDef || { tier: 1, cashMult: 1, scrapMult: 1, coreBonus: 0 };
  const d = directiveMods || { count: 0, cashMult: 1, scrapMult: 1, bonusCores: 0 };
  const cashMult = Math.max(1, Number(t.cashMult || 1) * Number(d.cashMult || 1));
  const scrapMult = Math.max(1, Number(t.scrapMult || 1) * Number(d.scrapMult || 1));
  const bonusCores = Math.max(0, Math.floor(Number(t.coreBonus || 0) + Number(d.bonusCores || 0)));
  const directiveCount = Math.max(0, Math.floor(Number(d.count || 0)));
  const tier = Math.max(1, Math.floor(Number(t.tier || 1)));

  let riskLevel = 'STANDARD';
  if (tier >= 4 || directiveCount >= 3 || cashMult >= 2.1) {
    riskLevel = 'EXTREME';
  } else if (tier >= 3 || directiveCount >= 2 || cashMult >= 1.55) {
    riskLevel = 'HIGH RISK';
  } else if (tier >= 2 || directiveCount >= 1 || cashMult > 1.01) {
    riskLevel = 'ELEVATED';
  }

  return {
    cashMult,
    scrapMult,
    bonusCores,
    directiveCount,
    tier,
    riskLevel,
    label: `${cashMult.toFixed(2)}×$ · ${scrapMult.toFixed(2)}×⚙${bonusCores > 0 ? ` · +${bonusCores}◆` : ''}`,
  };
}

/**
 * Resolves the currently pinned Daily Quest for the live in-game HUD tracker.
 * Returns null if nothing is pinned or if the pinned quest is no longer active.
 */
export function resolvePinnedMissionHud(save) {
  const pinnedId = typeof save?.pinnedQuestId === 'string' ? save.pinnedQuestId.trim() : '';
  if (!pinnedId || !save?.missions) return null;
  const active = getActiveDailyQuests(save.missions);
  const quest = active.find((q) => q.id === pinnedId);
  if (!quest) return null;

  const progress = Math.min(quest.goal, Math.max(0, Number(save.missions.progress?.[quest.id]) || 0));
  const completed = progress >= quest.goal;
  const claimed = Boolean(save.missions.claimed?.[quest.id]);
  const pct = Math.max(0, Math.min(100, Math.round((progress / Math.max(1, quest.goal)) * 100)));
  const unitPrefix = quest.metric === 'bagValue' ? '$' : '';
  const statusText = claimed
    ? 'CLAIMED'
    : completed
      ? 'READY TO CLAIM'
      : `${unitPrefix}${progress}/${unitPrefix}${quest.goal}`;

  return {
    id: quest.id,
    tier: quest.tier,
    name: quest.name,
    desc: quest.desc,
    progress,
    target: quest.goal,
    pct,
    completed,
    claimed,
    unitPrefix,
    statusText,
    rewardLabel: quest.coreReward > 0 ? `+$${quest.reward} & +${quest.coreReward}◆` : `+$${quest.reward}`,
  };
}

/**
 * Computes final-10-second crimson emergency pulse and subtle radio-static flicker
 * while the Extraction Lift is inbound.
 */
export function computeExtractionTensionFx(extraction, timeSec = 0, reducedMotion = false) {
  if (!extraction || !extraction.active) {
    return { active: false, finalTenSec: false, urgency01: 0, edgeAlpha: 0, scanlineAlpha: 0 };
  }
  const rem = Math.max(0, Number(extraction.timer) || 0);
  if (rem > 10) {
    return { active: true, finalTenSec: false, urgency01: 0, edgeAlpha: 0, scanlineAlpha: 0 };
  }
  const urgency01 = Math.max(0, Math.min(1, (10 - rem) / 10));
  const freq = 5.5 + urgency01 * 9.5;
  const wave = reducedMotion ? 0.65 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(timeSec * freq));
  const edgeAlpha = Number(((0.08 + urgency01 * 0.24) * wave).toFixed(3));
  const scanlineAlpha = reducedMotion
    ? 0
    : Number((urgency01 * 0.065 * (0.5 + 0.5 * Math.sin(timeSec * 31.7))).toFixed(3));
  return {
    active: true,
    finalTenSec: true,
    urgency01,
    edgeAlpha,
    scanlineAlpha,
  };
}
