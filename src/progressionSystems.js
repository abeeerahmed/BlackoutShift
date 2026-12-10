// Long-term progression & economy systems:
// - Threat / Ascension Tiers (I-V) with map scaling & AI multipliers
// - Stackable Hazard Directives (opt-in risk modifiers)
// - Operator Talent Trees (6 operators x 3 tiers x 2 branches = 36 talents)
// - Safe Room Relic Augments (attunement & 1-2 equipped slots)
// - Mk.II Field Gadget Blueprints (permanent Scrap-crafted upgrades)
// - Multi-Floor Deep Shift Push-Your-Luck Chain engine

export const TALENT_RESPEC_SCRAP_COST = 25;
export const STASH_MAX_PER_ITEM = 12;

export const THREAT_TIER_DEFS = [
  {
    tier: 1,
    code: 'TIER I',
    name: 'STANDARD BLACKOUT',
    gridW: 28,
    gridH: 22,
    roomMin: 8,
    roomMax: 10,
    aiSpeedMult: 1.0,
    hearingMult: 1.0,
    searchDurationMult: 1.0,
    doorBashMult: 1.0,
    extraMonsters: 0,
    requiredPylons: 1,
    cashMult: 1.0,
    scrapMult: 1.0,
    coreBonus: 0,
    allowsEarlyCores: false,
    unlockReqSector: 0,
    unlockCash: 0,
    unlockScrap: 0,
    unlockCores: 0,
    summary: '28x22 sectors • Baseline hostiles • Repeatable Cores from S03+ & Bosses',
  },
  {
    tier: 2,
    code: 'TIER II',
    name: 'ELEVATED CONTAINMENT',
    gridW: 32,
    gridH: 26,
    roomMin: 11,
    roomMax: 13,
    aiSpeedMult: 1.08,
    hearingMult: 1.12,
    searchDurationMult: 1.18,
    doorBashMult: 1.15,
    extraMonsters: 1,
    requiredPylons: 1,
    cashMult: 1.35,
    scrapMult: 1.3,
    coreBonus: 1,
    allowsEarlyCores: true,
    unlockReqSector: 6,
    unlockCash: 1800,
    unlockScrap: 75,
    unlockCores: 6,
    summary: '32x26 sectors • +1 Hostile • +35% $, +30% ⚙, +1◆ • Unlocks 2nd Relic Slot',
  },
  {
    tier: 3,
    code: 'TIER III',
    name: 'CODE CRIMSON',
    gridW: 32,
    gridH: 26,
    roomMin: 12,
    roomMax: 14,
    aiSpeedMult: 1.15,
    hearingMult: 1.22,
    searchDurationMult: 1.3,
    doorBashMult: 1.28,
    extraMonsters: 2,
    requiredPylons: 2,
    cashMult: 1.75,
    scrapMult: 1.65,
    coreBonus: 2,
    allowsEarlyCores: true,
    unlockReqSector: 6,
    unlockCash: 3600,
    unlockScrap: 160,
    unlockCores: 14,
    summary: '32x26 sectors • +2 Hostiles • Warden requires 2 Pylons • +75% $, +65% ⚙, +2◆',
  },
  {
    tier: 4,
    code: 'TIER IV',
    name: 'SITE-09 LOCKDOWN',
    gridW: 36,
    gridH: 28,
    roomMin: 13,
    roomMax: 16,
    aiSpeedMult: 1.22,
    hearingMult: 1.32,
    searchDurationMult: 1.45,
    doorBashMult: 1.4,
    extraMonsters: 2,
    requiredPylons: 2,
    cashMult: 2.25,
    scrapMult: 2.0,
    coreBonus: 3,
    allowsEarlyCores: true,
    unlockReqSector: 6,
    unlockCash: 6200,
    unlockScrap: 280,
    unlockCores: 24,
    summary: '36x28 mega-sectors • Relentless AI • 2 Boss Pylons • +125% $, 2x ⚙, +3◆',
  },
  {
    tier: 5,
    code: 'TIER V',
    name: 'OMEGA EXTINCTION',
    gridW: 36,
    gridH: 28,
    roomMin: 14,
    roomMax: 16,
    aiSpeedMult: 1.3,
    hearingMult: 1.42,
    searchDurationMult: 1.6,
    doorBashMult: 1.55,
    extraMonsters: 3,
    requiredPylons: 2,
    cashMult: 2.85,
    scrapMult: 2.5,
    coreBonus: 4,
    allowsEarlyCores: true,
    unlockReqSector: 6,
    unlockCash: 9500,
    unlockScrap: 440,
    unlockCores: 38,
    summary: '36x28 nightmare facilities • +3 Hostiles • +185% $, 2.5x ⚙, +4◆ per extract',
  },
];

