import {
  DAILY_QUEST_POOL,
  createDailyMissionState,
  syncDailyMissionState,
} from './dailyQuests.js';
import {
  CONTRACT_BY_ID,
  INSURANCE_COST,
  MARKET_REROLL_COST,
  createBlackMarketState,
  evaluateHighStakesContract,
  getBlackMarketOffers,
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

const SAVE_KEY = 'blackout_shift_save_v2';
const LEGACY_SAVE_KEY = 'blackout_shift_save_v1';
const MIDRUN_KEY = 'blackout_shift_midrun_v1';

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
 * - Tiers 1-2: Credits ($) only (accessible early)
 * - Tier 3: Credits ($) + Requires Sector 02 Cleared
 * - Tier 4 (Masterwork): Credits ($) + Relic Cores (◆) + Requires Sector 04 Cleared
 * - Tier 5 (Apex): Credits ($) + Relic Cores (◆) + Requires Sector 06 Cleared
 */
export const UPGRADE_DEFS = [
  {
    id: 'lens',
    name: 'Tungsten Lens',
    maxLevel: 5,
    costs: [420, 920, 1750, 2900, 4600],
    coreCosts: [0, 0, 0, 3, 7],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: 'Wider, longer flashlight beam and slower battery drain.',
  },
  {
    id: 'boots',
    name: 'Muffled Soles',
    maxLevel: 5,
    costs: [380, 840, 1620, 2700, 4250],
    coreCosts: [0, 0, 0, 3, 6],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: 'Smaller noise ripples, faster crouch, and lower Sneak stamina drain.',
  },
  {
    id: 'exo',
    name: 'Rig Exoskeleton',
    maxLevel: 5,
    costs: [460, 980, 1880, 3100, 4900],
    coreCosts: [0, 0, 0, 4, 8],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: 'Reduces heavy-loot slowdown and boosts max stamina & recovery.',
  },
  {
    id: 'belt',
    name: 'Tactical Rig Belt',
    maxLevel: 5,
    costs: [360, 780, 1540, 2600, 4100],
    coreCosts: [0, 0, 0, 3, 6],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: '+1 Tactical Belt slot per level (3 → 8 total gadgets packed per shift).',
  },
  {
    id: 'decoys',
    name: 'Bolt Bandolier',
    maxLevel: 5,
    costs: [340, 760, 1480, 2450, 3900],
    coreCosts: [0, 0, 0, 3, 6],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: '+1 starting Decoy Bolt per level (base 2) to lure Stalkers.',
  },
  {
    id: 'sonar',
    name: 'Tactical Sonar',
    maxLevel: 5,
    costs: [480, 1020, 1940, 3200, 5000],
    coreCosts: [0, 0, 0, 4, 8],
    reqClearedSector: [0, 0, 2, 4, 6],
    desc: 'Longer-range Sonar Ping and faster cooldown (24s → 9s).',
  },
];

export const CONSUMABLE_DEFS = [
  {
    id: 'flare',
    key: '1',
    name: 'Flare Stick',
    cost: 95,
    maxCarry: 3,
    desc: 'Drops a glowing floor flare (18s) that lights rooms and freezes Husks.',
  },
  {
    id: 'emp',
    key: '2',
    name: 'EMP Charge',
    cost: 150,
    maxCarry: 3,
    desc: 'Stuns all nearby monsters within 220px for 4.5 seconds.',
  },
  {
    id: 'cell',
    key: '3',
    name: 'Spare Cell',
    cost: 80,
    maxCarry: 3,
    desc: 'Restores +65% flashlight battery instantly anytime.',
  },
  {
    id: 'adrenaline',
    key: '4',
    name: 'Adrenaline Shot',
    cost: 115,
    maxCarry: 3,
    desc: 'Grants 6s infinite stamina (free Run & Sneak) and +25% speed.',
  },
  {
    id: 'sensor',
    key: '5',
    name: 'Motion Sensor',
    cost: 100,
    maxCarry: 3,
    desc: 'Drops a corridor radar beacon that pings monsters entering 120px.',
  },
  {
    id: 'smoke',
    key: '6',
    name: 'Smoke Canister',
    cost: 110,
    maxCarry: 3,
    desc: 'Deploys a 9s smoke screen that breaks Watcher sight & Husk aggro.',
  },
];

/**
 * Specialist Operators now require BOTH Credits ($) AND Relic Cores (◆)
 * plus a Sector Clearance unlock gate (no bypassing Core progression with cash farming).
 */
export const SUIT_DEFS = [
  {
    id: 'scavenger',
    codename: 'VEX',
    gender: 'MALE',
    name: 'Standard Scavenger',
    role: 'BALANCED SURVIVOR',
    cost: 0,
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
    cost: 1100,
    coreCost: 4,
    reqClearedSector: 1,
    accent: '#fb923c',
    stats: { speed: 3, stealth: 3, shield: 3, battery: 4 },
    perk: '2x Fast Hack/Disarm (+$65) + Sensor',
    desc: '2x faster CCTV hacks, breakers & trap disarms (+$65 scrap), starts with +1 Motion Sensor.',
  },
  {
    id: 'hazmat',
    codename: 'DR. SATO',
    gender: 'MALE',
    name: 'Hazmat Bio-Tech',
    role: 'REACTOR SPECIALIST',
    cost: 1850,
    coreCost: 8,
    reqClearedSector: 2,
    accent: '#34d399',
    stats: { speed: 3, stealth: 3, shield: 3, battery: 5 },
    perk: 'Shock Immune + 25% Beam + Cell',
    desc: 'Insulated suit: immune to Bio-Reactor shock drain, +25% beam life & +1 Spare Cell.',
  },
  {
    id: 'ghost',
    codename: 'NYX',
    gender: 'FEMALE',
    name: 'Phantom Recon',
    role: 'SHADOW STEALTH',
    cost: 2900,
    coreCost: 14,
    reqClearedSector: 4,
    accent: '#38bdf8',
    stats: { speed: 4, stealth: 5, shield: 2, battery: 4 },
    perk: '-28% Noise • -30% Sneak Drain + Smoke',
    desc: 'Acoustic weave: -28% noise ripples, -30% Sneak stamina drain, +20% crouch speed & +1 Smoke.',
  },
  {
    id: 'specops',
    codename: 'CMDR. KANE',
    gender: 'MALE',
    name: 'Apex Spec-Ops',
    role: 'ELITE EXTRACTOR',
    cost: 4400,
    coreCost: 22,
    reqClearedSector: 6,
    accent: '#f43f5e',
    stats: { speed: 5, stealth: 4, shield: 4, battery: 4 },
    perk: '+Sprint Speed + 2 Bolts + EMP',
    desc: 'Heavy assault rig: +10% sprint speed, +2 extra Decoy Bolts & starts with +1 EMP Charge.',
  },
];

// Credit-only supply crates with automatic 20% discount pro-rated to fit remaining Tactical Belt slots.
export const BUNDLE_DEFS = [
  {
    id: 'tactical_crate',
    name: 'Tactical Extraction Crate',
    discountRate: 0.2,
    saveText: '20% OFF',
    items: { flare: 1, emp: 1, cell: 1 },
    desc: '1x Flare Stick + 1x EMP Charge + 1x Spare Cell. Auto-prorated to your open Belt slots.',
  },
  {
    id: 'stealth_crate',
    name: 'Phantom Stealth Crate',
    discountRate: 0.2,
    saveText: '20% OFF',
    items: { smoke: 1, sensor: 1, adrenaline: 1 },
    desc: '1x Smoke Canister + 1x Motion Sensor + 1x Adrenaline. Auto-prorated to open Belt slots.',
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
  return BASE_BELT_CAPACITY + lvl;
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
    threatSpeedMult: 1.0,
    growlRateMult: 1.0,
  };
}

export function getUpgradeRequirement(def, currentLevel) {
  if (!def || currentLevel >= def.maxLevel) return null;
  return {
    cost: def.costs[currentLevel],
    coreCost: def.coreCosts?.[currentLevel] || 0,
    reqClearedSector: def.reqClearedSector?.[currentLevel] || 0,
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
  relicCores: 0,
  bestSector: 1,
  totalExtracts: 0,
  streak: 0,
  bestStreak: 0,
  tutorialDone: false,
  rigInsured: false,
  activeBountyContract: null,
  blackMarket: createBlackMarketState(0),
  equippedSuit: 'scavenger',
  ownedSuits: {
    scavenger: true,
    medic: true,
    engineer: false,
    hazmat: false,
    ghost: false,
    specops: false,
  },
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
  inventory: {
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

  const missions = syncDailyMissionState(parsed.missions, dateKey);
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

  return {
    bankedCash:
      parsed.bankedCash !== undefined
        ? safeNonNegInt(parsed.bankedCash, DEFAULT_SAVE.bankedCash)
        : DEFAULT_SAVE.bankedCash,
    relicCores:
      parsed.relicCores !== undefined
        ? safeNonNegInt(parsed.relicCores, DEFAULT_SAVE.relicCores, 99999)
        : DEFAULT_SAVE.relicCores,
    bestSector: best,
    totalExtracts: safeNonNegInt(parsed.totalExtracts, 0, 999999),
    streak,
    bestStreak,
    tutorialDone: Boolean(parsed.tutorialDone),
    rigInsured: Boolean(parsed.rigInsured),
    activeBountyContract,
    blackMarket,
    equippedSuit,
    ownedSuits,
    clearedSectors: cleared,
    readStory: safeBoolMap(parsed.readStory, VALID_STORY_IDS),
    operatorXp,
    sectorStars,
    achievements: safeBoolMap(parsed.achievements, VALID_ACH_IDS),
    bestiary,
    stats: {
      trapsDisarmed: safeNonNegInt(parsed.stats?.trapsDisarmed, 0, 999999),
      terminalsHacked: safeNonNegInt(parsed.stats?.terminalsHacked, 0, 999999),
      vaultsOpened: safeNonNegInt(parsed.stats?.vaultsOpened, 0, 999999),
      closeCalls: safeNonNegInt(parsed.stats?.closeCalls, 0, 999999),
      objectivesCompleted: safeNonNegInt(parsed.stats?.objectivesCompleted, 0, 999999),
      secretsFound: safeNonNegInt(parsed.stats?.secretsFound, 0, 999999),
      bossPylonsUsed: safeNonNegInt(parsed.stats?.bossPylonsUsed, 0, 999999),
    },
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
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < req.cost) {
    return { ok: false, reason: 'insufficient_funds', cost: req.cost, shortfall: req.cost - cash };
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
  if (req.coreCost > 0) save.relicCores = cores - req.coreCost;
  save.upgrades[def.id] = lvl + 1;
  return { ok: true, def, newLevel: lvl + 1, cost: req.cost, coreCost: req.coreCost };
}

export function tryPurchaseConsumable(save, consumableId) {
  const def = CONSUMABLE_DEFS.find((c) => c.id === consumableId);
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
  const def = CONSUMABLE_DEFS.find((c) => c.id === consumableId);
  if (!def || !save || !save.inventory) return { ok: false, reason: 'invalid' };
  const count = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (count <= 0) return { ok: false, reason: 'empty' };
  const refund = Math.round(def.cost * 0.5);
  save.inventory[def.id] = count - 1;
  save.bankedCash = safeNonNegInt(save.bankedCash, 0) + refund;
  return { ok: true, def, count: count - 1, refund };
}

/**
 * Specialist Operators require Sector Clearance + BOTH Credits ($) AND Relic Cores (◆).
 */
export function tryPurchaseSuit(save, suitId) {
  const def = SUIT_DEFS.find((s) => s.id === suitId);
  if (!def || !save || !save.ownedSuits) return { ok: false, reason: 'invalid' };
  if (save.ownedSuits[def.id]) return { ok: false, reason: 'already_owned' };
  if ((def.reqClearedSector || 0) > 0 && !hasClearedSector(save, def.reqClearedSector)) {
    return { ok: false, reason: 'sector_locked', reqClearedSector: def.reqClearedSector };
  }
  const cash = safeNonNegInt(save.bankedCash, 0);
  const cores = safeNonNegInt(save.relicCores, 0, 99999);
  const cashCost = def.cost || 0;
  const coreCost = def.coreCost || 0;
  if (cash < cashCost) {
    return { ok: false, reason: 'insufficient_funds', cost: cashCost, shortfall: cashCost - cash };
  }
  if (cores < coreCost) {
    return { ok: false, reason: 'insufficient_cores', coreCost, shortfall: coreCost - cores };
  }
  save.bankedCash = cash - cashCost;
  save.relicCores = cores - coreCost;
  save.ownedSuits[def.id] = true;
  save.equippedSuit = def.id;
  return { ok: true, def, spentCash: cashCost, spentCores: coreCost };
}

/**
 * Computes exact pro-rated bundle contents & price based on both per-item maxCarry
 * and remaining Tactical Belt capacity—never charging for items that cannot fit!
 */
export function getBundleQuote(save, bundleId) {
  const b = BUNDLE_DEFS.find((x) => x.id === bundleId);
  if (!b || !save || !save.inventory) return null;
  let beltLeft = getBeltRemaining(save);
  const fittingItems = [];
  let retailTotal = 0;
  let anyItemRoom = false;

  for (const [id, qty] of Object.entries(b.items)) {
    const cdef = CONSUMABLE_DEFS.find((c) => c.id === id);
    if (!cdef) continue;
    const cur = safeNonNegInt(save.inventory[id], 0, cdef.maxCarry);
    const room = Math.max(0, cdef.maxCarry - cur);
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
    fittingItems.length > 0 ? 'ok' : !anyItemRoom ? 'full' : 'belt_full';

  return {
    bundle: b,
    fittingItems,
    totalCount: fittingItems.reduce((acc, it) => acc + it.qty, 0),
    retailTotal,
    cost: finalCost,
    savings,
    isPartial: fittingItems.length > 0 && fittingItems.length < Object.keys(b.items).length,
    reason,
  };
}

export function tryPurchaseBundle(save, bundleId) {
  const quote = getBundleQuote(save, bundleId);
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
  for (const it of quote.fittingItems) {
    const cdef = CONSUMABLE_DEFS.find((c) => c.id === it.id);
    const cap = cdef ? cdef.maxCarry : 3;
    save.inventory[it.id] = Math.min(cap, safeNonNegInt(save.inventory[it.id], 0, cap) + it.qty);
  }
  return {
    ok: true,
    bundle: quote.bundle,
    currency: 'cash',
    cost: quote.cost,
    granted: quote.fittingItems,
  };
}

export function tryPurchaseBlackMarketGear(save) {
  if (!save || !save.inventory) return { ok: false, reason: 'invalid' };
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket);
  const { contraband } = getBlackMarketOffers(save.blackMarket);
  if (contraband.sold) return { ok: false, reason: 'sold_out' };
  const def = CONSUMABLE_DEFS.find((c) => c.id === contraband.itemId);
  if (!def) return { ok: false, reason: 'invalid' };
  const cur = safeNonNegInt(save.inventory[def.id], 0, def.maxCarry);
  if (cur >= def.maxCarry) return { ok: false, reason: 'full' };
  if (getBeltRemaining(save) <= 0) return { ok: false, reason: 'belt_full' };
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
  save.inventory[def.id] = cur + 1;
  save.blackMarket.gearSold = true;
  return { ok: true, item: contraband, cost: contraband.cost };
}

export function tryPurchaseInsurance(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  if (save.rigInsured) return { ok: false, reason: 'already_insured' };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < INSURANCE_COST) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: INSURANCE_COST,
      shortfall: INSURANCE_COST - cash,
    };
  }
  save.bankedCash = cash - INSURANCE_COST;
  save.rigInsured = true;
  return { ok: true, cost: INSURANCE_COST };
}

export function tryAcceptBountyContract(save) {
  if (!save) return { ok: false, reason: 'invalid' };
  save.blackMarket = sanitizeBlackMarketState(save.blackMarket);
  if (save.activeBountyContract) return { ok: false, reason: 'already_active' };
  const { bountyContract } = getBlackMarketOffers(save.blackMarket);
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
  if (save.blackMarket.rerolled) return { ok: false, reason: 'already_rerolled' };
  const cash = safeNonNegInt(save.bankedCash, 0);
  if (cash < MARKET_REROLL_COST) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      cost: MARKET_REROLL_COST,
      shortfall: MARKET_REROLL_COST - cash,
    };
  }
  save.bankedCash = cash - MARKET_REROLL_COST;
  const nextMarket = createBlackMarketState(save.blackMarket.rotation + 1, save.blackMarket.dateKey);
  nextMarket.rerolled = true;
  save.blackMarket = nextMarket;
  return { ok: true, cost: MARKET_REROLL_COST, blackMarket: nextMarket };
}

