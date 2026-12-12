import {
  DAILY_QUEST_POOL,
  createDailyMissionState,
  syncDailyMissionState,
} from './dailyQuests.js';
import {
  CONTRACT_BY_ID,
  INSURANCE_COST,
  MARKET_REROLL_COST,
  MAX_MARKET_REROLLS,
  computeRigInsuranceCost,
  createBlackMarketState,
  evaluateHighStakesContract,
  getBlackMarketOffers,
  getNextRerollCost,
  sanitizeBlackMarketState,
} from './blackMarket.js';
import {
  DEFAULT_DISCOVERED_OBJECTS,
  deriveMigratedDiscoveredObjects,
} from './worldObjectsGuide.js';
import {
  DEFAULT_CUSTOMIZATION,
  sanitizeCustomization,
} from './customization.js';
import {
  VALID_DOCUMENT_IDS,
  VALID_RELIC_IDS,
  VALID_VARIANT_IDS,
} from './secretsEncounters.js';
import { normalizeTouchControlsPref } from './controlMode.js';
import {
  GADGET_BLUEPRINT_DEFS,
  OPERATOR_TALENT_TREES,
  RELIC_AUGMENT_DEFS,
  STASH_MAX_PER_ITEM,
  TALENT_RESPEC_SCRAP_COST,
  THREAT_TIER_DEFS,
  computeDirectiveModifiers,
  getDeepShiftBonusCores,
  getDeepShiftMultiplier,
  getEquippedRelicBonuses,
  getMaxEquippedRelics,
  getOperatorTalentBonuses,
  getThreatTierDef,
  sanitizeDirectives,
  sanitizeGadgetBlueprints,
  sanitizeOperatorTalents,
} from './progressionSystems.js';
import {
  createMasteryState,
  createWeeklyOpsState,
  getMasteryPassiveBonuses,
  sanitizeMasteryState,
  syncWeeklyOpsState,
} from './weeklyMastery.js';

const SAVE_KEY = 'blackout_shift_save_v2';
const LEGACY_SAVE_KEY = 'blackout_shift_save_v1';
const MIDRUN_KEY = 'blackout_shift_midrun_v1';

export { STASH_MAX_PER_ITEM, TALENT_RESPEC_SCRAP_COST };

export const BIOMES = {
  training: {
    id: 'training',
    name: 'TRAINING BAY',
    floorA: '#181f29',
    floorB: '#151b24',
    wallDark: '#0a0e14',
    wallTop: '#1f2937',
    accent: '#f59e0b',
    hazard: 'glass',
  },
  bunker: {
    id: 'bunker',
    name: 'INDUSTRIAL BUNKER',
    floorA: '#181f29',
    floorB: '#151b24',
    wallDark: '#0a0e14',
    wallTop: '#242b35',
    accent: '#f59e0b',
    hazard: 'glass',
  },
  hospital: {
    id: 'hospital',
    name: 'NIGHT HOSPITAL WARD',
    floorA: '#142127',
    floorB: '#101b20',
    wallDark: '#081014',
    wallTop: '#1d323b',
    accent: '#38bdf8',
    hazard: 'glass',
  },
  subway: {
    id: 'subway',
    name: 'FLOODED SUBWAY VAULT',
    floorA: '#161822',
    floorB: '#12141c',
    wallDark: '#07080d',
    wallTop: '#232436',
    accent: '#fb923c',
    hazard: 'water',
  },
  reactor: {
    id: 'reactor',
    name: 'DEEP BIO-REACTOR',
    floorA: '#101d19',
    floorB: '#0c1613',
    wallDark: '#060c0a',
    wallTop: '#183028',
    accent: '#34d399',
    hazard: 'electric',
  },
};

export function getBiomeForSector(sector) {
  if (sector <= 0) return BIOMES.training;
  if (sector <= 2) return BIOMES.bunker;
  if (sector === 3) return BIOMES.hospital;
  if (sector <= 5) return BIOMES.subway;
  return BIOMES.reactor;
}

export const BOSS_WARDEN_BOUNTY = 250;
export const BASE_BELT_CAPACITY = 3;

/**
 * 6 Permanent Rig Upgrades (5 Tiers each):
 * - Tier 1: Credits ($) only
 * - Tier 2: Credits ($) + Salvage Scrap (⚙)
 * - Tier 3: Credits ($) + Salvage Scrap (⚙) + Sector 02 Cleared
 * - Tier 4 (Masterwork): Credits ($) + Scrap (⚙) + Relic Cores (◆) + Sector 04 Cleared
 * - Tier 5 (Apex): Credits ($) + Scrap (⚙) + Relic Cores (◆) + Sector 06 Cleared + Threat Tier II
 */
export const UPGRADE_DEFS = [
  {
    id: 'lens',
    name: 'Tungsten Lens',
    maxLevel: 5,
    costs: [420, 920, 1850, 3100, 5200],
    scrapCosts: [0, 22, 50, 105, 185],
    coreCosts: [0, 0, 0, 4, 8],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: 'Wider, longer flashlight beam and slower battery drain.',
  },
  {
    id: 'boots',
    name: 'Muffled Soles',
    maxLevel: 5,
    costs: [380, 840, 1700, 2900, 4800],
    scrapCosts: [0, 20, 46, 95, 170],
    coreCosts: [0, 0, 0, 3, 7],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: 'Smaller noise ripples, faster crouch, and lower Sneak stamina drain.',
  },
  {
    id: 'exo',
    name: 'Rig Exoskeleton',
    maxLevel: 5,
    costs: [460, 980, 1960, 3300, 5500],
    scrapCosts: [0, 24, 54, 115, 195],
    coreCosts: [0, 0, 0, 4, 9],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: 'Reduces heavy-loot slowdown and boosts max stamina & recovery.',
  },
  {
    id: 'belt',
    name: 'Tactical Rig Belt',
    maxLevel: 5,
    costs: [360, 780, 1620, 2750, 4600],
    scrapCosts: [0, 18, 42, 88, 160],
    coreCosts: [0, 0, 0, 3, 7],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: '+1 Tactical Belt slot per level (3 → 8 total gadgets packed per shift).',
  },
  {
    id: 'decoys',
    name: 'Bolt Bandolier',
    maxLevel: 5,
    costs: [340, 760, 1550, 2600, 4400],
    scrapCosts: [0, 16, 40, 82, 150],
    coreCosts: [0, 0, 0, 3, 7],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: '+1 starting Decoy Bolt per level (base 2) to lure Stalkers.',
  },
  {
    id: 'sonar',
    name: 'Tactical Sonar',
    maxLevel: 5,
    costs: [480, 1020, 2050, 3400, 5700],
    scrapCosts: [0, 24, 56, 120, 200],
    coreCosts: [0, 0, 0, 4, 9],
    reqClearedSector: [0, 0, 2, 4, 6],
    reqThreatTier: [1, 1, 1, 1, 2],
    desc: 'Longer-range Sonar Ping and faster cooldown (24s → 9s).',
  },
];

export const CONSUMABLE_DEFS = [
  {
    id: 'flare',
    key: '1',
    name: 'Flare Stick',
    cost: 95,
    scrapValue: 8,
    maxCarry: 3,
    desc: 'Drops a glowing floor flare (18s) that lights rooms and freezes Husks.',
  },
  {
    id: 'emp',
    key: '2',
    name: 'EMP Charge',
    cost: 150,
    scrapValue: 12,
    maxCarry: 3,
    desc: 'Stuns all nearby monsters within 220px for 4.5 seconds.',
  },
  {
    id: 'cell',
    key: '3',
    name: 'Spare Cell',
    cost: 80,
    scrapValue: 6,
    maxCarry: 3,
    desc: 'Restores +65% flashlight battery instantly anytime.',
  },
  {
    id: 'adrenaline',
    key: '4',
    name: 'Adrenaline Shot',
    cost: 115,
    scrapValue: 9,
    maxCarry: 3,
    desc: 'Grants 6s infinite stamina (free Run & Sneak) and +25% speed.',
  },
  {
    id: 'sensor',
    key: '5',
    name: 'Motion Sensor',
    cost: 100,
    scrapValue: 8,
    maxCarry: 3,
    desc: 'Drops a corridor radar beacon that pings monsters entering 120px.',
  },
  {
    id: 'smoke',
    key: '6',
    name: 'Smoke Canister',
    cost: 110,
    scrapValue: 9,
    maxCarry: 3,
    desc: 'Deploys a 9s smoke screen that breaks Watcher sight & Husk aggro.',
  },
];

export const CONSUMABLE_BY_ID = Object.fromEntries(CONSUMABLE_DEFS.map((c) => [c.id, c]));

/**
 * Specialist Operators require Credits ($) + Salvage Scrap (⚙) + Relic Cores (◆) + Sector Clearance.
 */
export const SUIT_DEFS = [
  {
    id: 'scavenger',
    codename: 'VEX',
    gender: 'MALE',
    name: 'Standard Scavenger',
    role: 'BALANCED SURVIVOR',
    cost: 0,
    scrapCost: 0,
    coreCost: 0,
    reqClearedSector: 0,
    accent: '#f59e0b',
    stats: { speed: 3, stealth: 3, shield: 2, battery: 3 },
    perk: '-12% Heavy Slow + 1 Free Flare',
    desc: 'Default Male Operator. Balanced hauler rig: -12% heavy-loot slowdown and +1 free Flare Stick each run.',
  },
  {
    id: 'medic',
    codename: 'DR. KIRA',
    gender: 'FEMALE',
    name: 'Bio-Field Medic',
    role: 'ARMORED SURVIVOR',
    cost: 0,
    scrapCost: 0,
    coreCost: 0,
    reqClearedSector: 0,
    accent: '#ef4444',
    stats: { speed: 3, stealth: 3, shield: 5, battery: 3 },
    perk: 'RIG 3/3 Shield + Fast Stamina',
    desc: 'Default Female Operator. Trauma exo-armor survives TWO hits (RIG 3/3!) with faster stamina recovery.',
  },
  {
    id: 'engineer',
    codename: 'JAX',
    gender: 'MALE',
    name: 'Tech Sapper',
    role: 'HACKER & TRAPPER',
    cost: 1150,
    scrapCost: 30,
    coreCost: 4,
    reqClearedSector: 1,
    accent: '#fb923c',
    stats: { speed: 3, stealth: 3, shield: 3, battery: 4 },
    perk: '2x Fast Hack/Disarm (+$65) + Sensor',
    desc: '2x faster CCTV hacks, breakers & trap disarms (+$65 & extra Scrap), starts with +1 free Motion Sensor.',
  },
  {
    id: 'hazmat',
    codename: 'DR. SATO',
    gender: 'MALE',
    name: 'Hazmat Bio-Tech',
    role: 'REACTOR SPECIALIST',
    cost: 1950,
    scrapCost: 60,
    coreCost: 8,
    reqClearedSector: 2,
    accent: '#34d399',
    stats: { speed: 3, stealth: 3, shield: 3, battery: 5 },
    perk: 'Shock Immune + 25% Beam + Cell',
    desc: 'Insulated suit: immune to Bio-Reactor shock drain, +25% beam life & +1 free Spare Cell.',
  },
  {
    id: 'ghost',
    codename: 'NYX',
    gender: 'FEMALE',
    name: 'Phantom Recon',
    role: 'SHADOW STEALTH',
    cost: 3100,
    scrapCost: 105,
    coreCost: 14,
    reqClearedSector: 4,
    accent: '#38bdf8',
    stats: { speed: 4, stealth: 5, shield: 2, battery: 4 },
    perk: '-28% Noise • -30% Sneak Drain + Smoke',
    desc: 'Acoustic weave: -28% noise ripples, -30% Sneak stamina drain, +20% crouch speed & +1 free Smoke.',
  },
  {
    id: 'specops',
    codename: 'CMDR. KANE',
    gender: 'MALE',
    name: 'Apex Spec-Ops',
    role: 'ELITE EXTRACTOR',
    cost: 4800,
    scrapCost: 165,
    coreCost: 22,
    reqClearedSector: 6,
    accent: '#f43f5e',
    stats: { speed: 5, stealth: 4, shield: 4, battery: 4 },
    perk: '+Sprint Speed + 2 Bolts + EMP',
    desc: 'Heavy assault rig: +10% sprint speed, +2 extra Decoy Bolts & starts with +1 free EMP Charge.',
  },
];

