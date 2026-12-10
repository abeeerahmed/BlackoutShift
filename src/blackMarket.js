// Pure deterministic Rotating Black Market & High-Stakes Bounty Contract engine.
// Refreshes each shift (or via escalating paid Broker Reroll: $45 -> $90 -> $150), offering:
// 1. Discounted Contraband Gear (28%-32% off, delivers to Safe Room Stash)
// 2. Scrap Catalyst Surplus (convert excess Credits into Salvage Scrap ⚙)
// 3. High-Stakes Bounty Wager (upfront $ buy-in -> ~2.7x $ payout + 12⚙, plus +1◆ on S03+ / Threat II+)
// Plus proportional Rig Loadout Insurance (30% of Active Tactical Belt retail value, min $40).

import { createRng, getDailyDateKey } from './rng.js';

export const INSURANCE_RATE = 0.3;
export const INSURANCE_MIN_COST = 40;
export const INSURANCE_COST = 120; // Legacy fallback alias; prefer computeRigInsuranceCost()
export const MARKET_REROLL_COSTS = [45, 90, 150];
export const MARKET_REROLL_COST = MARKET_REROLL_COSTS[0];
export const MAX_MARKET_REROLLS = MARKET_REROLL_COSTS.length;

export const HIGH_STAKES_CONTRACTS = [
  {
    id: 'bounty_ghost',
    name: 'SILENT EXTRACTION WAGER',
    buyIn: 140,
    payoutCash: 390,
    payoutScrap: 12,
    payoutCores: 1,
    metric: 'ghost',
    shortRule: '0 Stalker chases',
    desc: 'Extract with 0 Stalker chases to win $390 + 12⚙ (+1◆ on S03+ / Threat II+). Buy-in lost on fail or KIA.',
  },
  {
    id: 'bounty_overquota',
    name: 'GREED PROTOCOL WAGER',
    buyIn: 160,
    payoutCash: 450,
    payoutScrap: 14,
    payoutCores: 1,
    metric: 'overquota',
    shortRule: 'Reach 150% Quota',
    desc: 'Extract with 150%+ Sector Quota to win $450 + 14⚙ (+1◆ on S03+ / Threat II+).',
  },
  {
    id: 'bounty_untouched',
    name: 'FLAWLESS RIG WAGER',
    buyIn: 150,
    payoutCash: 420,
    payoutScrap: 12,
    payoutCores: 1,
    metric: 'flawless',
    shortRule: 'No Rig Shield damage',
    desc: 'Extract with full Rig Shield integrity to win $420 + 12⚙ (+1◆ on S03+ / Threat II+).',
  },
  {
    id: 'bounty_vault',
    name: 'VAULT BREACHER WAGER',
    buyIn: 180,
    payoutCash: 510,
    payoutScrap: 16,
    payoutCores: 1,
    metric: 'vault',
    shortRule: 'Crack a Locked Vault',
    desc: 'Unlock a locked Vault door and extract alive to win $510 + 16⚙ (+1◆ on S03+ / Threat II+).',
  },
  {
    id: 'bounty_objective',
    name: 'BLACKBOX OPS WAGER',
    buyIn: 170,
    payoutCash: 480,
    payoutScrap: 15,
    payoutCores: 1,
    metric: 'objective',
    shortRule: 'Complete Sector Objective',
    desc: 'Finish the Floor Facility Objective and extract alive to win $480 + 15⚙ (+1◆ on S03+ / Threat II+).',
  },
];

export const CONTRACT_BY_ID = Object.fromEntries(
  HIGH_STAKES_CONTRACTS.map((c) => [c.id, c])
);

const CONTRABAND_POOL = [
  { id: 'emp', name: 'Smuggled EMP Charge', baseCost: 150, discountPct: 30, desc: 'Black-market military EMP capacitor at 30% off Armory price. Delivered to Stash.' },
  { id: 'flare', name: 'Surplus Flare Stick', baseCost: 95, discountPct: 32, desc: 'Diverted corridor flare stick at 32% off Armory list price. Delivered to Stash.' },
  { id: 'smoke', name: 'Ghost Smoke Canister', baseCost: 110, discountPct: 30, desc: 'Unmarked optical-smoke canister at 30% off Armory price. Delivered to Stash.' },
  { id: 'adrenaline', name: 'Combat Adrenaline Vial', baseCost: 115, discountPct: 28, desc: 'High-grade stamina injector at 28% off standard price. Delivered to Stash.' },
  { id: 'sensor', name: 'Salvaged Motion Sensor', baseCost: 100, discountPct: 30, desc: 'Refurbished corridor radar beacon at 30% off Armory price. Delivered to Stash.' },
  { id: 'cell', name: 'High-Yield Spare Cell', baseCost: 80, discountPct: 30, desc: 'Overcharged flashlight battery cell at 30% off Armory price. Delivered to Stash.' },
];