export function advanceBlackMarketAfterShift(save, dateKey = undefined) {
  if (!save) return null;
  const cur = sanitizeBlackMarketState(save.blackMarket, dateKey);
  const next = createBlackMarketState(cur.rotation + 1, dateKey || cur.dateKey);
  save.blackMarket = next;
  return next;
}

/**
 * Applies death stakes to Tactical Belt inventory & active high-stakes wager:
 * - If Rig Insurance is active, protects all belt gear and consumes the policy.
 * - Otherwise, drops uninsured consumables carried on the shift.
 * - Any active High-Stakes Bounty Contract is forfeited on KIA.
 */
export function resolveDeathLoadoutStakes(save, isTutorial = false) {
  if (!save || isTutorial) {
    return { insuredSaved: false, lostCount: 0, wagerForfeited: null };
  }
  const wagerForfeited = save.activeBountyContract
    ? CONTRACT_BY_ID[save.activeBountyContract] || null
    : null;
  save.activeBountyContract = null;

  const carried = getBeltUsed(save);
  if (save.rigInsured) {
    save.rigInsured = false;
    return { insuredSaved: true, lostCount: 0, preservedCount: carried, wagerForfeited };
  }

  let lostCount = 0;
  for (const def of CONSUMABLE_DEFS) {
    const cur = safeNonNegInt(save.inventory?.[def.id], 0, def.maxCarry);
    if (cur > 0) {
      lostCount += cur;
      save.inventory[def.id] = 0;
    }
  }
  return { insuredSaved: false, lostCount, preservedCount: 0, wagerForfeited };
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
}) {
  const safeBag = Math.max(0, Math.floor(Number(baseBag) || 0));
  const cfg = sectorConfig || { sector: 1, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard };
  const prevSector = Math.max(0, Math.floor(Number(cfg.sector) || 0));
  const contract = cfg.contract || SHIFT_CONTRACTS.standard;

  const surplus = Math.max(0, safeBag - (cfg.quota || 0));
  const overQuota = getOverQuotaTier(safeBag, cfg.quota || 180);
  // Push-Your-Luck Over-Quota replaces weak flat 15% with tiered risk-reward payouts!
  const surplusBonus =
    overQuota.tier >= 2
      ? Math.round(safeBag * overQuota.bonusMult)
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
  const bossBounty = cfg.isBossSector
    ? BOSS_WARDEN_BOUNTY + (bossLockdownBroken ? 100 : 0)
    : 0;
  const objectiveBonus = objectiveCompleted ? Math.max(0, Math.floor(Number(objectiveRewardCash) || 0)) : 0;
  const rareBonus = Math.max(0, Math.floor(Number(rareEncounterBounty) || 0));

  const wagerResult = evaluateHighStakesContract(activeBountyContract, {
    extracted: true,
    stalkerAlerts,
    overQuotaTier: overQuota.tier,
    hp,
    maxHp,
    usedVault,
    objectiveCompleted,
  });
  const wagerBonusCash = wagerResult.cashWon || 0;
  const wagerBonusCores = wagerResult.coresWon || 0;

  const totalCash =
    safeBag +
    surplusBonus +
    contractBonus +
    streakBonus +
    closeCallBonus +
    bossBounty +
    objectiveBonus +
    rareBonus +
    wagerBonusCash;

  let earnedStars = 1;
  if (prevSector > 0) {
    if (stalkerAlerts === 0 || overQuota.tier >= 2 || objectiveCompleted) earnedStars += 1;
    if (usedVault || hp >= maxHp) earnedStars += 1;
  }

  // Tightened Core Faucet: Relic Cores are earned ONLY from Vaults, Bosses, Objectives, Over-Quota Tiers, or Wagers!
  const coresEarned =
    prevSector > 0
      ? (usedVault ? 1 : 0) +
        (cfg.isBossSector ? (bossLockdownBroken ? 2 : 1) : 0) +
        (objectiveCompleted ? Math.max(0, Math.floor(Number(objectiveRewardCores) || 0)) : 0) +
        overQuota.bonusCores +
        wagerBonusCores
      : 0;

  const xpGain =
    prevSector === 0
      ? 25
      : 35 +
        prevSector * 12 +
        earnedStars * 10 +
        (overQuota.tier >= 2 ? overQuota.tier * 12 : 0) +
        (bossBounty > 0 ? 45 : 0) +
        (objectiveCompleted ? 25 : 0) +
        (rareBonus > 0 ? 20 : 0);

  return {
    baseBag: safeBag,
    surplus,
    surplusBonus,
    overQuotaTier: overQuota.tier,
    overQuotaLabel: overQuota.label,
    overQuotaCores: overQuota.bonusCores,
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
    wagerBonusCores,
    totalCash,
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
  return {
    suitId: suit,
    opLevel,
    beltCapacity: getBeltCapacity(save),
    maxHp: isMedic ? 3 : 2,
    shockImmune: isHazmat,
    channelSpeedMult: isEngineer ? 2.0 + lvBonus * 0.08 : 1.0 + lvBonus * 0.05,
    trapScrapBonus: isEngineer ? 65 + lvBonus * 6 : 45 + lvBonus * 4,
    bonusItem: bonusMap[suit] || null,
    beamRange: Math.round((295 + (u.lens || 0) * 36) * (1 + lvBonus * 0.02)),
    beamHalfAngle: 0.44 + (u.lens || 0) * 0.042,
    batteryDrainRate: Math.max(0.58, (1.65 - (u.lens || 0) * 0.18) * (isHazmat ? 0.75 : 1) * drainMult),
    noiseScale: Math.max(0.38, (1 - (u.boots || 0) * 0.09) * (isGhost ? 0.72 : isSpecops ? 0.88 : 1) * noiseLvMult),
    crouchSpeed: Math.round((98 + (u.boots || 0) * 8) * (isGhost ? 1.2 : 1) * spdMult),
    crouchDrainRate: Math.max(6.2, 14.5 * (1 - (u.boots || 0) * 0.11) * (isGhost ? 0.70 : 1)),
    walkSpeed: Math.round((isGhost ? 166 : 160) * spdMult),
    sprintSpeed: Math.round((244 + (u.exo || 0) * 8) * (isSpecops ? 1.1 : 1) * spdMult),
    maxStamina: 100 + (u.exo || 0) * 18 + (isMedic ? 15 : 0) + lvBonus * 4,
    staminaRegen: 24 + (u.exo || 0) * 4 + (isMedic ? 6 : 0) + lvBonus * 1.2,
    weightPenaltyScale: Math.max(0.36, (1 - (u.exo || 0) * 0.13) * (isScavenger ? 0.88 : 1)),
    startingDecoys: 2 + (u.decoys || 0) + (isSpecops ? 2 : 0),
    sonarRange: 680 + (u.sonar || 0) * 95 + (isEngineer ? 80 : 0) + lvBonus * 20,
    sonarCooldown: Math.max(9, 24 - (u.sonar || 0) * 3 - Math.floor(lvBonus * 0.5)),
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

export function getSectorConfig(sector, isDaily = false, rng = Math.random) {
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
    };
  }

  const s = Math.max(1, sector);
  const quota = 180 + (s - 1) * 115;
  const isBossSector = s >= 4 && s % 4 === 0;
  const stalkers = s === 1 ? 1 : Math.min(4, 1 + Math.floor(s / 2));
  const watchers = s === 1 ? 1 : Math.min(3, 1 + Math.floor((s - 1) / 2));
  const husks = s >= 2 ? Math.min(2, Math.floor(s / 2)) : 0;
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
    extractDuration: Math.min(13, 9 + s),
  };
}