// Credit-only supply crates with automatic 20% discount delivered into Safe Room Stash (or Belt if requested).
export const BUNDLE_DEFS = [
  {
    id: 'tactical_crate',
    name: 'Tactical Extraction Crate',
    discountRate: 0.2,
    saveText: '20% OFF',
    items: { flare: 1, emp: 1, cell: 1 },
    desc: '1x Flare + 1x EMP + 1x Spare Cell at 20% off. Stored safely in your Safe Room Stash.',
  },
  {
    id: 'stealth_crate',
    name: 'Phantom Stealth Crate',
    discountRate: 0.2,
    saveText: '20% OFF',
    items: { smoke: 1, sensor: 1, adrenaline: 1 },
    desc: '1x Smoke + 1x Motion Sensor + 1x Adrenaline at 20% off. Stored safely in Stash.',
  },
];

export const STORY_CHAPTER_DEFS = [
  {
    id: 'ch1',
    reqSector: 1,
    code: 'CHAPTER 01',
    title: 'DECK 01 — THE SILENT ALARM',
    bg: './assets/bg_bunker.webp',
    text: 'At 03:14, Site-09 power failed across all six subterranean decks. Vex and Dr. Kira recovered the first salvage batch from the Deconstructed Bunker — and discovered the blind acoustic Stalkers were never natural.',
  },
  {
    id: 'ch2',
    reqSector: 2,
    code: 'CHAPTER 02',
    title: 'DECK 02 — STATUES IN THE BEAM',
    bg: './assets/jumpscare_husk.webp',
    text: 'Deeper inside Lower Containment, emergency floodlights revealed pale porcelain test-shells frozen mid-stride. The moment a flashlight leaves their cracked faces, they sprint faster than any human.',
  },
  {
    id: 'ch3',
    reqSector: 3,
    code: 'CHAPTER 03',
    title: 'DECK 03 — QUARANTINE BREACH',
    bg: './assets/bg_hospital.webp',
    text: 'The Abandoned Medical Wing logs confirm Project Blackout was an acoustic-predator containment trial. Shattered isolation pods line the halls, and camouflaged Lurkers now nest beside fallen keycards.',
  },
  {
    id: 'ch4',
    reqSector: 4,
    code: 'CHAPTER 04',
    title: 'DECK 04 — THE APEX WARDEN',
    bg: './assets/jumpscare_warden.webp',
    text: 'In the Flooded Subway Line, the facility’s own armored security juggernaut — THE WARDEN — broke its tether. Surviving its crimson roar shockwaves proves Operators can outsmart even the Apex enforcer.',
  },
  {
    id: 'ch5',
    reqSector: 5,
    code: 'CHAPTER 05',
    title: 'DECK 05 — FLOODED TUNNELS',
    bg: './assets/bg_subway.webp',
    text: 'Maintenance blackboxes recovered from the derailed metro line reveal an override conduit leading straight to the Deep Bio-Reactor. The company sealed the lift shafts to bury the evidence forever.',
  },
  {
    id: 'ch6',
    reqSector: 6,
    code: 'CHAPTER 06',
    title: 'DECK 06 — CORE MELTDOWN',
    bg: './assets/bg_reactor.webp',
    text: 'With the Deep Bio-Reactor Relic extracted, Vex, Kira, and the surviving specialist squad now hold proof of Site-09’s cover-up. Every descent deeper into the blackout is now on your terms.',
  },
];

export function hasClearedSector(save, reqSector) {
  const req = Math.max(0, Math.floor(Number(reqSector) || 0));
  if (req <= 0) return true;
  if (!save) return false;
  if (save.clearedSectors?.[String(req)]) return true;
  return (save.bestSector || 1) > req;
}

export function getBeltCapacity(save) {
  const lvl = safeNonNegInt(save?.upgrades?.belt, 0, 5);
  const suit = save?.equippedSuit || 'scavenger';
  const opLevel = getOperatorLevelInfo(save?.operatorXp?.[suit] || 0).level;
  const talentBonus = getOperatorTalentBonuses(suit, save?.operatorTalents, opLevel).beltCapacityBonus || 0;
  return BASE_BELT_CAPACITY + lvl + talentBonus;
}

export function getBeltUsed(save) {
  const inv = save?.inventory || {};
  let total = 0;
  for (const def of CONSUMABLE_DEFS) {
    total += safeNonNegInt(inv[def.id], 0, def.maxCarry);
  }
  return total;
}

export function getBeltRemaining(save) {
  return Math.max(0, getBeltCapacity(save) - getBeltUsed(save));
}

export function getStashUsed(save) {
  const st = save?.stash || {};
  let total = 0;
  for (const def of CONSUMABLE_DEFS) {
    total += safeNonNegInt(st[def.id], 0, STASH_MAX_PER_ITEM);
  }
  return total;
}

export function getBeltInsuranceQuote(save) {
  return computeRigInsuranceCost(save?.inventory || {}, (id) => CONSUMABLE_BY_ID[id]?.cost || 0);
}

export function getOverQuotaTier(bagValue, quota) {
  const bag = Math.max(0, Number(bagValue) || 0);
  const target = Math.max(1, Number(quota) || 1);
  const ratio = bag / target;
  if (ratio >= 2.0) {
    return {
      tier: 3,
      id: 'apex',
      label: '200% APEX HAUL',
      shortLabel: '200% +2◆',
      bonusMult: 0.75,
      bonusCores: 2,
      bonusScrap: 14,
      threatSpeedMult: 1.18,
      growlRateMult: 1.45,
    };
  }
  if (ratio >= 1.5) {
    return {
      tier: 2,
      id: 'overdrive',
      label: '150% OVER-QUOTA',
      shortLabel: '150% +1◆',
      bonusMult: 0.35,
      bonusCores: 1,
      bonusScrap: 7,
      threatSpeedMult: 1.1,
      growlRateMult: 1.25,
    };
  }
  if (ratio >= 1.0) {
    return {
      tier: 1,
      id: 'met',
      label: 'QUOTA MET',
      shortLabel: 'QUOTA MET',
      bonusMult: 0,
      bonusCores: 0,
      bonusScrap: 0,
      threatSpeedMult: 1.0,
      growlRateMult: 1.0,
    };
  }
  return {
    tier: 0,
    id: 'normal',
    label: 'COLLECTING',
    shortLabel: '',
    bonusMult: 0,
    bonusCores: 0,
    bonusScrap: 0,
    threatSpeedMult: 1.0,
    growlRateMult: 1.0,
  };
}

export function getUpgradeRequirement(def, currentLevel) {
  if (!def || currentLevel >= def.maxLevel) return null;
  return {
    cost: def.costs[currentLevel],
    scrapCost: def.scrapCosts?.[currentLevel] || 0,
    coreCost: def.coreCosts?.[currentLevel] || 0,
    reqClearedSector: def.reqClearedSector?.[currentLevel] || 0,
    reqThreatTier: def.reqThreatTier?.[currentLevel] || 1,
    isMasterwork: currentLevel >= 3,
  };
}

export function getUpgradePreview(save, def) {
  const lvl = save.upgrades?.[def.id] || 0;
  if (lvl >= def.maxLevel) return 'MAX APEX PERFORMANCE';
  if (def.id === 'lens') {
    const a = 295 + lvl * 36;
    const b = 295 + (lvl + 1) * 36;
    return `Beam: ${a} → ${b}px • Drain ↓11%`;
  }
  if (def.id === 'boots') {
    const a = Math.round((1 - lvl * 0.09) * 100);
    const b = Math.round((1 - (lvl + 1) * 0.09) * 100);
    return `Noise: ${a}% → ${b}% • Sneak Drain ↓11%`;
  }
  if (def.id === 'exo') {
    const a = 100 + lvl * 18;
    const b = 100 + (lvl + 1) * 18;
    return `Stamina: ${a} → ${b} • Lighter Carry`;
  }
  if (def.id === 'belt') {
    return `Belt Loadout: ${BASE_BELT_CAPACITY + lvl} → ${BASE_BELT_CAPACITY + lvl + 1} slots`;
  }
  if (def.id === 'decoys') {
    return `Start Bolts: ${2 + lvl} → ${3 + lvl}`;
  }
  if (def.id === 'sonar') {
    const a = Math.max(9, 24 - lvl * 3);
    const b = Math.max(9, 24 - (lvl + 1) * 3);
    return `Cooldown: ${a}s → ${b}s • Range +95px`;
  }
  return def.desc;
}

export const DAILY_MISSION_DEFS = DAILY_QUEST_POOL;

export const ACHIEVEMENT_DEFS = [
  { id: 'first_extract', name: 'First Shift Alive', reward: 65, desc: 'Complete your first extraction.' },
  { id: 'ghost_shift', name: 'Ghost Protocol', reward: 110, desc: 'Extract a sector with 0 Stalker chases.' },
  { id: 'vault_breaker', name: 'Vault Cracker', reward: 95, desc: 'Open a locked Vault door and extract.' },
  { id: 'close_shave', name: 'Close Shave', reward: 85, desc: 'Escape 3+ close chases in one shift.' },
  { id: 'trap_master', name: 'Sapper', reward: 90, desc: 'Disarm 3 Shock Traps for scrap cash.' },
  { id: 'deep_diver', name: 'Reactor Diver', reward: 180, desc: 'Reach Sector 06 (Deep Bio-Reactor).' },
  { id: 'rich_haul', name: 'Over-Quota', reward: 120, desc: 'Extract with at least $420 in bag value.' },
  { id: 'daily_survivor', name: 'Daily Operative', reward: 100, desc: 'Extract a Daily Shift contract.' },
  { id: 'husk_tamer', name: 'Don’t Blink', reward: 95, desc: 'Survive Sector 02+ against Husks.' },
  { id: 'streak_3', name: 'Hot Streak', reward: 150, desc: 'Achieve a 3-run extraction streak.' },
  { id: 'cctv_hacker', name: 'Eyes Everywhere', reward: 85, desc: 'Hack 2 Security CCTV Terminals.' },
  { id: 'keycard_pro', name: 'Silent Clearance', reward: 100, desc: 'Unlock a Vault using a Security Keycard.' },
];

// Stretched 10-level Operator Mastery progression for multi-week play
export const OPERATOR_XP_THRESHOLDS = [0, 320, 820, 1550, 2600, 3950, 5600, 7600, 10200, 14500];

export function getOperatorLevelInfo(xp = 0) {
  const safeXp = Math.max(0, Number(xp) || 0);
  let level = 1;
  for (let i = 1; i < OPERATOR_XP_THRESHOLDS.length; i++) {
    if (safeXp >= OPERATOR_XP_THRESHOLDS[i]) level = i + 1;
  }
  const curMin = OPERATOR_XP_THRESHOLDS[level - 1];
  const nextXp = level < OPERATOR_XP_THRESHOLDS.length ? OPERATOR_XP_THRESHOLDS[level] : curMin;
  const maxed = level >= OPERATOR_XP_THRESHOLDS.length;
  const pct = maxed ? 100 : Math.min(100, Math.round(((safeXp - curMin) / Math.max(1, nextXp - curMin)) * 100));
  return { level, xp: safeXp, curMin, nextXp, pct, maxed };
}