export function getThreatTierDef(tier = 1) {
  const idx = Math.max(1, Math.min(THREAT_TIER_DEFS.length, Math.floor(Number(tier) || 1))) - 1;
  return THREAT_TIER_DEFS[idx];
}

export function getMaxEquippedRelics(threatTierUnlocked = 1) {
  return (Number(threatTierUnlocked) || 1) >= 2 ? 2 : 1;
}

export const HAZARD_DIRECTIVE_DEFS = [
  {
    id: 'blackout_grid',
    name: 'GRID BLACKOUT',
    tag: 'DARK',
    cashBonusPct: 20,
    scrapBonusPct: 10,
    bonusCores: 0,
    desc: 'All ceiling emergency lamps dead. +20% Credits & +10% Scrap.',
  },
  {
    id: 'hyper_acoustics',
    name: 'ECHO CHAMBER',
    tag: 'NOISE',
    cashBonusPct: 25,
    scrapBonusPct: 15,
    bonusCores: 0,
    desc: 'Hostiles hear footsteps +28% farther. +25% Credits & +15% Scrap.',
  },
  {
    id: 'power_drain',
    name: 'PARASITIC DRAIN',
    tag: 'CELL',
    cashBonusPct: 25,
    scrapBonusPct: 20,
    bonusCores: 0,
    desc: 'Flashlight drains 35% faster across the floor. +25% Credits & +20% Scrap.',
  },
  {
    id: 'radar_jam',
    name: 'RADAR SCRAMBLER',
    tag: 'JAM',
    cashBonusPct: 30,
    scrapBonusPct: 20,
    bonusCores: 1,
    desc: 'Proximity radar jammed (only Sonar & CCTV ping hostiles). +30% $, +20% ⚙, +1◆ (S03+/T2+).',
  },
  {
    id: 'apex_hunts',
    name: 'APEX SWARM',
    tag: 'APEX',
    cashBonusPct: 35,
    scrapBonusPct: 30,
    bonusCores: 1,
    desc: '+1 extra Stalker & hostiles move 10% faster. +35% $, +30% ⚙, +1◆ (S03+/T2+).',
  },
];

export const VALID_DIRECTIVE_IDS = new Set(HAZARD_DIRECTIVE_DEFS.map((d) => d.id));