const SCRAP_DEAL_POOL = [
  {
    id: 'scrap_servo',
    name: 'Dismantled Servo Cache',
    scrapQty: 18,
    cost: 190,
    desc: 'Bulk-stripped door actuators & relay coils. Converts surplus Credits into +18⚙ Scrap.',
  },
  {
    id: 'scrap_alloy',
    name: 'Salvage Alloy Crate',
    scrapQty: 28,
    cost: 285,
    desc: 'Reinforced bulkhead plating & micro-capacitors for Mk.II blueprints (+28⚙ Scrap).',
  },
  {
    id: 'scrap_capacitor',
    name: 'Military Capacitor Lot',
    scrapQty: 42,
    cost: 410,
    desc: 'High-yield Site-09 electronics salvage for Tier 3-5 rigs & Relic attunement (+42⚙ Scrap).',
  },
];

export function getNextRerollCost(rerollCount = 0) {
  const idx = Math.max(0, Math.floor(Number(rerollCount) || 0));
  if (idx >= MARKET_REROLL_COSTS.length) return null;
  return MARKET_REROLL_COSTS[idx];
}

export function computeRigInsuranceCost(beltInventory = {}, unitPriceFn = null) {
  const defaultCosts = {
    flare: 95,
    emp: 150,
    cell: 80,
    adrenaline: 115,
    sensor: 100,
    smoke: 110,
  };
  let retailTotal = 0;
  let itemCount = 0;
  for (const [id, rawQty] of Object.entries(beltInventory || {})) {
    const qty = Math.max(0, Math.floor(Number(rawQty) || 0));
    if (qty <= 0) continue;
    const unit = typeof unitPriceFn === 'function' ? unitPriceFn(id) : defaultCosts[id] || 0;
    retailTotal += unit * qty;
    itemCount += qty;
  }
  if (itemCount <= 0 || retailTotal <= 0) {
    return { cost: 0, retailValue: 0, itemCount: 0 };
  }
  return {
    cost: Math.max(INSURANCE_MIN_COST, Math.round(retailTotal * INSURANCE_RATE)),
    retailValue: retailTotal,
    itemCount,
  };
}