export const SECTOR_MAP_DEFS = [
  { sector: 1, code: 'S01', name: 'DECONSTRUCTED BUNKER', biome: 'bunker', threats: 'Stalker • Watcher', boss: false },
  { sector: 2, code: 'S02', name: 'CONTAINMENT LOWER DECK', biome: 'bunker', threats: 'Stalker • Watcher • Husk', boss: false },
  { sector: 3, code: 'S03', name: 'ABANDONED MEDICAL WING', biome: 'hospital', threats: 'Stalker • Watcher • Husk • Lurker', boss: false },
  { sector: 4, code: 'S04', name: 'FLOODED SUBWAY LINE', biome: 'subway', threats: 'BOSS: THE WARDEN + Full Swarm', boss: true },
  { sector: 5, code: 'S05', name: 'SUBWAY REACTOR TUNNEL', biome: 'subway', threats: 'Heavy Stalkers • Husks • Lurkers', boss: false },
  { sector: 6, code: 'S06', name: 'DEEP BIO-REACTOR', biome: 'reactor', threats: 'Electric Puddles • Apex Threats', boss: false },
];

export function getCareerRank(totalExtracts) {
  if (totalExtracts >= 80) return 'SITE-09 LEGEND';
  if (totalExtracts >= 48) return 'APEX RUNNER';
  if (totalExtracts >= 28) return 'SPECIALIST';
  if (totalExtracts >= 15) return 'VETERAN';
  if (totalExtracts >= 7) return 'OPERATIVE';
  if (totalExtracts >= 2) return 'SCAVENGER';
  return 'ROOKIE';
}

const DEFAULT_SAVE = {
  bankedCash: 40,
  salvageScrap: 15,
  relicCores: 0,
  bestSector: 1,
  totalExtracts: 0,
  streak: 0,
  bestStreak: 0,
  tutorialDone: false,
  rigInsured: false,
  activeBountyContract: null,
  blackMarket: createBlackMarketState(0),
  threatTierUnlocked: 1,
  selectedThreatTier: 1,
  activeDirectives: [],
  equippedSuit: 'scavenger',
  ownedSuits: {
    scavenger: true,
    medic: true,
    engineer: false,
    hazmat: false,
    ghost: false,
    specops: false,
  },
  operatorTalents: sanitizeOperatorTalents(null),
  attunedRelics: {},
  equippedRelics: [],
  gadgetBlueprints: sanitizeGadgetBlueprints(null),
  firstClearCores: {},
  deepShiftBestChain: 0,
  deepShiftTotalFloors: 0,
  clearedSectors: {},
  readStory: {},
  operatorXp: {
    scavenger: 0,
    medic: 0,
    engineer: 0,
    hazmat: 0,
    ghost: 0,
    specops: 0,
  },
  sectorStars: {},
  missions: createDailyMissionState(),
  pinnedQuestId: '',
  weeklyOps: createWeeklyOpsState(),
  masteryContracts: createMasteryState(),
  achievements: {},
  bestiary: {
    stalker: { seen: 0, deaths: 0 },
    watcher: { seen: 0, deaths: 0 },
    husk: { seen: 0, deaths: 0 },
    lurker: { seen: 0, deaths: 0 },
    warden: { seen: 0, deaths: 0 },
  },
  stats: {
    trapsDisarmed: 0,
    terminalsHacked: 0,
    vaultsOpened: 0,
    closeCalls: 0,
    objectivesCompleted: 0,
    secretsFound: 0,
    bossPylonsUsed: 0,
  },
  recoveredRelics: {},
  recoveredDocuments: {},
  rareEncounters: {},
  customization: structuredClone(DEFAULT_CUSTOMIZATION),
  discoveredObjects: { ...DEFAULT_DISCOVERED_OBJECTS },
  settings: {
    renderMode: '3d',
    graphics: 'high',
    sfxVol: 0.9,
    ambVol: 0.7,
    musicVol: 0.55,
    radioComms: true,
    touchControls: 'on',
    autoAimWalk: true,
    mobileControlsV2: true,
    leftHanded: false,
    haptics: true,
    showFps: false,
  },
  dailyBest: {
    dateKey: '',
    score: 0,
    extracted: false,
  },
  upgrades: {
    lens: 0,
    boots: 0,
    exo: 0,
    belt: 0,
    decoys: 0,
    sonar: 0,
  },
  // Risked Active Tactical Belt (packed before deploy)
  inventory: {
    flare: 1,
    emp: 0,
    cell: 1,
    adrenaline: 0,
    sensor: 0,
    smoke: 0,
  },
  // Safe Room Stash (100% protected from KIA)
  stash: {
    flare: 1,
    emp: 0,
    cell: 1,
    adrenaline: 0,
    sensor: 0,
    smoke: 0,
  },
};

function safeNonNegInt(val, fallback = 0, max = 10000000) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(max, Math.floor(n)));
}

function safeUnitNum(val, fallback = 0.7) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function safeBoolMap(obj, allowedKeys = null) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  const keys = allowedKeys || Object.keys(obj);
  for (const k of keys) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      out[k] = Boolean(obj[k]);
    }
  }
  return out;
}

const VALID_SUIT_IDS = new Set(SUIT_DEFS.map((s) => s.id));
const VALID_GRAPHICS = new Set(['ultra', 'high', 'med', 'low']);
const VALID_STORY_IDS = STORY_CHAPTER_DEFS.map((c) => c.id);
const VALID_ACH_IDS = ACHIEVEMENT_DEFS.map((a) => a.id);

export function sanitizeSave(parsed, dateKey = undefined) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return structuredClone(DEFAULT_SAVE);
  }

  const best = Math.max(1, safeNonNegInt(parsed.bestSector, 1, 999));
  const cleared = {};
  if (parsed.clearedSectors && typeof parsed.clearedSectors === 'object' && !Array.isArray(parsed.clearedSectors)) {
    for (const [k, v] of Object.entries(parsed.clearedSectors)) {
      if (/^\d{1,3}$/.test(k) && v) cleared[k] = true;
    }
  }
  for (let s = 1; s < best; s++) cleared[String(s)] = true;

  const ownedSuits = { ...DEFAULT_SAVE.ownedSuits };
  if (parsed.ownedSuits && typeof parsed.ownedSuits === 'object' && !Array.isArray(parsed.ownedSuits)) {
    for (const id of VALID_SUIT_IDS) {
      if (Object.prototype.hasOwnProperty.call(parsed.ownedSuits, id)) {
        ownedSuits[id] = Boolean(parsed.ownedSuits[id]);
      }
    }
  }
  ownedSuits.scavenger = true;
  ownedSuits.medic = true;

  const candidateSuit =
    typeof parsed.equippedSuit === 'string' && VALID_SUIT_IDS.has(parsed.equippedSuit)
      ? parsed.equippedSuit
      : 'scavenger';
  const equippedSuit = ownedSuits[candidateSuit] ? candidateSuit : 'scavenger';

  const operatorXp = {};
  for (const id of VALID_SUIT_IDS) {
    operatorXp[id] = safeNonNegInt(parsed.operatorXp?.[id], 0, 1000000);
  }

  const sectorStars = {};
  if (parsed.sectorStars && typeof parsed.sectorStars === 'object' && !Array.isArray(parsed.sectorStars)) {
    for (const [k, v] of Object.entries(parsed.sectorStars)) {
      if (/^\d{1,3}$/.test(k)) {
        sectorStars[k] = safeNonNegInt(v, 0, 3);
      }
    }
  }

  const bestiary = {};
  for (const mId of ['stalker', 'watcher', 'husk', 'lurker', 'warden']) {
    bestiary[mId] = {
      seen: safeNonNegInt(parsed.bestiary?.[mId]?.seen, 0, 999999),
      deaths: safeNonNegInt(parsed.bestiary?.[mId]?.deaths, 0, 999999),
    };
  }

  const upgrades = {};
  for (const def of UPGRADE_DEFS) {
    upgrades[def.id] = safeNonNegInt(parsed.upgrades?.[def.id], 0, def.maxLevel);
  }

  const inventory = {};
  for (const def of CONSUMABLE_DEFS) {
    const defVal = DEFAULT_SAVE.inventory[def.id] || 0;
    const rawVal = parsed.inventory?.[def.id];
    inventory[def.id] =
      rawVal !== undefined ? safeNonNegInt(rawVal, defVal, def.maxCarry) : defVal;
  }

  const hasExplicitStash = parsed.stash && typeof parsed.stash === 'object' && !Array.isArray(parsed.stash);
  const stash = {};
  for (const def of CONSUMABLE_DEFS) {
    const fallbackVal = hasExplicitStash ? 0 : (DEFAULT_SAVE.stash[def.id] || 0);
    const rawVal = parsed.stash?.[def.id];
    stash[def.id] =
      rawVal !== undefined ? safeNonNegInt(rawVal, fallbackVal, STASH_MAX_PER_ITEM) : fallbackVal;
  }

  const missions = syncDailyMissionState(parsed.missions, dateKey);
  const weeklyOps = syncWeeklyOpsState(parsed.weeklyOps);
  const blackMarket = sanitizeBlackMarketState(parsed.blackMarket, dateKey);
  const activeBountyContract =
    typeof parsed.activeBountyContract === 'string' && CONTRACT_BY_ID[parsed.activeBountyContract]
      ? parsed.activeBountyContract
      : null;

  const ps = parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings) ? parsed.settings : {};
  const graphics =
    typeof ps.graphics === 'string' && VALID_GRAPHICS.has(ps.graphics)
      ? ps.graphics
      : DEFAULT_SAVE.settings.graphics;

  const streak = safeNonNegInt(parsed.streak, 0, 99999);
  const bestStreak = Math.max(streak, safeNonNegInt(parsed.bestStreak, 0, 99999));

  const recoveredRelics = {};
  if (parsed.recoveredRelics && typeof parsed.recoveredRelics === 'object' && !Array.isArray(parsed.recoveredRelics)) {
    for (const rid of VALID_RELIC_IDS) {
      const cnt = safeNonNegInt(parsed.recoveredRelics[rid], 0, 9999);
      if (cnt > 0) recoveredRelics[rid] = cnt;
    }
  }

  const threatTierUnlocked = Math.max(
    1,
    Math.min(THREAT_TIER_DEFS.length, safeNonNegInt(parsed.threatTierUnlocked, 1, THREAT_TIER_DEFS.length))
  );
  const selectedThreatTier = Math.max(
    1,
    Math.min(threatTierUnlocked, safeNonNegInt(parsed.selectedThreatTier, 1, threatTierUnlocked))
  );

  const attunedRelics = safeBoolMap(parsed.attunedRelics, VALID_RELIC_IDS);
  // Only recovered relics can remain attuned
  for (const rid of Object.keys(attunedRelics)) {
    if (!recoveredRelics[rid]) attunedRelics[rid] = false;
  }
  const maxRelicSlots = getMaxEquippedRelics(threatTierUnlocked);
  const equippedRelics = [];
  if (Array.isArray(parsed.equippedRelics)) {
    for (const rid of parsed.equippedRelics) {
      if (
        typeof rid === 'string' &&
        attunedRelics[rid] &&
        !equippedRelics.includes(rid) &&
        equippedRelics.length < maxRelicSlots
      ) {
        equippedRelics.push(rid);
      }
    }
  }

  const rareEncounters = {};
  for (const vid of VALID_VARIANT_IDS) {
    const rawEntry = parsed.rareEncounters?.[vid];
    if (rawEntry && typeof rawEntry === 'object') {
      rareEncounters[vid] = {
        seen: safeNonNegInt(rawEntry.seen, 0, 99999),
        survived: safeNonNegInt(rawEntry.survived, 0, 99999),
      };
    }
  }

  const totalExtracts = safeNonNegInt(parsed.totalExtracts, 0, 999999);
  const stats = {
    trapsDisarmed: safeNonNegInt(parsed.stats?.trapsDisarmed, 0, 999999),
    terminalsHacked: safeNonNegInt(parsed.stats?.terminalsHacked, 0, 999999),
    vaultsOpened: safeNonNegInt(parsed.stats?.vaultsOpened, 0, 999999),
    closeCalls: safeNonNegInt(parsed.stats?.closeCalls, 0, 999999),
    objectivesCompleted: safeNonNegInt(parsed.stats?.objectivesCompleted, 0, 999999),
    secretsFound: safeNonNegInt(parsed.stats?.secretsFound, 0, 999999),
    bossPylonsUsed: safeNonNegInt(parsed.stats?.bossPylonsUsed, 0, 999999),
  };

  // Retroactive Salvage Scrap grant when migrating a legacy pre-Scrap save
  const migratedScrap =
    parsed.salvageScrap !== undefined
      ? safeNonNegInt(parsed.salvageScrap, DEFAULT_SAVE.salvageScrap, 999999)
      : Math.max(DEFAULT_SAVE.salvageScrap, totalExtracts * 12 + stats.trapsDisarmed * 4);

  const firstClearCores = {};
  if (parsed.firstClearCores && typeof parsed.firstClearCores === 'object' && !Array.isArray(parsed.firstClearCores)) {
    for (const [k, v] of Object.entries(parsed.firstClearCores)) {
      if (/^\d{1,3}$/.test(k) && v) firstClearCores[k] = true;
    }
  } else {
    // Legacy cleared S01/S02 already earned their initial progression
    if (cleared['1']) firstClearCores['1'] = true;
    if (cleared['2']) firstClearCores['2'] = true;
  }

  return {
    bankedCash:
      parsed.bankedCash !== undefined
        ? safeNonNegInt(parsed.bankedCash, DEFAULT_SAVE.bankedCash)
        : DEFAULT_SAVE.bankedCash,
    salvageScrap: migratedScrap,
    relicCores:
      parsed.relicCores !== undefined
        ? safeNonNegInt(parsed.relicCores, DEFAULT_SAVE.relicCores, 99999)
        : DEFAULT_SAVE.relicCores,
    bestSector: best,
    totalExtracts,
    streak,
    bestStreak,
    tutorialDone: Boolean(parsed.tutorialDone),
    rigInsured: Boolean(parsed.rigInsured),
    activeBountyContract,
    blackMarket,
    threatTierUnlocked,
    selectedThreatTier,
    activeDirectives: sanitizeDirectives(parsed.activeDirectives),
    pinnedQuestId: typeof parsed.pinnedQuestId === 'string' ? parsed.pinnedQuestId.slice(0, 48) : '',
    equippedSuit,
    ownedSuits,
    operatorTalents: sanitizeOperatorTalents(parsed.operatorTalents),
    attunedRelics,
    equippedRelics,
    gadgetBlueprints: sanitizeGadgetBlueprints(parsed.gadgetBlueprints),
    firstClearCores,
    deepShiftBestChain: safeNonNegInt(parsed.deepShiftBestChain, 0, 999),
    deepShiftTotalFloors: safeNonNegInt(parsed.deepShiftTotalFloors, 0, 999999),
    clearedSectors: cleared,
    readStory: safeBoolMap(parsed.readStory, VALID_STORY_IDS),
    operatorXp,
    sectorStars,
    achievements: safeBoolMap(parsed.achievements, VALID_ACH_IDS),
    bestiary,
    stats,
    recoveredRelics,
    recoveredDocuments: safeBoolMap(parsed.recoveredDocuments, VALID_DOCUMENT_IDS),
    rareEncounters,
    customization: sanitizeCustomization(parsed.customization),
    discoveredObjects: deriveMigratedDiscoveredObjects(parsed),
    settings: {
      renderMode: '3d',
      graphics,
      sfxVol: ps.sfxVol !== undefined ? safeUnitNum(ps.sfxVol, DEFAULT_SAVE.settings.sfxVol) : DEFAULT_SAVE.settings.sfxVol,
      ambVol: ps.ambVol !== undefined ? safeUnitNum(ps.ambVol, DEFAULT_SAVE.settings.ambVol) : DEFAULT_SAVE.settings.ambVol,
      musicVol: ps.musicVol !== undefined ? safeUnitNum(ps.musicVol, DEFAULT_SAVE.settings.musicVol) : DEFAULT_SAVE.settings.musicVol,
      radioComms: ps.radioComms !== false,
      touchControls:
        ps.mobileControlsV2 || (ps.touchControls !== undefined && ps.touchControls !== 'auto')
          ? normalizeTouchControlsPref(ps.touchControls)
          : DEFAULT_SAVE.settings.touchControls,
      autoAimWalk: ps.autoAimWalk !== false,
      mobileControlsV2: true,
      leftHanded: Boolean(ps.leftHanded),
      haptics: ps.haptics !== false,
      showFps: Boolean(ps.showFps),
    },
    missions,
    weeklyOps,
    masteryContracts: sanitizeMasteryState(parsed.masteryContracts, stats),
    dailyBest: {
      dateKey:
        typeof parsed.dailyBest?.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dailyBest.dateKey)
          ? parsed.dailyBest.dateKey
          : '',
      score: safeNonNegInt(parsed.dailyBest?.score, 0, 9999999),
      extracted: Boolean(parsed.dailyBest?.extracted),
    },
    upgrades,
    inventory,
    stash,
  };
}