export function sanitizeDirectives(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    if (typeof id === 'string' && VALID_DIRECTIVE_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function computeDirectiveModifiers(directiveIds = []) {
  const active = sanitizeDirectives(directiveIds);
  const set = new Set(active);
  let cashBonusPct = 0;
  let scrapBonusPct = 0;
  let bonusCores = 0;
  for (const def of HAZARD_DIRECTIVE_DEFS) {
    if (set.has(def.id)) {
      cashBonusPct += def.cashBonusPct;
      scrapBonusPct += def.scrapBonusPct;
      bonusCores += def.bonusCores;
    }
  }
  return {
    active,
    count: active.length,
    cashMult: 1 + cashBonusPct / 100,
    scrapMult: 1 + scrapBonusPct / 100,
    cashBonusPct,
    scrapBonusPct,
    bonusCores,
    blackoutGrid: set.has('blackout_grid'),
    hearingMult: set.has('hyper_acoustics') ? 1.28 : 1.0,
    batteryDrainMult: set.has('power_drain') ? 1.35 : 1.0,
    radarJammed: set.has('radar_jam'),
    extraStalkers: set.has('apex_hunts') ? 1 : 0,
    monsterSpeedMult: set.has('apex_hunts') ? 1.1 : 1.0,
  };
}

/**
 * 6 Operators x 3 Milestones (Lv.2, Lv.5, Lv.8) x 2 mutually exclusive branches (a vs b).
 */
export const OPERATOR_TALENT_TREES = {
  scavenger: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'scav_1a', name: 'Reinforced Pack', desc: '-15% heavy-loot slowdown when hauling.', mods: { weightPenaltyMult: 0.85 } },
      b: { id: 'scav_1b', name: 'Magnesium Flares', desc: 'Flares burn +6s longer & +30px radius.', mods: { flareDurationBonus: 6, flareRadiusBonus: 30 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'scav_2a', name: 'Salvage Appraiser', desc: '+15% Salvage Scrap earned from runs & disarms.', mods: { scrapGainMult: 1.15 } },
      b: { id: 'scav_2b', name: 'Tunnel Runner', desc: '+14px/s walk & sprint speed while carrying < 50% load.', mods: { walkSpeedBonus: 12, sprintSpeedBonus: 14 } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'scav_3a', name: 'Double Flare Rig', desc: 'Start every shift with +2 free Flares instead of 1.', mods: { extraShiftBonusQty: 1 } },
      b: { id: 'scav_3b', name: 'Over-Quota Greed', desc: '+18% bonus Credits on 150%+ Over-Quota extractions.', mods: { overQuotaCashBonus: 0.18 } },
    },
  ],
  medic: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'med_1a', name: 'Trauma Stim', desc: '+22 max stamina and +6/s stamina recovery.', mods: { maxStaminaBonus: 22, staminaRegenBonus: 6 } },
      b: { id: 'med_1b', name: 'Reactive Plates', desc: 'Rig Shield blast stuns attackers +1.2s longer.', mods: { shieldStunBonus: 1.2 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'med_2a', name: 'Adrenaline Reserve', desc: 'Start every shift with +1 free Adrenaline Shot.', mods: { bonusItemOverride: 'adrenaline' } },
      b: { id: 'med_2b', name: 'Field Triage', desc: 'Deep Shift descents restore +2 Rig Shields & +50% Battery.', mods: { deepShiftFullShield: true } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'med_3a', name: 'Juggernaut Shell', desc: '+1 additional Rig Shield plate (RIG 4/4 max!).', mods: { maxHpBonus: 1 } },
      b: { id: 'med_3b', name: 'Combat Cardio', desc: 'Adrenaline lasts +3s & triggers 3s boost on shield break.', mods: { adrenalineDurationBonus: 3 } },
    },
  ],
  engineer: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'eng_1a', name: 'Scrap Stripping', desc: '+45$ & +6⚙ extra Salvage Scrap per trap disarm.', mods: { trapScrapBonusAdd: 45, trapSalvageScrapAdd: 6 } },
      b: { id: 'eng_1b', name: 'Long-Wave Radar', desc: 'Motion Sensors last +20s & ping +45px farther.', mods: { sensorDurationBonus: 20, sensorRadiusBonus: 45 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'eng_2a', name: 'Overclocked Bypass', desc: '+35% faster hacking, breakers, vaults & pylon arms.', mods: { channelSpeedMultAdd: 0.35 } },
      b: { id: 'eng_2b', name: 'Arc Capacitor', desc: 'EMP Charges stun +1.2s longer & +45px radius.', mods: { empDurationBonus: 1.2, empRadiusBonus: 45 } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'eng_3a', name: 'Twin Sensor Array', desc: 'Start every shift with +2 free Motion Sensors.', mods: { extraShiftBonusQty: 1 } },
      b: { id: 'eng_3b', name: 'Master Fabricator', desc: '+25% Salvage Scrap earned from all sources.', mods: { scrapGainMult: 1.25 } },
    },
  ],
  hazmat: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'haz_1a', name: 'Cryo Filaments', desc: '-18% flashlight battery drain & +40px beam reach.', mods: { batteryDrainMult: 0.82, beamRangeBonus: 40 } },
      b: { id: 'haz_1b', name: 'Lead-Lined Boots', desc: 'Zero slow in water/oil/glass puddles & -15% noise.', mods: { hazardImmune: true, noiseScaleMult: 0.85 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'haz_2a', name: 'Supercharged Cells', desc: 'Spare Cells restore 100% battery & grant 4s free beam.', mods: { cellSupercharge: true } },
      b: { id: 'haz_2b', name: 'Thermal Optics', desc: 'Sonar Ping cooldown -3s & +140px scan radius.', mods: { sonarCooldownReduction: 3, sonarRangeBonus: 140 } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'haz_3a', name: 'Dual Cell Harness', desc: 'Start every shift with +2 free Spare Cells.', mods: { extraShiftBonusQty: 1 } },
      b: { id: 'haz_3b', name: 'Reactor Siphon', desc: 'Electric puddles recharge +12% battery/sec instead of draining.', mods: { shockRecharge: true } },
    },
  ],
  ghost: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'gho_1a', name: 'Whisper Weave', desc: '-18% acoustic noise radius across all movement.', mods: { noiseScaleMult: 0.82 } },
      b: { id: 'gho_1b', name: 'Shadow Stride', desc: '+18px/s crouch speed & -25% Sneak stamina drain.', mods: { crouchSpeedBonus: 18, crouchDrainMult: 0.75 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'gho_2a', name: 'Dense Chaff Smoke', desc: 'Smoke Canisters last +4s & cover +35px radius.', mods: { smokeDurationBonus: 4, smokeRadiusBonus: 35 } },
      b: { id: 'gho_2b', name: 'Phantom Decoys', desc: '+2 starting Decoy Bolts & quieter bolt toss.', mods: { startingDecoysBonus: 2 } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'gho_3a', name: 'Zero-Trace Ghost', desc: '+22% Credits & +15% Scrap on 0-chase Ghost extractions.', mods: { ghostPayoutBonus: 0.22, scrapGainMult: 1.15 } },
      b: { id: 'gho_3b', name: 'Twin Smoke Pouches', desc: 'Start every shift with +2 free Smoke Canisters.', mods: { extraShiftBonusQty: 1 } },
    },
  ],
  specops: [
    {
      tier: 1,
      reqLevel: 2,
      a: { id: 'ops_1a', name: 'Assault Hydraulics', desc: '+18px/s sprint speed & +20 max stamina.', mods: { sprintSpeedBonus: 18, maxStaminaBonus: 20 } },
      b: { id: 'ops_1b', name: 'Tactical EMP Rig', desc: 'EMP stun +1.5s & +50px radius (shreds Warden overdrive).', mods: { empDurationBonus: 1.5, empRadiusBonus: 50 } },
    },
    {
      tier: 2,
      reqLevel: 5,
      a: { id: 'ops_2a', name: 'Breacher Loadout', desc: '+1 Tactical Belt slot & +2 starting Decoy Bolts.', mods: { beltCapacityBonus: 1, startingDecoysBonus: 2 } },
      b: { id: 'ops_2b', name: 'Apex Bounty Hunter', desc: '+30% Boss & Rare Variant bounty payouts.', mods: { bountyBonusMult: 0.3 } },
    },
    {
      tier: 3,
      reqLevel: 8,
      a: { id: 'ops_3a', name: 'Dual EMP Bandolier', desc: 'Start every shift with +2 free EMP Charges.', mods: { extraShiftBonusQty: 1 } },
      b: { id: 'ops_3b', name: 'Ballistic Exo-Plate', desc: '+1 Rig Shield plate (RIG 3/3) & -15% carry weight slow.', mods: { maxHpBonus: 1, weightPenaltyMult: 0.85 } },
    },
  ],
};

