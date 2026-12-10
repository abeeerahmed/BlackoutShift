// Pure deterministic Rotating Black Market & High-Stakes Bounty Contract engine.
// Refreshes each shift (or via paid Broker Reroll), offering:
// 1. Discounted Contraband Gear (25%-35% off, 1x stock)
// 2. Rig Loadout Insurance (protects Tactical Belt gear upon KIA)
// 3. High-Stakes Bounty Contract (upfront $ buy-in -> 2.5x-3x payout + 1 Core on extract, forfeit on fail/KIA)

import { createRng, getDailyDateKey } from './rng.js';

export const INSURANCE_COST = 120;
export const MARKET_REROLL_COST = 90;

export const HIGH_STAKES_CONTRACTS = [
  {
    id: 'bounty_ghost',
    name: 'SILENT EXTRACTION WAGER',
    buyIn: 140,
    payoutCash: 390,
    payoutCores: 1,
    metric: 'ghost',
    shortRule: '0 Stalker chases',
    desc: 'Extract without triggering a single Stalker chase to win $390 + 1◆ Core. Buy-in lost on failure or KIA.',
  },
  {
    id: 'bounty_overquota',
    name: 'GREED PROTOCOL WAGER',
    buyIn: 160,
    payoutCash: 450,
    payoutCores: 1,
    metric: 'overquota',
    shortRule: 'Reach 150% Quota',
    desc: 'Extract with at least 150% of Sector Quota (Over-Quota Tier 1) to win $450 + 1◆ Core.',
  },
  {
    id: 'bounty_untouched',
    name: 'FLAWLESS RIG WAGER',
    buyIn: 150,
    payoutCash: 420,
    payoutCores: 1,
    metric: 'flawless',
    shortRule: 'No Rig Shield damage',
    desc: 'Extract with full Rig Shield integrity to win $420 + 1◆ Core. Any hit forfeits the wager.',
  },
  {
    id: 'bounty_vault',
    name: 'VAULT BREACHER WAGER',
    buyIn: 180,
    payoutCash: 510,
    payoutCores: 1,
    metric: 'vault',
    shortRule: 'Crack a Locked Vault',
    desc: 'Unlock a locked Vault door and extract alive to win $510 + 1◆ Core.',
  },
  {
    id: 'bounty_objective',
    name: 'BLACKBOX OPS WAGER',
    buyIn: 170,
    payoutCash: 480,
    payoutCores: 1,
    metric: 'objective',
    shortRule: 'Complete Sector Objective',
    desc: 'Finish the Floor Facility Objective and extract alive to win $480 + 1◆ Core.',
  },
];

export const CONTRACT_BY_ID = Object.fromEntries(
  HIGH_STAKES_CONTRACTS.map((c) => [c.id, c])
);

const CONTRABAND_POOL = [
  { id: 'emp', name: 'Smuggled EMP Charge', baseCost: 150, discountPct: 30, desc: 'Black-market military EMP capacitor at 30% off standard Armory pricing.' },
  { id: 'flare', name: 'Surplus Flare Stick', baseCost: 95, discountPct: 32, desc: 'Diverted corridor flare stick at 32% off Armory list price.' },
  { id: 'smoke', name: 'Ghost Smoke Canister', baseCost: 110, discountPct: 30, desc: 'Unmarked optical-smoke canister at 30% off Armory pricing.' },
  { id: 'adrenaline', name: 'Combat Adrenaline Vial', baseCost: 115, discountPct: 28, desc: 'High-grade stamina injector at 28% off standard price.' },
  { id: 'sensor', name: 'Salvaged Motion Sensor', baseCost: 100, discountPct: 30, desc: 'Refurbished corridor radar beacon at 30% off Armory price.' },
  { id: 'cell', name: 'High-Yield Spare Cell', baseCost: 80, discountPct: 30, desc: 'Overcharged flashlight battery cell at 30% off Armory price.' },
];