export function sanitizeMidRun(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!Number.isInteger(parsed.sector) || parsed.sector < 1 || parsed.sector > 999) return null;
  const map = parsed.map;
  if (!map || typeof map !== 'object' || !Array.isArray(map.grid) || map.grid.length < 8) return null;
  if (!Array.isArray(map.grid[0]) || map.grid[0].length < 8) return null;
  if (!map.playerStart || typeof map.playerStart.x !== 'number' || typeof map.playerStart.y !== 'number') return null;
  if (!map.lift || typeof map.lift.x !== 'number' || typeof map.lift.y !== 'number') return null;
  if (!Array.isArray(map.loot) || !Array.isArray(map.walkableTiles) || map.walkableTiles.length === 0) return null;
  if (!parsed.player || typeof parsed.player !== 'object') return null;
  return parsed;
}

export function loadSave() {
  try {
    let raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_SAVE_KEY);
    }
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return sanitizeSave(parsed);
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function resetSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(MIDRUN_KEY);
  } catch {
    // Ignore
  }
  return structuredClone(DEFAULT_SAVE);
}

export function saveMidRun(snapshot) {
  if (!snapshot) return;
  try {
    localStorage.setItem(MIDRUN_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore
  }
}

export function loadMidRun() {
  try {
    const raw = localStorage.getItem(MIDRUN_KEY);
    if (!raw) return null;
    const valid = sanitizeMidRun(JSON.parse(raw));
    if (!valid) {
      clearMidRun();
      return null;
    }
    return valid;
  } catch {
    clearMidRun();
    return null;
  }
}

export function clearMidRun() {
  try {
    localStorage.removeItem(MIDRUN_KEY);
  } catch {
    // Ignore
  }
}

export function tryPurchaseUpgrade(save, upgradeId) {
  const def = UPGRADE_DEFS.find((u) => u.id === upgradeId);
  if (!def || !save || !save.upgrades) return { ok: false, reason: 'invalid' };
  const lvl = safeNonNegInt(save.upgrades[def.id], 0, def.maxLevel);
  const req = getUpgradeRequirement(def, lvl);
  if (!req) return { ok: false, reason: 'maxed' };
  if (req.reqClearedSector > 0 && !hasClearedSector(save, req.reqClearedSector)) {
    return { ok: false, reason: 'sector_locked', reqClearedSector: req.reqClearedSector };
  }
  if ((req.reqThreatTier || 1) > (save.threatTierUnlocked || 1)) {
    return { ok: false, reason: 'threat_locked', reqThreatTier: req.reqThreatTier };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < req.cost) {
    return { ok: false, reason: 'insufficient_funds', cost: req.cost, shortfall: req.cost - cash };
  }
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  if (req.scrapCost > 0 && scrap < req.scrapCost) {
    return { ok: false, reason: 'insufficient_scrap', scrapCost: req.scrapCost, shortfall: req.scrapCost - scrap };
  }
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  if (req.coreCost > 0 && cores < req.coreCost) {
    return {
      ok: false,
      reason: 'insufficient_cores',
      coreCost: req.coreCost,
      shortfall: req.coreCost - cores,
    };
  }
  save.bankedCash = cash - req.cost;
  if (req.scrapCost > 0) save.salvageScrap = scrap - req.scrapCost;
  if (req.coreCost > 0) save.relicCores = cores - req.coreCost;
  save.upgrades[def.id] = lvl + 1;
  return { ok: true, def, newLevel: lvl + 1, cost: req.cost, scrapCost: req.scrapCost, coreCost: req.coreCost };
}

/**
 * Buy 1 field gadget directly into Safe Room Stash (protected from KIA).
 */
export function tryBuyToStash(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!save.stash) save.stash = {};
  const count = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (count >= STASH_MAX_PER_ITEM) return { ok: false, reason: 'stash_full', max: STASH_MAX_PER_ITEM };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < def.cost) {
    return { ok: false, reason: 'insufficient_funds', cost: def.cost, shortfall: def.cost - cash };
  }
  save.bankedCash = cash - def.cost;
  save.stash[def.id] = count + 1;
  return { ok: true, def, count: count + 1, cost: def.cost };
}

/**
 * Move 1 gadget from Safe Room Stash -> risked Active Tactical Belt (free).
 */
export function tryPackFromStash(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.inventory || !save.stash) return { ok: false, reason: 'invalid' };
  const stashCount = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (stashCount <= 0) return { ok: false, reason: 'stash_empty' };
  const beltCount = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (beltCount >= def.maxCarry) return { ok: false, reason: 'full' };
  if (getBeltRemaining(save) <= 0) {
    return { ok: false, reason: 'belt_full', capacity: getBeltCapacity(save) };
  }
  save.stash[def.id] = stashCount - 1;
  save.inventory[def.id] = beltCount + 1;
  return { ok: true, def, beltCount: beltCount + 1, stashCount: stashCount - 1 };
}

/**
 * Move 1 gadget from Active Tactical Belt -> Safe Room Stash (free).
 */
export function tryUnpackToStash(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.inventory) return { ok: false, reason: 'invalid' };
  if (!save.stash) save.stash = {};
  const beltCount = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (beltCount <= 0) return { ok: false, reason: 'empty' };
  const stashCount = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (stashCount >= STASH_MAX_PER_ITEM) return { ok: false, reason: 'stash_full' };
  save.inventory[def.id] = beltCount - 1;
  save.stash[def.id] = stashCount + 1;
  return { ok: true, def, beltCount: beltCount - 1, stashCount: stashCount + 1 };
}

export function tryUnpackAllToStash(save) {
  if (!save || !save.inventory) return { ok: false, moved: 0 };
  let moved = 0;
  for (const def of CONSUMABLE_DEFS) {
    while ((save.inventory[def.id] || 0) > 0) {
      const res = tryUnpackToStash(save, def.id);
      if (!res.ok) break;
      moved += 1;
    }
  }
  return { ok: moved > 0, moved };
}