export function sanitizeOperatorTalents(raw) {
  const out = {};
  for (const suitId of Object.keys(OPERATOR_TALENT_TREES)) {
    const src = raw?.[suitId];
    const clean = {};
    if (src && typeof src === 'object' && !Array.isArray(src)) {
      for (const tierKey of ['1', '2', '3']) {
        if (src[tierKey] === 'a' || src[tierKey] === 'b') {
          clean[tierKey] = src[tierKey];
        }
      }
    }
    out[suitId] = clean;
  }
  return out;
}

export function getOperatorTalentBonuses(suitId, operatorTalents = {}, opLevel = 1) {
  const tree = OPERATOR_TALENT_TREES[suitId] || [];
  const picks = operatorTalents?.[suitId] || {};
  const out = {
    weightPenaltyMult: 1,
    flareDurationBonus: 0,
    flareRadiusBonus: 0,
    scrapGainMult: 1,
    walkSpeedBonus: 0,
    sprintSpeedBonus: 0,
    crouchSpeedBonus: 0,
    crouchDrainMult: 1,
    extraShiftBonusQty: 0,
    overQuotaCashBonus: 0,
    maxStaminaBonus: 0,
    staminaRegenBonus: 0,
    shieldStunBonus: 0,
    bonusItemOverride: null,
    deepShiftFullShield: false,
    maxHpBonus: 0,
    adrenalineDurationBonus: 0,
    trapScrapBonusAdd: 0,
    trapSalvageScrapAdd: 0,
    sensorDurationBonus: 0,
    sensorRadiusBonus: 0,
    channelSpeedMultAdd: 0,
    empDurationBonus: 0,
    empRadiusBonus: 0,
    batteryDrainMult: 1,
    beamRangeBonus: 0,
    hazardImmune: false,
    noiseScaleMult: 1,
    cellSupercharge: false,
    sonarCooldownReduction: 0,
    sonarRangeBonus: 0,
    shockRecharge: false,
    smokeDurationBonus: 0,
    smokeRadiusBonus: 0,
    startingDecoysBonus: 0,
    ghostPayoutBonus: 0,
    beltCapacityBonus: 0,
    bountyBonusMult: 0,
    selectedCount: 0,
  };

  for (const row of tree) {
    if (opLevel < row.reqLevel) continue;
    const branch = picks[String(row.tier)];
    if (branch !== 'a' && branch !== 'b') continue;
    const node = row[branch];
    if (!node?.mods) continue;
    out.selectedCount += 1;
    const m = node.mods;
    if (m.weightPenaltyMult) out.weightPenaltyMult *= m.weightPenaltyMult;
    if (m.flareDurationBonus) out.flareDurationBonus += m.flareDurationBonus;
    if (m.flareRadiusBonus) out.flareRadiusBonus += m.flareRadiusBonus;
    if (m.scrapGainMult) out.scrapGainMult *= m.scrapGainMult;
    if (m.walkSpeedBonus) out.walkSpeedBonus += m.walkSpeedBonus;
    if (m.sprintSpeedBonus) out.sprintSpeedBonus += m.sprintSpeedBonus;
    if (m.crouchSpeedBonus) out.crouchSpeedBonus += m.crouchSpeedBonus;
    if (m.crouchDrainMult) out.crouchDrainMult *= m.crouchDrainMult;
    if (m.extraShiftBonusQty) out.extraShiftBonusQty += m.extraShiftBonusQty;
    if (m.overQuotaCashBonus) out.overQuotaCashBonus += m.overQuotaCashBonus;
    if (m.maxStaminaBonus) out.maxStaminaBonus += m.maxStaminaBonus;
    if (m.staminaRegenBonus) out.staminaRegenBonus += m.staminaRegenBonus;
    if (m.shieldStunBonus) out.shieldStunBonus += m.shieldStunBonus;
    if (m.bonusItemOverride) out.bonusItemOverride = m.bonusItemOverride;
    if (m.deepShiftFullShield) out.deepShiftFullShield = true;
    if (m.maxHpBonus) out.maxHpBonus += m.maxHpBonus;
    if (m.adrenalineDurationBonus) out.adrenalineDurationBonus += m.adrenalineDurationBonus;
    if (m.trapScrapBonusAdd) out.trapScrapBonusAdd += m.trapScrapBonusAdd;
    if (m.trapSalvageScrapAdd) out.trapSalvageScrapAdd += m.trapSalvageScrapAdd;
    if (m.sensorDurationBonus) out.sensorDurationBonus += m.sensorDurationBonus;
    if (m.sensorRadiusBonus) out.sensorRadiusBonus += m.sensorRadiusBonus;
    if (m.channelSpeedMultAdd) out.channelSpeedMultAdd += m.channelSpeedMultAdd;
    if (m.empDurationBonus) out.empDurationBonus += m.empDurationBonus;
    if (m.empRadiusBonus) out.empRadiusBonus += m.empRadiusBonus;
    if (m.batteryDrainMult) out.batteryDrainMult *= m.batteryDrainMult;
    if (m.beamRangeBonus) out.beamRangeBonus += m.beamRangeBonus;
    if (m.hazardImmune) out.hazardImmune = true;
    if (m.noiseScaleMult) out.noiseScaleMult *= m.noiseScaleMult;
    if (m.cellSupercharge) out.cellSupercharge = true;
    if (m.sonarCooldownReduction) out.sonarCooldownReduction += m.sonarCooldownReduction;
    if (m.sonarRangeBonus) out.sonarRangeBonus += m.sonarRangeBonus;
    if (m.shockRecharge) out.shockRecharge = true;
    if (m.smokeDurationBonus) out.smokeDurationBonus += m.smokeDurationBonus;
    if (m.smokeRadiusBonus) out.smokeRadiusBonus += m.smokeRadiusBonus;
    if (m.startingDecoysBonus) out.startingDecoysBonus += m.startingDecoysBonus;
    if (m.ghostPayoutBonus) out.ghostPayoutBonus += m.ghostPayoutBonus;
    if (m.beltCapacityBonus) out.beltCapacityBonus += m.beltCapacityBonus;
    if (m.bountyBonusMult) out.bountyBonusMult += m.bountyBonusMult;
  }

  return out;
}