export function createBlackMarketState(rotation = 0, dateKey = getDailyDateKey()) {
  const safeRot = Math.max(0, Math.floor(Number(rotation) || 0));
  const safeDate =
    typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ? dateKey
      : getDailyDateKey();
  const rng = createRng(`BLACKOUT-MARKET-V2-${safeDate}-${safeRot}`);
  const gearPick = CONTRABAND_POOL[Math.floor(rng() * CONTRABAND_POOL.length) % CONTRABAND_POOL.length];
  const scrapPick = SCRAP_DEAL_POOL[Math.floor(rng() * SCRAP_DEAL_POOL.length) % SCRAP_DEAL_POOL.length];
  const contractPick =
    HIGH_STAKES_CONTRACTS[Math.floor(rng() * HIGH_STAKES_CONTRACTS.length) % HIGH_STAKES_CONTRACTS.length];

  return {
    dateKey: safeDate,
    rotation: safeRot,
    gearId: gearPick.id,
    gearSold: false,
    scrapDealId: scrapPick.id,
    scrapSold: false,
    contractId: contractPick.id,
    rerollCount: 0,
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
  const validScrap = SCRAP_DEAL_POOL.some((s) => s.id === raw.scrapDealId)
    ? raw.scrapDealId
    : SCRAP_DEAL_POOL[rotation % SCRAP_DEAL_POOL.length].id;
  const validContract = CONTRACT_BY_ID[raw.contractId] ? raw.contractId : HIGH_STAKES_CONTRACTS[0].id;
  const rerollCount =
    raw.rerollCount !== undefined
      ? Math.max(0, Math.min(MAX_MARKET_REROLLS, Math.floor(Number(raw.rerollCount) || 0)))
      : raw.rerolled
        ? 1
        : 0;
  return {
    dateKey: safeDate,
    rotation,
    gearId: validGear,
    gearSold: Boolean(raw.gearSold),
    scrapDealId: validScrap,
    scrapSold: Boolean(raw.scrapSold),
    contractId: validContract,
    rerollCount,
    rerolled: rerollCount >= MAX_MARKET_REROLLS,
  };
}

export function getBlackMarketOffers(marketState, beltInventory = null, unitPriceFn = null) {
  const safe = sanitizeBlackMarketState(marketState, marketState?.dateKey);
  const gearSpec = CONTRABAND_POOL.find((g) => g.id === safe.gearId) || CONTRABAND_POOL[0];
  const baseUnit = typeof unitPriceFn === 'function' ? unitPriceFn(gearSpec.id) : gearSpec.baseCost;
  const discountedPrice = Math.max(35, Math.round(baseUnit * (1 - gearSpec.discountPct / 100)));
  const scrapSpec = SCRAP_DEAL_POOL.find((s) => s.id === safe.scrapDealId) || SCRAP_DEAL_POOL[0];
  const contractSpec = CONTRACT_BY_ID[safe.contractId] || HIGH_STAKES_CONTRACTS[0];
  const insQuote = beltInventory
    ? computeRigInsuranceCost(beltInventory, unitPriceFn)
    : { cost: INSURANCE_COST, retailValue: 0, itemCount: 0 };
  const nextRerollCost = getNextRerollCost(safe.rerollCount);

  return {
    rotation: safe.rotation,
    rerollCount: safe.rerollCount,
    maxRerolls: MAX_MARKET_REROLLS,
    rerolled: nextRerollCost === null,
    rerollCost: nextRerollCost,
    contraband: {
      itemId: gearSpec.id,
      name: gearSpec.name,
      originalCost: baseUnit,
      cost: discountedPrice,
      discountPct: gearSpec.discountPct,
      desc: gearSpec.desc,
      sold: safe.gearSold,
    },
    scrapDeal: {
      id: scrapSpec.id,
      name: scrapSpec.name,
      scrapQty: scrapSpec.scrapQty,
      cost: scrapSpec.cost,
      desc: scrapSpec.desc,
      sold: safe.scrapSold,
    },
    insurance: {
      id: 'rig_insurance',
      name: 'Rig Loadout Insurance',
      cost: insQuote.cost,
      retailValue: insQuote.retailValue,
      itemCount: insQuote.itemCount,
      ratePct: Math.round(INSURANCE_RATE * 100),
      desc:
        insQuote.itemCount > 0
          ? `Covers ${insQuote.itemCount} packed Belt gadget(s) ($${insQuote.retailValue} value) at 30% premium.`
          : 'Pack gadgets onto your Active Tactical Belt to enable 30% Rig Loadout Insurance.',
    },
    bountyContract: { ...contractSpec },
  };
}

export function evaluateHighStakesContract(contractId, runOutcome = {}) {
  const contract = CONTRACT_BY_ID[contractId];
  if (!contract) {
    return { active: false, won: false, cashWon: 0, scrapWon: 0, coresWon: 0, contract: null };
  }
  if (!runOutcome.extracted) {
    return { active: true, won: false, cashWon: 0, scrapWon: 0, coresWon: 0, contract };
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
  const sector = Math.max(0, Math.floor(Number(runOutcome.sector) || 0));
  const threatTier = Math.max(1, Math.floor(Number(runOutcome.threatTier) || 1));
  // Strict anti-cheese Core gate: Bounty Wagers only pay Relic Cores on Sector 03+ or Threat Tier II+!
  const coreEligible = sector >= 3 || threatTier >= 2;
  return {
    active: true,
    won,
    cashWon: won ? contract.payoutCash : 0,
    scrapWon: won ? contract.payoutScrap || 12 : 0,
    coresWon: won && coreEligible ? contract.payoutCores : 0,
    coreGated: won && !coreEligible,
    contract,
  };
}