export function tryAutoPackBelt(save, priorityIds = ['flare', 'emp', 'cell', 'smoke', 'sensor', 'adrenaline']) {
  if (!save || !save.inventory || !save.stash) return { ok: false, packed: 0 };
  let packed = 0;
  // Pass 1: try to put 1 of each preferred item onto belt from Stash
  for (const id of priorityIds) {
    if (getBeltRemaining(save) <= 0) break;
    if ((save.inventory[id] || 0) > 0) continue;
    const res = tryPackFromStash(save, id);
    if (res.ok) packed += 1;
  }
  // Pass 2: top off remaining slots from Stash
  for (const id of priorityIds) {
    while (getBeltRemaining(save) > 0 && (save.stash[id] || 0) > 0 && (save.inventory[id] || 0) < (CONSUMABLE_BY_ID[id]?.maxCarry || 3)) {
      const res = tryPackFromStash(save, id);
      if (!res.ok) break;
      packed += 1;
    }
  }
  return { ok: packed > 0, packed };
}

/**
 * Direct purchase onto Tactical Belt (used by quick-buy / legacy callers).
 */
export function tryPurchaseConsumable(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.inventory) return { ok: false, reason: 'invalid' };
  const count = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (count >= def.maxCarry) return { ok: false, reason: 'full' };
  if (getBeltRemaining(save) <= 0) {
    return { ok: false, reason: 'belt_full', capacity: getBeltCapacity(save) };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < def.cost) {
    return { ok: false, reason: 'insufficient_funds', cost: def.cost, shortfall: def.cost - cash };
  }
  save.bankedCash = cash - def.cost;
  save.inventory[def.id] = count + 1;
  return { ok: true, def, count: count + 1, cost: def.cost };
}

export function trySellConsumable(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.inventory) return { ok: false, reason: 'invalid' };
  const count = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (count <= 0) return { ok: false, reason: 'empty' };
  const refund = Math.round(def.cost * 0.5);
  save.inventory[def.id] = count - 1;
  save.bankedCash = safeNonNegInt(save.bankedCash, 0) + refund;
  return { ok: true, def, count: count - 1, refund };
}

export function trySellFromStash(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.stash) return { ok: false, reason: 'invalid' };
  const count = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (count <= 0) return { ok: false, reason: 'empty' };
  const refund = Math.round(def.cost * 0.5);
  save.stash[def.id] = count - 1;
  save.bankedCash = safeNonNegInt(save.bankedCash, 0) + refund;
  return { ok: true, def, count: count - 1, refund };
}

export function tryDismantleFromStash(save, consumableId) {
  const def = CONSUMABLE_BY_ID[consumableId];
  if (!def || !save || !save.stash) return { ok: false, reason: 'invalid' };
  const count = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (count <= 0) return { ok: false, reason: 'empty' };
  const scrapYield = def.scrapValue || Math.max(5, Math.round(def.cost * 0.08));
  save.stash[def.id] = count - 1;
  save.salvageScrap = safeNonNegInt(save.salvageScrap, 0, 999999) + scrapYield;
  return { ok: true, def, count: count - 1, scrapYield };
}

/**
 * Smart 1-Tap Restock:
 * 1. Pulls missing core items (Flare, Cell, EMP) from Safe Room Stash first ($0).
 * 2. Buys any remaining missing items at the 20% Supply Crate discount (never a noob trap!).
 */
export function getSmartRestockPlan(save, targetIds = ['flare', 'cell', 'emp']) {
  if (!save || !save.inventory) return { fromStash: [], toBuy: [], totalCost: 0, retailCost: 0, savings: 0, totalItems: 0 };
  let beltLeft = getBeltRemaining(save);
  const fromStash = [];
  const toBuy = [];
  let retailCost = 0;

  for (const id of targetIds) {
    if (beltLeft <= 0) break;
    const def = CONSUMABLE_BY_ID[id];
    if (!def) continue;
    const onBelt = safeNonNegInt(save.inventory[id], 0, def.maxCarry);
    if (onBelt >= 1) continue;
    const inStash = safeNonNegInt(save.stash?.[id], 0, STASH_MAX_PER_ITEM);
    if (inStash > 0) {
      fromStash.push({ id, name: def.name });
      beltLeft -= 1;
    } else {
      toBuy.push({ id, name: def.name, unitCost: def.cost });
      retailCost += def.cost;
      beltLeft -= 1;
    }
  }
  const totalCost = Math.round(retailCost * 0.8);
  const savings = Math.max(0, retailCost - totalCost);
  return {
    fromStash,
    toBuy,
    totalCost,
    retailCost,
    savings,
    totalItems: fromStash.length + toBuy.length,
  };
}

export function trySmartRestockBelt(save, targetIds = ['flare', 'cell', 'emp']) {
  const plan = getSmartRestockPlan(save, targetIds);
  if (plan.totalItems <= 0) return { ok: false, reason: 'already_stocked', plan };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < plan.totalCost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: plan.totalCost,
      shortfall: plan.totalCost - cash,
      plan,
    };
  }
  save.bankedCash = cash - plan.totalCost;
  if (!save.stash) save.stash = {};
  for (const item of plan.fromStash) {
    save.stash[item.id] = Math.max(0, (save.stash[item.id] || 0) - 1);
    save.inventory[item.id] = (save.inventory[item.id] || 0) + 1;
  }
  for (const item of plan.toBuy) {
    save.inventory[item.id] = (save.inventory[item.id] || 0) + 1;
  }
  return {
    ok: true,
    packedFromStash: plan.fromStash.length,
    boughtCount: plan.toBuy.length,
    cost: plan.totalCost,
    savings: plan.savings,
    plan,
  };
}

/**
 * Specialist Operators require Sector Clearance + Credits ($) + Salvage Scrap (⚙) + Relic Cores (◆).
 */
export function tryPurchaseSuit(save, suitId) {
  const def = SUIT_DEFS.find((s) => s.id === suitId);
  if (!def || !save || !save.ownedSuits) return { ok: false, reason: 'invalid' };
  if (save.ownedSuits[def.id]) return { ok: false, reason: 'already_owned' };
  if ((def.reqClearedSector || 0) > 0 && !hasClearedSector(save, def.reqClearedSector)) {
    return { ok: false, reason: 'sector_locked', reqClearedSector: def.reqClearedSector };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  const cashCost = def.cost || 0;
  const scrapCost = def.scrapCost || 0;
  const coreCost = def.coreCost || 0;
  if (cash < cashCost) {
    return { ok: false, reason: 'insufficient_funds', cost: cashCost, shortfall: cashCost - cash };
  }
  if (scrap < scrapCost) {
    return { ok: false, reason: 'insufficient_scrap', scrapCost, shortfall: scrapCost - scrap };
  }
  if (cores < coreCost) {
    return { ok: false, reason: 'insufficient_cores', coreCost, shortfall: coreCost - cores };
  }
  save.bankedCash = cash - cashCost;
  save.salvageScrap = scrap - scrapCost;
  save.relicCores = cores - coreCost;
  save.ownedSuits[def.id] = true;
  save.equippedSuit = def.id;
  return { ok: true, def, spentCash: cashCost, spentScrap: scrapCost, spentCores: coreCost };
}

/**
 * Computes exact pro-rated bundle contents & price.
 * Defaults to Safe Room Stash delivery (`target: 'stash'`), or `'belt'` when requested.
 */
export function getBundleQuote(save, bundleId, options = {}) {
  const b = BUNDLE_DEFS.find((x) => x.id === bundleId);
  if (!b || !save) return null;
  const target = options.target === 'belt' ? 'belt' : 'stash';
  const container = target === 'belt' ? save.inventory || {} : save.stash || {};
  let beltLeft = target === 'belt' ? getBeltRemaining(save) : 999;
  const fittingItems = [];
  let retailTotal = 0;
  let anyItemRoom = false;

  for (const [id, qty] of Object.entries(b.items)) {
    const cdef = CONSUMABLE_BY_ID[id];
    if (!cdef) continue;
    const cap = target === 'belt' ? cdef.maxCarry : STASH_MAX_PER_ITEM;
    const cur = safeNonNegInt(container[id], 0, cap);
    const room = Math.max(0, cap - cur);
    if (room > 0) anyItemRoom = true;
    const grant = Math.min(qty, room, beltLeft);
    if (grant > 0) {
      fittingItems.push({ id, name: cdef.name, qty: grant, unitCost: cdef.cost });
      retailTotal += cdef.cost * grant;
      beltLeft -= grant;
    }
  }

  const discountRate = b.discountRate ?? 0.2;
  const finalCost = Math.round(retailTotal * (1 - discountRate));
  const savings = Math.max(0, retailTotal - finalCost);
  const reason =
    fittingItems.length > 0
      ? 'ok'
      : !anyItemRoom
        ? target === 'stash'
          ? 'stash_full'
          : 'full'
        : 'belt_full';

  return {
    bundle: b,
    target,
    fittingItems,
    totalCount: fittingItems.reduce((acc, it) => acc + it.qty, 0),
    retailTotal,
    cost: finalCost,
    savings,
    isPartial: fittingItems.length > 0 && fittingItems.length < Object.keys(b.items).length,
    reason,
  };
}

export function tryPurchaseBundle(save, bundleId, options = {}) {
  const quote = getBundleQuote(save, bundleId, options);
  if (!quote) return { ok: false, reason: 'invalid' };
  if (quote.reason !== 'ok') return { ok: false, reason: quote.reason };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < quote.cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: quote.cost,
      shortfall: quote.cost - cash,
    };
  }
  save.bankedCash = cash - quote.cost;
  if (quote.target === 'stash' && !save.stash) save.stash = {};
  const container = quote.target === 'belt' ? save.inventory : save.stash;
  for (const it of quote.fittingItems) {
    const cdef = CONSUMABLE_BY_ID[it.id];
    const cap = quote.target === 'belt' ? (cdef ? cdef.maxCarry : 3) : STASH_MAX_PER_ITEM;
    container[it.id] = Math.min(cap, safeNonNegInt(container[it.id], 0, cap) + it.qty);
  }
  return {
    ok: true,
    bundle: quote.bundle,
    target: quote.target,
    currency: 'cash',
    cost: quote.cost,
    granted: quote.fittingItems,
  };
}

export function tryPurchaseBlackMarketGear(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  if (!save.stash) save.stash = {};
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket);
  const { contraband } = getBlackMarketOffers(save.blackMarket, save.inventory);
  if (contraband.sold) return { ok: false, reason: 'sold_out' };
  const def = CONSUMABLE_BY_ID[contraband.itemId];
  if (!def) return { ok: false, reason: 'invalid' };
  const cur = safeNonNegInt(save.stash[def.id], 0, STASH_MAX_PER_ITEM);
  if (cur >= STASH_MAX_PER_ITEM) return { ok: false, reason: 'stash_full' };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < contraband.cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: contraband.cost,
      shortfall: contraband.cost - cash,
    };
  }
  save.bankedCash = cash - contraband.cost;
  save.stash[def.id] = cur + 1;
  save.blackMarket.gearSold = true;
  return { ok: true, item: contraband, cost: contraband.cost };
}

export function tryPurchaseBlackMarketScrap(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket);
  const { scrapDeal } = getBlackMarketOffers(save.blackMarket, save.inventory);
  if (scrapDeal.sold) return { ok: false, reason: 'sold_out' };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < scrapDeal.cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: scrapDeal.cost,
      shortfall: scrapDeal.cost - cash,
    };
  }
  save.bankedCash = cash - scrapDeal.cost;
  save.salvageScrap = safeNonNegInt(save.salvageScrap, 0, 999999) + scrapDeal.scrapQty;
  save.blackMarket.scrapSold = true;
  return { ok: true, deal: scrapDeal, cost: scrapDeal.cost, scrapGained: scrapDeal.scrapQty };
}