/**
 * Relic Augments: Recovered rare relics can be Attuned in the Safe Room with Scrap + Cores,
 * then equipped in up to 1 slot (Threat I) or 2 slots (Threat II+).
 */
export const RELIC_AUGMENT_DEFS = {
  omega_blackbox: {
    id: 'omega_blackbox',
    attuneScrap: 35,
    attuneCores: 2,
    perkTitle: 'SUB-BASS SONAR AMP',
    perkDesc: 'Sonar Ping +180px range, -3s cooldown & reveals nearby loot longer.',
    mods: { sonarRangeBonus: 180, sonarCooldownReduction: 3 },
  },
  null_prism: {
    id: 'null_prism',
    attuneScrap: 45,
    attuneCores: 3,
    perkTitle: 'ACOUSTIC DAMPENING FIELD',
    perkDesc: '-16% global footstep noise radius & -15% Sneak stamina drain.',
    mods: { noiseScaleMult: 0.84, crouchDrainMult: 0.85 },
  },
  cryo_resonator: {
    id: 'cryo_resonator',
    attuneScrap: 50,
    attuneCores: 3,
    perkTitle: 'CRYO-STASIS EMITTER',
    perkDesc: 'EMP stuns +1.2s longer & flashlight drains 15% slower.',
    mods: { empDurationBonus: 1.2, batteryDrainMult: 0.85 },
  },
  warden_cipher: {
    id: 'warden_cipher',
    attuneScrap: 65,
    attuneCores: 4,
    perkTitle: 'LOCKDOWN OVERRIDE KEY',
    perkDesc: '+28% faster pylon arming, vaults & hacks; +15% Boss & Extraction payout.',
    mods: { channelSpeedMultAdd: 0.28, extractCashBonus: 0.15 },
  },
  aegis_prototype: {
    id: 'aegis_prototype',
    attuneScrap: 60,
    attuneCores: 4,
    perkTitle: 'AEGIS SHOCK CAPACITOR',
    perkDesc: 'Rig Shield blast reaches +70px wider, stuns +1.5s longer & refills +25% battery.',
    mods: { shieldStunBonus: 1.5, shieldRadiusBonus: 70, shieldBatteryRestore: 25 },
  },
  site09_ledger: {
    id: 'site09_ledger',
    attuneScrap: 45,
    attuneCores: 3,
    perkTitle: 'EXECUTIVE MANIFEST',
    perkDesc: '+12% extraction Credits, +20% Salvage Scrap & Sonar highlights hidden walls.',
    mods: { extractCashBonus: 0.12, scrapGainMult: 1.2, revealSecretsOnSonar: true },
  },
};