export function createBlackMarketState(rotation = 0, dateKey = getDailyDateKey()) {
  const safeRot = Math.max(0, Math.floor(Number(rotation) || 0));
  const safeDate =
    typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? dateKey
      : getDailyDateKey();
  const rng = createRng(`BLACKOUT-MARKET-V1-${safeDate}-${safeRot}`);
  const gearPick = CONTRABAND_POOL[Math.floor(rng() * CONTRABAND_POOL.length) % CONTRABAND_POOL.length];
  const contractPick =
    HIGH_STAKES_CONTRACTS[Math.floor(rng() * HIGH_STAKES_CONTRACTS.length) % HIGH_STAKES_CONTRACTS.length];

  return {
    dateKey: safeDate,
    rotation: safeRot,
    gearId: gearPick.id,
    gearSold: false,
    contractId: contractPick.id,
    rerolled: false,
  };
}

export function sanitizeBlackMarketState(raw, dateKey = getDailyDateKey()) {
  const safeDate =
    typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? dateKey
      : getDailyDateKey();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.dateKey !== safeDate) {
    return createBlackMarketState(0, safeDate);
  }
  const rotation = Math.max(0, Math.min(999999, Math.floor(Number(raw.rotation) || 0)));
  const validGear = CONTRABAND_POOL.some((g) => g.id === raw.gearId) ? raw.gearId : CONTRABAND_POOL[0].id;
  const validContract = CONTRACT_BY_ID[raw.contractId] ? raw.contractId : HIGH_STAKES_CONTRACTS[0].id;
  return {
    dateKey: safeDate,
    rotation,
    gearId: validGear,
    gearSold: Boolean(raw.gearSold),
    contractId: validContract,
    rerolled: Boolean(raw.rerolled),
  };
}

export function getBlackMarketOffers(marketState) {
  const safe = sanitizeBlackMarketState(marketState, marketState?.dateKey);
  const gearSpec = CONTRABAND_POOL.find((g) => g.id === safe.gearId) || CONTRABAND_POOL[0];
  const discountedPrice = Math.max(35, Math.round(gearSpec.baseCost * (1 - gearSpec.discountPct / 100)));
  const contractSpec = CONTRACT_BY_ID[safe.contractId] || HIGH_STAKES_CONTRACTS[0];
  return {
    rotation: safe.rotation,
    rerolled: safe.rerolled,
    rerollCost: MARKET_REROLL_COST,
    contraband: {
      itemId: gearSpec.id,
      name: gearSpec.name,
      originalCost: gearSpec.baseCost,
      cost: discountedPrice,
      discountPct: gearSpec.discountPct,
      desc: gearSpec.desc,
      sold: safe.gearSold,
    },
    insurance: {
      id: 'rig_insurance',
      name: 'Rig Loadout Insurance',
      cost: INSURANCE_COST,
      desc: 'Covers your entire Tactical Belt on KIA. Drone recovers all unused gadgets if you fall.',
    },
    bountyContract: { ...contractSpec },
  };
}

export function evaluateHighStakesContract(contractId, runOutcome = {}) {
  const contract = CONTRACT_BY_ID[contractId];
  if (!contract) {
    return { active: false, won: false, cashWon: 0, coresWon: 0, contract: null };
  }
  if (!runOutcome.extracted) {
    return { active: true, won: false, cashWon: 0, coresWon: 0, contract };
  }
  let won = false;
  if (contract.metric === 'ghost') {
    won = (runOutcome.stalkerAlerts || 0) === 0;
  } else if (contract.metric === 'overquota') {
    won = (runOutcome.overQuotaTier || 0) >= 2;
  } else if (contract.metric === 'flawless') {
    won = (runOutcome.hp ?? 0) >= (runOutcome.maxHp ?? 2);
  } else if (contract.metric === 'vault') {
    won = Boolean(runOutcome.usedVault);
  } else if (contract.metric === 'objective') {
    won = Boolean(runOutcome.objectiveCompleted);
  }
  return {
    active: true,
    won,
    cashWon: won ? contract.payoutCash : 0,
    coresWon: won ? contract.payoutCores : 0,
    contract,
  };
}