export function tryPurchaseInsurance(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  if (save.rigInsured) return { ok: false, reason: 'already_insured' };
  const quote = getBeltInsuranceQuote(save);
  if (quote.itemCount <= 0 || quote.cost <= 0) {
    return { ok: false, reason: 'belt_empty' };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < quote.cost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: quote.cost,
      shortfall: quote.cost - cash,
    };
  }
  save.bankedCash = cash - quote.cost;
  save.rigInsured = true;
  return { ok: true, cost: quote.cost, retailValue: quote.retailValue, itemCount: quote.itemCount };
}

export function tryAcceptBountyContract(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket);
  if (save.activeBountyContract) return { ok: false, reason: 'already_active' };
  const { bountyContract } = getBlackMarketOffers(save.blackMarket, save.inventory);
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < bountyContract.buyIn) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: bountyContract.buyIn,
      shortfall: bountyContract.buyIn - cash,
    };
  }
  save.bankedCash = cash - bountyContract.buyIn;
  save.activeBountyContract = bountyContract.id;
  return { ok: true, contract: bountyContract, cost: bountyContract.buyIn };
}

export function tryRerollBlackMarket(save, dateKey = undefined) {
  if (!save) return { ok: false, reason: 'invalid' };
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket, dateKey);
  const nextCost = getNextRerollCost(save.blackMarket.rerollCount);
  if (nextCost === null) return { ok: false, reason: 'already_rerolled', maxRerolls: MAX_MARKET_REROLLS };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < nextCost) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: nextCost,
      shortfall: nextCost - cash,
    };
  }
  save.bankedCash = cash - nextCost;
  const nextCount = (save.blackMarket.rerollCount || 0) + 1;
  const nextMarket = createBlackMarketState(save.blackMarket.rotation + 1, save.blackMarket.dateKey);
  nextMarket.rerollCount = nextCount;
  nextMarket.rerolled = nextCount >= MAX_MARKET_REROLLS;
  save.blackMarket = nextMarket;
  return { ok: true, cost: nextCost, rerollCount: nextCount, blackMarket: nextMarket };
}

export function advanceBlackMarketAfterShift(save, dateKey = undefined) {
  if (!save) return null;
  const cur = sanitizeBlackMarketState(save.blackMarket, dateKey);
  const next = createBlackMarketState(cur.rotation + 1, dateKey || cur.dateKey);
  save.blackMarket = next;
  return next;
}

/**
 * Craft a permanent Mk.II Field Gadget Blueprint using Credits + Salvage Scrap + optional Cores.
 */
export function tryCraftBlueprint(save, blueprintId) {
  const def = GADGET_BLUEPRINT_DEFS.find((b) => b.id === blueprintId);
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!save.gadgetBlueprints) save.gadgetBlueprints = sanitizeGadgetBlueprints(null);
  if (save.gadgetBlueprints[def.id]) return { ok: false, reason: 'already_crafted' };
  if ((def.reqClearedSector || 0) > 0 && !hasClearedSector(save, def.reqClearedSector)) {
    return { ok: false, reason: 'sector_locked', reqClearedSector: def.reqClearedSector };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  if (cash < def.cashCost) return { ok: false, reason: 'insufficient_funds', cost: def.cashCost, shortfall: def.cashCost - cash };
  if (scrap < def.scrapCost) return { ok: false, reason: 'insufficient_scrap', scrapCost: def.scrapCost, shortfall: def.scrapCost - scrap };
  if (cores < (def.coreCost || 0)) return { ok: false, reason: 'insufficient_cores', coreCost: def.coreCost, shortfall: def.coreCost - cores };
  save.bankedCash = cash - def.cashCost;
  save.salvageScrap = scrap - def.scrapCost;
  save.relicCores = cores - (def.coreCost || 0);
  save.gadgetBlueprints[def.id] = true;
  return { ok: true, def };
}

/**
 * Operator Talent Tree selection & Scrap respec.
 */
export function trySelectOperatorTalent(save, suitId, tier, branch) {
  if (!save || !OPERATOR_TALENT_TREES[suitId]) return { ok: false, reason: 'invalid' };
  if (!save.ownedSuits?.[suitId]) return { ok: false, reason: 'suit_locked' };
  if (branch !== 'a' && branch !== 'b') return { ok: false, reason: 'invalid_branch' };
  const row = OPERATOR_TALENT_TREES[suitId].find((r) => r.tier === Number(tier));
  if (!row) return { ok: false, reason: 'invalid_tier' };
  const opLevel = getOperatorLevelInfo(save.operatorXp?.[suitId] || 0).level;
  if (opLevel < row.reqLevel) return { ok: false, reason: 'level_locked', reqLevel: row.reqLevel };
  if (!save.operatorTalents) save.operatorTalents = sanitizeOperatorTalents(null);
  if (!save.operatorTalents[suitId]) save.operatorTalents[suitId] = {};
  const existing = save.operatorTalents[suitId][String(row.tier)];
  if (existing === branch) return { ok: false, reason: 'already_selected' };
  if (existing && existing !== branch) {
    return { ok: false, reason: 'branch_locked_respec_required' };
  }
  save.operatorTalents[suitId][String(row.tier)] = branch;
  return { ok: true, suitId, tier: row.tier, branch, node: row[branch] };
}

export function tryRespecOperatorTalents(save, suitId) {
  if (!save || !OPERATOR_TALENT_TREES[suitId]) return { ok: false, reason: 'invalid' };
  const picks = save.operatorTalents?.[suitId] || {};
  if (Object.keys(picks).length === 0) return { ok: false, reason: 'nothing_to_respec' };
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  if (scrap < TALENT_RESPEC_SCRAP_COST) {
    return {
      ok: false,
      reason: 'insufficient_scrap',
      scrapCost: TALENT_RESPEC_SCRAP_COST,
      shortfall: TALENT_RESPEC_SCRAP_COST - scrap,
    };
  }
  save.salvageScrap = scrap - TALENT_RESPEC_SCRAP_COST;
  save.operatorTalents[suitId] = {};
  return { ok: true, suitId, scrapCost: TALENT_RESPEC_SCRAP_COST };
}

/**
 * Safe Room Relic Augment Attunement & Equipping (1 slot at Threat I, 2 slots at Threat II+).
 */
export function tryAttuneRelic(save, relicId) {
  const def = RELIC_AUGMENT_DEFS[relicId];
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!save.recoveredRelics?.[relicId]) return { ok: false, reason: 'not_recovered' };
  if (!save.attunedRelics) save.attunedRelics = {};
  if (save.attunedRelics[relicId]) return { ok: false, reason: 'already_attuned' };
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  if (scrap < def.attuneScrap) {
    return { ok: false, reason: 'insufficient_scrap', scrapCost: def.attuneScrap, shortfall: def.attuneScrap - scrap };
  }
  if (cores < def.attuneCores) {
    return { ok: false, reason: 'insufficient_cores', coreCost: def.attuneCores, shortfall: def.attuneCores - cores };
  }
  save.salvageScrap = scrap - def.attuneScrap;
  save.relicCores = cores - def.attuneCores;
  save.attunedRelics[relicId] = true;
  // Auto-equip if a slot is open
  if (!Array.isArray(save.equippedRelics)) save.equippedRelics = [];
  const maxSlots = getMaxEquippedRelics(save.threatTierUnlocked);
  let autoEquipped = false;
  if (save.equippedRelics.length < maxSlots && !save.equippedRelics.includes(relicId)) {
    save.equippedRelics.push(relicId);
    autoEquipped = true;
  }
  return { ok: true, def, autoEquipped };
}

export function tryToggleEquipRelic(save, relicId) {
  const def = RELIC_AUGMENT_DEFS[relicId];
  if (!def || !save) return { ok: false, reason: 'invalid' };
  if (!save.attunedRelics?.[relicId]) return { ok: false, reason: 'not_attuned' };
  if (!Array.isArray(save.equippedRelics)) save.equippedRelics = [];
  const idx = save.equippedRelics.indexOf(relicId);
  if (idx >= 0) {
    save.equippedRelics.splice(idx, 1);
    return { ok: true, equipped: false, def };
  }
  const maxSlots = getMaxEquippedRelics(save.threatTierUnlocked);
  if (save.equippedRelics.length >= maxSlots) {
    return { ok: false, reason: 'slots_full', maxSlots };
  }
  save.equippedRelics.push(relicId);
  return { ok: true, equipped: true, def };
}

/**
 * Threat / Ascension Tier Unlock & Selection + Hazard Directives.
 */