export function getEquippedRelicBonuses(equippedRelics = []) {
  const out = {
    sonarRangeBonus: 0,
    sonarCooldownReduction: 0,
    noiseScaleMult: 1,
    crouchDrainMult: 1,
    empDurationBonus: 0,
    batteryDrainMult: 1,
    channelSpeedMultAdd: 0,
    extractCashBonus: 0,
    shieldStunBonus: 0,
    shieldRadiusBonus: 0,
    shieldBatteryRestore: 0,
    scrapGainMult: 1,
    revealSecretsOnSonar: false,
  };
  if (!Array.isArray(equippedRelics)) return out;
  for (const id of equippedRelics) {
    const def = RELIC_AUGMENT_DEFS[id];
    if (!def?.mods) continue;
    const m = def.mods;
    if (m.sonarRangeBonus) out.sonarRangeBonus += m.sonarRangeBonus;
    if (m.sonarCooldownReduction) out.sonarCooldownReduction += m.sonarCooldownReduction;
    if (m.noiseScaleMult) out.noiseScaleMult *= m.noiseScaleMult;
    if (m.crouchDrainMult) out.crouchDrainMult *= m.crouchDrainMult;
    if (m.empDurationBonus) out.empDurationBonus += m.empDurationBonus;
    if (m.batteryDrainMult) out.batteryDrainMult *= m.batteryDrainMult;
    if (m.channelSpeedMultAdd) out.channelSpeedMultAdd += m.channelSpeedMultAdd;
    if (m.extractCashBonus) out.extractCashBonus += m.extractCashBonus;
    if (m.shieldStunBonus) out.shieldStunBonus += m.shieldStunBonus;
    if (m.shieldRadiusBonus) out.shieldRadiusBonus += m.shieldRadiusBonus;
    if (m.shieldBatteryRestore) out.shieldBatteryRestore += m.shieldBatteryRestore;
    if (m.scrapGainMult) out.scrapGainMult *= m.scrapGainMult;
    if (m.revealSecretsOnSonar) out.revealSecretsOnSonar = true;
  }
  return out;
}

/**
 * Mk.II Field Gadget Blueprints: Permanent upgrades crafted using Salvage Scrap (⚙) + Credits ($).
 */
export const GADGET_BLUEPRINT_DEFS = [
  {
    id: 'flare',
    name: 'Flare Stick Mk.II',
    cashCost: 520,
    scrapCost: 35,
    coreCost: 0,
    reqClearedSector: 2,
    desc: 'Burns 26s (was 18s) with 195px light radius (was 150px) to lock Husks down.',
  },
  {
    id: 'emp',
    name: 'EMP Charge Mk.II',
    cashCost: 780,
    scrapCost: 55,
    coreCost: 2,
    reqClearedSector: 3,
    desc: '6.2s stun (was 4.5s) across 275px radius (was 220px).',
  },
  {
    id: 'cell',
    name: 'Spare Cell Mk.II',
    cashCost: 480,
    scrapCost: 30,
    coreCost: 0,
    reqClearedSector: 1,
    desc: 'Restores +85% battery (was 65%) and grants 4s zero battery drain.',
  },
  {
    id: 'adrenaline',
    name: 'Adrenaline Mk.II',
    cashCost: 620,
    scrapCost: 40,
    coreCost: 1,
    reqClearedSector: 2,
    desc: 'Lasts 8.5s (was 6s) with +32% sprint boost (was +25%) and clears hazard slow.',
  },
  {
    id: 'sensor',
    name: 'Motion Sensor Mk.II',
    cashCost: 560,
    scrapCost: 38,
    coreCost: 1,
    reqClearedSector: 2,
    desc: 'Active for 65s (was 45s) with 165px detection radius (was 120px).',
  },
  {
    id: 'smoke',
    name: 'Smoke Canister Mk.II',
    cashCost: 660,
    scrapCost: 45,
    coreCost: 1,
    reqClearedSector: 3,
    desc: 'Lasts 13s (was 9s) with 145px cloud radius (was 115px) that blinds Watchers.',
  },
];