export function tryAscendThreatTier(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  const curUnlocked = safeNonNegInt(save.threatTierUnlocked, 1, THREAT_TIER_DEFS.length);
  if (curUnlocked >= THREAT_TIER_DEFS.length) return { ok: false, reason: 'max_tier' };
  const nextDef = getThreatTierDef(curUnlocked + 1);
  if (nextDef.unlockReqSector > 0 && !hasClearedSector(save, nextDef.unlockReqSector)) {
    return { ok: false, reason: 'sector_locked', reqClearedSector: nextDef.unlockReqSector };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  const scrap = safeNonNegInt(save.salvageScrap, 0, 999999);
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  if (cash < nextDef.unlockCash) return { ok: false, reason: 'insufficient_funds', cost: nextDef.unlockCash, shortfall: nextDef.unlockCash - cash };
  if (scrap < nextDef.unlockScrap) return { ok: false, reason: 'insufficient_scrap', scrapCost: nextDef.unlockScrap, shortfall: nextDef.unlockScrap - scrap };
  if (cores < nextDef.unlockCores) return { ok: false, reason: 'insufficient_cores', coreCost: nextDef.unlockCores, shortfall: nextDef.unlockCores - cores };

  save.bankedCash = cash - nextDef.unlockCash;
  save.salvageScrap = scrap - nextDef.unlockScrap;
  save.relicCores = cores - nextDef.unlockCores;
  save.threatTierUnlocked = nextDef.tier;
  save.selectedThreatTier = nextDef.tier;
  return { ok: true, tierDef: nextDef };
}

export function setSelectedThreatTier(save, tier) {
  if (!save) return { ok: false, reason: 'invalid' };
  const target = Math.max(1, Math.min(THREAT_TIER_DEFS.length, Math.floor(Number(tier) || 1)));
  if (target > (save.threatTierUnlocked || 1)) {
    return { ok: false, reason: 'tier_locked', tier: target };
  }
  save.selectedThreatTier = target;
  return { ok: true, tier: target, tierDef: getThreatTierDef(target) };
}

export function toggleHazardDirective(save, directiveId) {
  if (!save) return { ok: false, reason: 'invalid' };
  const current = sanitizeDirectives(save.activeDirectives);
  const idx = current.indexOf(directiveId);
  if (idx >= 0) {
    current.splice(idx, 1);
    save.activeDirectives = current;
    return { ok: true, active: false, activeDirectives: current };
  }
  const next = sanitizeDirectives([...current, directiveId]);
  if (next.length === current.length) return { ok: false, reason: 'invalid' };
  save.activeDirectives = next;
  return { ok: true, active: true, activeDirectives: next };
}

/**
 * Applies death or mid-shift abandonment stakes to risked Active Tactical Belt & active wager:
 * - Safe Room Stash is NEVER touched on KIA or abandonment.
 * - If Rig Insurance is active, protects all Active Belt gear and consumes the policy.
 * - Otherwise, wipes uninsured consumables packed on the Active Belt.
 * - Any active High-Stakes Bounty Contract is forfeited and Streak resets to 0.
 * - Grants small KIA Pity Salvage Scrap (6-18⚙) on genuine non-tutorial KIA so failed runs still advance crafting.
 */
export function resolveDeathLoadoutStakes(save, isTutorial = false, options = {}) {
  if (!save || isTutorial) {
    return { insuredSaved: false, lostCount: 0, preservedCount: 0, wagerForfeited: null, pityScrap: 0 };
  }
  const wagerForfeited = save.activeBountyContract
    ? CONTRACT_BY_ID[save.activeBountyContract] || null
    : null;
  save.activeBountyContract = null;
  save.streak = 0;

  const sector = Math.max(1, Math.floor(Number(options.sector) || 1));
  const threatTier = Math.max(1, Math.floor(Number(options.threatTier) || 1));
  const abandoned = Boolean(options.abandoned);
  // Abandoned shifts get half pity scrap (or 0 if no progress); genuine KIA grants 6-18⚙
  const pityScrap = abandoned
    ? Math.max(3, Math.min(8, 3 + Math.floor(sector * 0.8)))
    : Math.max(6, Math.min(18, 6 + Math.floor(sector * 1.5) + (threatTier - 1) * 2));
  save.salvageScrap = safeNonNegInt(save.salvageScrap, 0, 999999) + pityScrap;

  const carried = getBeltUsed(save);
  if (save.rigInsured) {
    save.rigInsured = false;
    return { insuredSaved: true, lostCount: 0, preservedCount: carried, wagerForfeited, pityScrap, abandoned };
  }

  let lostCount = 0;
  for (const def of CONSUMABLE_DEFS) {
    const cur = safeNonNegInt(save.inventory?.[def.id], 0, def.maxCarry);
    if (cur > 0) {
      lostCount += cur;
      save.inventory[def.id] = 0;
    }
  }
  return { insuredSaved: false, lostCount, preservedCount: 0, wagerForfeited, pityScrap, abandoned };
}

export function calculateExtractionRewards({
  baseBag = 0,
  sectorConfig,
  stalkerAlerts = 0,
  closeCalls = 0,
  usedVault = false,
  hp = 2,
  maxHp = 2,
  prevStreak = 0,
  objectiveCompleted = false,
  objectiveRewardCash = 0,
  objectiveRewardCores = 0,
  rareEncounterBounty = 0,
  bossLockdownBroken = false,
  activeBountyContract = null,
  disarmCount = 0,
  hackCount = 0,
  secretsBreached = 0,
  threatTier = undefined,
  activeDirectives = [],
  deepFloor = undefined,
  bestSector = 1,
  firstClearCores = {},
  playerStats = null,
}) {
  const safeBag = Math.max(0, Math.floor(Number(baseBag) || 0));
  const cfg = sectorConfig || { sector: 1, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard };
  const prevSector = Math.max(0, Math.floor(Number(cfg.sector) || 0));
  const contract = cfg.contract || SHIFT_CONTRACTS.standard;
  const tTier = Math.max(
    1,
    Math.min(THREAT_TIER_DEFS.length, Math.floor(Number(threatTier ?? cfg.threatTier ?? 1) || 1))
  );
  const tierDef = getThreatTierDef(tTier);
  const dirMods = computeDirectiveModifiers(activeDirectives.length > 0 ? activeDirectives : cfg.directives || []);
  const chainFloor = Math.max(1, Math.floor(Number(deepFloor ?? cfg.deepFloor ?? 1) || 1));
  const deepMult = getDeepShiftMultiplier(chainFloor);

  const surplus = Math.max(0, safeBag - (cfg.quota || 0));
  const overQuota = getOverQuotaTier(safeBag, cfg.quota || 180);
  const overQuotaBonusRate = overQuota.bonusMult + (overQuota.tier >= 2 ? (playerStats?.overQuotaCashBonus || 0) : 0);
  const surplusBonus =
    overQuota.tier >= 2
      ? Math.round(safeBag * overQuotaBonusRate)
      : Math.round(surplus * 0.15);

  const contractBonus =
    contract.id === 'silent'
      ? stalkerAlerts === 0
        ? contract.flatBonus || 0
        : 0
      : Math.round(safeBag * (contract.bonusMult || 0));
  const newStreak = prevSector > 0 ? Math.max(0, Math.floor(prevStreak || 0)) + 1 : Math.max(0, Math.floor(prevStreak || 0));
  const streakBonus = prevSector > 0 ? Math.min(120, newStreak * 15) : 0;
  const closeCallBonus = Math.max(0, Math.floor(closeCalls || 0)) * 12;
  const bountyMult = 1 + (playerStats?.bountyBonusMult || 0);
  const bossBounty = cfg.isBossSector
    ? Math.round((BOSS_WARDEN_BOUNTY + (bossLockdownBroken ? 100 : 0)) * bountyMult)
    : 0;
  const objectiveBonus = objectiveCompleted ? Math.max(0, Math.floor(Number(objectiveRewardCash) || 0)) : 0;
  const rareBonus = Math.round(Math.max(0, Math.floor(Number(rareEncounterBounty) || 0)) * bountyMult);

  const wagerResult = evaluateHighStakesContract(activeBountyContract, {
    extracted: true,
    stalkerAlerts,
    overQuotaTier: overQuota.tier,
    hp,
    maxHp,
    usedVault,
    objectiveCompleted,
    sector: prevSector,
    threatTier: tTier,
  });
  const wagerBonusCash = wagerResult.cashWon || 0;
  const wagerBonusScrap = wagerResult.scrapWon || 0;
  const wagerBonusCores = wagerResult.coresWon || 0;

  const ghostBonusCash =
    prevSector > 0 && stalkerAlerts === 0 && (playerStats?.ghostPayoutBonus || 0) > 0
      ? Math.round(safeBag * playerStats.ghostPayoutBonus)
      : 0;

  const subtotalCash =
    safeBag +
    surplusBonus +
    contractBonus +
    streakBonus +
    closeCallBonus +
    bossBounty +
    objectiveBonus +
    rareBonus +
    ghostBonusCash;

  // Diminishing Credit returns when farming easy S01-S03 sectors 2+ floors below bestSector on Threat Tier I
  const farmingPenaltyApplied =
    prevSector > 0 &&
    tTier === 1 &&
    !cfg.isDaily &&
    chainFloor <= 1 &&
    (Number(bestSector) || 1) >= prevSector + 2;
  const farmingMult = farmingPenaltyApplied ? 0.65 : 1.0;

  const relicCashMult = 1 + (playerStats?.extractCashBonus || 0);
  const masteryDeepMult = chainFloor > 1 ? 1 + (playerStats?.deepShiftCashBonus || 0) : 1.0;
  const totalMult = tierDef.cashMult * dirMods.cashMult * deepMult * relicCashMult * masteryDeepMult * farmingMult;
  const totalCash = Math.round(subtotalCash * totalMult) + wagerBonusCash;

  let earnedStars = 1;
  if (prevSector > 0) {
    if (stalkerAlerts === 0 || overQuota.tier >= 2 || objectiveCompleted) earnedStars += 1;
    if (usedVault || hp >= maxHp) earnedStars += 1;
  }

  // Strict Anti-Cheese Core Gating:
  // Repeatable Relic Cores drop ONLY on Sector 03+, Boss sectors, Threat Tier II+, or Deep Shift floor 3+.
  // S01 & S02 on Threat I grant a ONE-TIME First-Clear +1◆, and pay Salvage Scrap instead of repeatable Cores!
  const repeatableCoresAllowed =
    prevSector >= 3 || tTier >= 2 || Boolean(cfg.isBossSector) || chainFloor >= 3;

  let firstClearCoreAwarded = false;
  let coresEarned = 0;
  if (prevSector > 0) {
    if (repeatableCoresAllowed) {
      const deepBonusCore = getDeepShiftBonusCores(chainFloor, prevSector, tTier);
      coresEarned =
        (usedVault ? 1 : 0) +
        (cfg.isBossSector ? (bossLockdownBroken ? 2 : 1) : 0) +
        (objectiveCompleted ? Math.max(0, Math.floor(Number(objectiveRewardCores) || 0)) : 0) +
        overQuota.bonusCores +
        wagerBonusCores +
        tierDef.coreBonus +
        dirMods.bonusCores +
        deepBonusCore;
    } else if (!firstClearCores?.[String(prevSector)]) {
      // One-time progression milestone on first S01 / S02 clear
      coresEarned = 1;
      firstClearCoreAwarded = true;
    }
  }

  // Salvage Scrap (⚙) Calculation
  let scrapEarned = 0;
  if (prevSector > 0) {
    const baseScrap = 6 + prevSector * 3;
    const actionScrap =
      Math.max(0, Math.floor(disarmCount || 0)) * (4 + (playerStats?.trapSalvageScrapAdd || 0)) +
      Math.max(0, Math.floor(hackCount || 0)) * 4 +
      Math.max(0, Math.floor(secretsBreached || 0)) * 6 +
      (usedVault ? 5 : 0) +
      (objectiveCompleted ? 8 : 0) +
      overQuota.bonusScrap;
    // Early S01-S02 runs get slightly more Scrap from Vault/Objective so they still feel rewarding
    const earlyScrapComp = !repeatableCoresAllowed ? (usedVault ? 4 : 0) + (objectiveCompleted ? 4 : 0) : 0;
    const scrapGainMult =
      tierDef.scrapMult *
      dirMods.scrapMult *
      (playerStats?.scrapGainMult || 1) *
      (chainFloor > 1 ? 1 + (chainFloor - 1) * 0.2 : 1);
    scrapEarned = Math.round((baseScrap + actionScrap + earlyScrapComp) * scrapGainMult) + wagerBonusScrap;
  }

  const xpGain =
    prevSector === 0
      ? 25
      : Math.round(
          (35 +
            prevSector * 12 +
            earnedStars * 10 +
            (overQuota.tier >= 2 ? overQuota.tier * 12 : 0) +
            (bossBounty > 0 ? 45 : 0) +
            (objectiveCompleted ? 25 : 0) +
            (rareBonus > 0 ? 20 : 0) +
            (chainFloor > 1 ? (chainFloor - 1) * 28 : 0)) *
            (1 + (tTier - 1) * 0.25 + dirMods.count * 0.12)
        );

  return {
    baseBag: safeBag,
    surplus,
    surplusBonus,
    overQuotaTier: overQuota.tier,
    overQuotaLabel: overQuota.label,
    overQuotaCores: repeatableCoresAllowed ? overQuota.bonusCores : 0,
    contractBonus,
    contractName: contract.name,
    newStreak,
    streakBonus,
    closeCallBonus,
    bossBounty,
    objectiveBonus,
    rareBonus,
    wagerResult,
    wagerBonusCash,
    wagerBonusScrap,
    wagerBonusCores,
    threatTier: tTier,
    threatTierMult: tierDef.cashMult,
    directiveCashMult: dirMods.cashMult,
    deepShiftFloor: chainFloor,
    deepShiftMult: deepMult,
    farmingPenaltyApplied,
    repeatableCoresAllowed,
    firstClearCoreAwarded,
    totalCash,
    scrapEarned,
    earnedStars,
    coresEarned,
    xpGain,
  };
}

export function getUpgradeCost(def, currentLevel) {
  if (currentLevel >= def.maxLevel) return null;
  return def.costs[currentLevel];
}

export function getPlayerStats(save) {
  const u = save.upgrades;
  const suit = save.equippedSuit || 'scavenger';
  const opLevel = getOperatorLevelInfo(save.operatorXp?.[suit] || 0).level;
  const lvBonus = opLevel - 1;
  const spdMult = 1 + lvBonus * 0.02;
  const drainMult = Math.max(0.72, 1 - lvBonus * 0.025);
  const noiseLvMult = Math.max(0.74, 1 - lvBonus * 0.022);

  const talent = getOperatorTalentBonuses(suit, save.operatorTalents, opLevel);
  const relic = getEquippedRelicBonuses(save.equippedRelics);
  const mastery = getMasteryPassiveBonuses(save.masteryContracts);
  const bp = sanitizeGadgetBlueprints(save.gadgetBlueprints);

  const isScavenger = suit === 'scavenger';
  const isMedic = suit === 'medic';
  const isEngineer = suit === 'engineer';
  const isHazmat = suit === 'hazmat';
  const isGhost = suit === 'ghost';
  const isSpecops = suit === 'specops';
  const bonusMap = {
    scavenger: 'flare',
    medic: null,
    engineer: 'sensor',
    hazmat: 'cell',
    ghost: 'smoke',
    specops: 'emp',
  };
  const bonusItem = talent.bonusItemOverride || bonusMap[suit] || null;
  const bonusItemQty = bonusItem ? 1 + (talent.extraShiftBonusQty || 0) : 0;

  return {
    suitId: suit,
    opLevel,
    beltCapacity: getBeltCapacity(save),
    maxHp: (isMedic ? 3 : 2) + (talent.maxHpBonus || 0),
    shockImmune: isHazmat,
    shockRecharge: Boolean(talent.shockRecharge),
    hazardImmune: Boolean(talent.hazardImmune),
    channelSpeedMult:
      (isEngineer ? 2.0 + lvBonus * 0.08 : 1.0 + lvBonus * 0.05) +
      (talent.channelSpeedMultAdd || 0) +
      (relic.channelSpeedMultAdd || 0) +
      (mastery.channelSpeedMultAdd || 0),
    trapScrapBonus: (isEngineer ? 65 + lvBonus * 6 : 45 + lvBonus * 4) + (talent.trapScrapBonusAdd || 0),
    trapSalvageScrapAdd: talent.trapSalvageScrapAdd || 0,
    bonusItem,
    bonusItemQty,
    beamRange: Math.round((295 + (u.lens || 0) * 36) * (1 + lvBonus * 0.02)) + (talent.beamRangeBonus || 0),
    beamHalfAngle: 0.44 + (u.lens || 0) * 0.042,
    batteryDrainRate: Math.max(
      0.48,
      (1.65 - (u.lens || 0) * 0.18) *
        (isHazmat ? 0.75 : 1) *
        drainMult *
        (talent.batteryDrainMult || 1) *
        (relic.batteryDrainMult || 1)
    ),
    noiseScale: Math.max(
      0.32,
      (1 - (u.boots || 0) * 0.09) *
        (isGhost ? 0.72 : isSpecops ? 0.88 : 1) *
        noiseLvMult *
        (talent.noiseScaleMult || 1) *
        (relic.noiseScaleMult || 1) *
        (mastery.noiseScaleMult || 1)
    ),
    crouchSpeed: Math.round((98 + (u.boots || 0) * 8) * (isGhost ? 1.2 : 1) * spdMult) + (talent.crouchSpeedBonus || 0),
    crouchDrainRate: Math.max(
      4.5,
      14.5 *
        (1 - (u.boots || 0) * 0.11) *
        (isGhost ? 0.7 : 1) *
        (talent.crouchDrainMult || 1) *
        (relic.crouchDrainMult || 1)
    ),
    walkSpeed: Math.round((isGhost ? 166 : 160) * spdMult) + (talent.walkSpeedBonus || 0),
    sprintSpeed: Math.round((244 + (u.exo || 0) * 8) * (isSpecops ? 1.1 : 1) * spdMult) + (talent.sprintSpeedBonus || 0),
    maxStamina:
      100 +
      (u.exo || 0) * 18 +
      (isMedic ? 15 : 0) +
      lvBonus * 4 +
      (talent.maxStaminaBonus || 0) +
      (mastery.maxStaminaBonus || 0),
    staminaRegen: 24 + (u.exo || 0) * 4 + (isMedic ? 6 : 0) + lvBonus * 1.2 + (talent.staminaRegenBonus || 0),
    weightPenaltyScale: Math.max(
      0.3,
      (1 - (u.exo || 0) * 0.13) * (isScavenger ? 0.88 : 1) * (talent.weightPenaltyMult || 1)
    ),
    startingDecoys: 2 + (u.decoys || 0) + (isSpecops ? 2 : 0) + (talent.startingDecoysBonus || 0),
    sonarRange:
      680 +
      (u.sonar || 0) * 95 +
      (isEngineer ? 80 : 0) +
      lvBonus * 20 +
      (talent.sonarRangeBonus || 0) +
      (relic.sonarRangeBonus || 0),
    sonarCooldown: Math.max(
      6,
      24 -
        (u.sonar || 0) * 3 -
        Math.floor(lvBonus * 0.5) -
        (talent.sonarCooldownReduction || 0) -
        (relic.sonarCooldownReduction || 0)
    ),
    // Gadget Blueprint + Talent + Relic specs
    blueprints: bp,
    flareDuration: (bp.flare ? 26 : 18) + (talent.flareDurationBonus || 0),
    flareRadius: (bp.flare ? 195 : 150) + (talent.flareRadiusBonus || 0),
    empDuration: (bp.emp ? 6.2 : 4.5) + (talent.empDurationBonus || 0) + (relic.empDurationBonus || 0),
    empRadius: (bp.emp ? 275 : 220) + (talent.empRadiusBonus || 0),
    cellRestore: talent.cellSupercharge ? 100 : bp.cell ? 85 : 65,
    cellFreeBeamSec: talent.cellSupercharge || bp.cell ? 4.0 : 0,
    adrenalineDuration: (bp.adrenaline ? 8.5 : 6.0) + (talent.adrenalineDurationBonus || 0),
    adrenalineSpeedMult: bp.adrenaline ? 1.32 : 1.25,
    sensorDuration: (bp.sensor ? 65 : 45) + (talent.sensorDurationBonus || 0),
    sensorRadius: (bp.sensor ? 165 : 120) + (talent.sensorRadiusBonus || 0),
    smokeDuration: (bp.smoke ? 13 : 9) + (talent.smokeDurationBonus || 0),
    smokeRadius: (bp.smoke ? 145 : 115) + (talent.smokeRadiusBonus || 0),
    // Shield, payout & special hooks
    shieldStunBonus: (talent.shieldStunBonus || 0) + (relic.shieldStunBonus || 0),
    shieldRadiusBonus: relic.shieldRadiusBonus || 0,
    shieldBatteryRestore: relic.shieldBatteryRestore || 0,
    revealSecretsOnSonar: Boolean(relic.revealSecretsOnSonar),
    deepShiftFullShield: Boolean(talent.deepShiftFullShield),
    extractCashBonus: relic.extractCashBonus || 0,
    overQuotaCashBonus: talent.overQuotaCashBonus || 0,
    ghostPayoutBonus: talent.ghostPayoutBonus || 0,
    bountyBonusMult: talent.bountyBonusMult || 0,
    deepShiftCashBonus: mastery.deepShiftCashBonus || 0,
    scrapGainMult: (talent.scrapGainMult || 1) * (relic.scrapGainMult || 1) * (mastery.scrapGainMult || 1),
    customization: sanitizeCustomization(save.customization),
  };
}

export const SHIFT_CONTRACTS = {
  standard: {
    id: 'standard',
    name: 'STANDARD SHIFT',
    desc: 'Meet quota and reach the Extraction Lift.',
    bonusMult: 0,
    flatBonus: 0,
  },
  blackout: {
    id: 'blackout',
    name: 'BLACKOUT SURGE',
    desc: 'Ceiling emergency lamps dead. +30% extraction payout.',
    bonusMult: 0.3,
    flatBonus: 0,
  },
  silent: {
    id: 'silent',
    name: 'SILENT PROTOCOL',
    desc: 'Extract with 0 Stalker chases for +$150 stealth bonus.',
    bonusMult: 0,
    flatBonus: 150,
  },
  fog: {
    id: 'fog',
    name: 'HEAVY FOG',
    desc: 'Flashlight range -15%. +25% extraction payout.',
    bonusMult: 0.25,
    flatBonus: 0,
  },
};

export function pickShiftContract(sector, rng = Math.random) {
  if (sector <= 1) return SHIFT_CONTRACTS.standard;
  const pool = [SHIFT_CONTRACTS.blackout, SHIFT_CONTRACTS.silent, SHIFT_CONTRACTS.fog];
  return pool[Math.floor(rng() * pool.length)];
}

export function getSectorConfig(sector, isDaily = false, rng = Math.random, options = {}) {
  if (sector === 0) {
    return {
      sector: 0,
      isDaily: false,
      isTutorial: true,
      biome: getBiomeForSector(0),
      contract: SHIFT_CONTRACTS.standard,
      quota: 140,
      stalkers: 1,
      watchers: 0,
      husks: 0,
      lurkers: 0,
      wardens: 0,
      isBossSector: false,
      lootTargetTotal: 140,
      extractDuration: 6,
      gridW: 28,
      gridH: 22,
      roomMin: 8,
      roomMax: 10,
      threatTier: 1,
      aiSpeedMult: 1.0,
      hearingMult: 1.0,
      searchDurationMult: 1.0,
      doorBashMult: 1.0,
      requiredPylons: 1,
      directives: [],
      deepFloor: 1,
    };
  }

  const s = Math.max(1, sector);
  const threatTier = isDaily
    ? 1
    : Math.max(1, Math.min(THREAT_TIER_DEFS.length, Math.floor(Number(options.threatTier) || 1)));
  const tierDef = getThreatTierDef(threatTier);
  const directives = isDaily ? [] : sanitizeDirectives(options.directives || []);
  const dirMods = computeDirectiveModifiers(directives);
  const deepFloor = Math.max(1, Math.floor(Number(options.deepFloor) || 1));

  const quota = Math.round((180 + (s - 1) * 115) * (1 + (threatTier - 1) * 0.12));
  const isBossSector = s >= 4 && s % 4 === 0;
  const extraT = tierDef.extraMonsters || 0;
  const stalkers = (s === 1 ? 1 : Math.min(4, 1 + Math.floor(s / 2))) + (extraT >= 1 ? 1 : 0) + (dirMods.extraStalkers || 0);
  const watchers = (s === 1 ? 1 : Math.min(3, 1 + Math.floor((s - 1) / 2))) + (extraT >= 2 ? 1 : 0);
  const husks = (s >= 2 ? Math.min(2, Math.floor(s / 2)) : 0) + (extraT >= 3 ? 1 : 0);
  const lurkers = s >= 3 ? Math.min(2, Math.floor((s - 1) / 2)) : 0;
  const wardens = isBossSector ? 1 : 0;
  const contract = pickShiftContract(isDaily ? Math.max(2, s) : s, rng);

  return {
    sector: s,
    isDaily: Boolean(isDaily),
    isTutorial: false,
    isBossSector,
    biome: getBiomeForSector(s),
    contract,
    quota,
    stalkers,
    watchers,
    husks,
    lurkers,
    wardens,
    // Spawn enough loot so daring players can push to 150%-200% Over-Quota tiers!
    lootTargetTotal: Math.round(quota * 2.05),
    extractDuration: Math.min(15, 9 + s + (threatTier - 1)),
    gridW: tierDef.gridW,
    gridH: tierDef.gridH,
    roomMin: tierDef.roomMin,
    roomMax: tierDef.roomMax,
    threatTier,
    aiSpeedMult: tierDef.aiSpeedMult * dirMods.monsterSpeedMult,
    hearingMult: tierDef.hearingMult * dirMods.hearingMult,
    searchDurationMult: tierDef.searchDurationMult,
    doorBashMult: tierDef.doorBashMult,
    requiredPylons: isBossSector ? tierDef.requiredPylons : 1,
    directives,
    deepFloor,
  };
}