export const VALID_BLUEPRINT_IDS = new Set(GADGET_BLUEPRINT_DEFS.map((b) => b.id));

export function sanitizeGadgetBlueprints(raw) {
  const out = {};
  for (const def of GADGET_BLUEPRINT_DEFS) {
    out[def.id] = Boolean(raw?.[def.id]);
  }
  return out;
}

/**
 * Multi-Floor Deep Shift Push-Your-Luck Chain engine
 */
export const DEEP_SHIFT_MULTIPLIERS = [1.0, 1.35, 1.75, 2.25, 2.85, 3.5];

export function getDeepShiftMultiplier(floorIndex = 1) {
  const idx = Math.max(0, Math.min(DEEP_SHIFT_MULTIPLIERS.length - 1, Math.floor(Number(floorIndex) || 1) - 1));
  return DEEP_SHIFT_MULTIPLIERS[idx];
}

export function getDeepShiftBonusCores(floorIndex = 1, sector = 1, threatTier = 1) {
  const f = Math.max(1, Math.floor(Number(floorIndex) || 1));
  if (f <= 1) return 0;
  // Chained descents beyond floor 1 reward +1 Core per chained floor if reaching S03+ or Threat II+
  const eligible = sector >= 3 || threatTier >= 2 || f >= 3;
  return eligible ? 1 : 0;
}

export function computeDeepShiftFloorPreview({
  currentFloorIndex = 1,
  currentSector = 1,
  threatTier = 1,
  unbankedCash = 0,
  unbankedScrap = 0,
  unbankedCores = 0,
  fullShieldTalent = false,
}) {
  const nextFloorIndex = Math.max(2, Math.floor(Number(currentFloorIndex) || 1) + 1);
  const nextSector = Math.max(2, Math.floor(Number(currentSector) || 1) + 1);
  const currentMult = getDeepShiftMultiplier(currentFloorIndex);
  const nextMult = getDeepShiftMultiplier(nextFloorIndex);
  const bonusCoreNext = getDeepShiftBonusCores(nextFloorIndex, nextSector, threatTier);
  return {
    currentFloorIndex,
    nextFloorIndex,
    nextSector,
    currentMult,
    nextMult,
    bonusCoreNext,
    unbankedCash: Math.max(0, Math.round(unbankedCash)),
    unbankedScrap: Math.max(0, Math.round(unbankedScrap)),
    unbankedCores: Math.max(0, Math.floor(unbankedCores)),
    shieldRecovery: fullShieldTalent ? 2 : 1,
    batteryRecoveryPct: fullShieldTalent ? 50 : 35,
  };
}
