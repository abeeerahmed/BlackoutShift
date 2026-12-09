export const RARE_RELIC_CATALOG = [
  {
    id: 'omega_blackbox',
    name: 'Omega Blackbox',
    value: 265,
    weight: 0.22,
    color: '#fbbf24',
    sectorHint: 'Hidden Alcoves (S01+)',
    lore: 'Flight-grade acoustic recorder recovered behind a welded bulkhead. Contains 14 seconds of impossible sub-bass resonance recorded before the blackout.',
  },
  {
    id: 'null_prism',
    name: 'Null-Acoustic Prism',
    value: 295,
    weight: 0.2,
    color: '#38bdf8',
    sectorHint: 'Hidden Alcoves (S02+)',
    lore: 'Crystalline sound-baffle engineered to blind Stalkers inside containment hallways. Hums silently when held near active electronics.',
  },
  {
    id: 'cryo_resonator',
    name: 'Cryo Resonance Core',
    value: 320,
    weight: 0.26,
    color: '#34d399',
    sectorHint: 'Hidden Alcoves (S03+)',
    lore: 'Sub-zero stabilization cylinder stripped from Medical Quarantine. Its frost casing slows biological tissue decay—and Husk movement.',
  },
  {
    id: 'warden_cipher',
    name: 'Warden Override Cipher',
    value: 350,
    weight: 0.24,
    color: '#f43f5e',
    sectorHint: 'Deep Vaults & Boss Floors',
    lore: 'Armored command module torn from an earlier Warden chassis. Lists manual clamp-pylon frequencies used to break containment lockdown.',
  },
  {
    id: 'aegis_prototype',
    name: 'Aegis Pulse Prototype',
    value: 240,
    weight: 0.16,
    color: '#c084fc',
    sectorHint: 'Special Prototype Objective',
    lore: 'Experimental rig-shield emitter recovered from deep R&D wings. Designed to project localized EMP interference bursts.',
  },
  {
    id: 'site09_ledger',
    name: 'Site-09 Black Ledger',
    value: 280,
    weight: 0.14,
    color: '#fb923c',
    sectorHint: 'Secret Rooms (All Sectors)',
    lore: 'Unredacted executive manifest proving all six subterranean decks were sealed intentionally while extraction teams were still on shift.',
  },
];

export const HIDDEN_DOCUMENT_CATALOG = [
  {
    id: 'doc_01',
    code: 'MEMO-014',
    title: 'False Bulkhead Maintenance Order',
    sectorHint: 'Sector 01+',
    cashBonus: 55,
    excerpt: 'Maintenance sealed off three dead-end bays behind thin fracture-plate panels. Listen for hollow hums—and watch for hairline wall cracks under direct beam light.',
  },
  {
    id: 'doc_02',
    code: 'LAB-029',
    title: 'Specimen Mutation Note: Albino Strain',
    sectorHint: 'Sector 01+',
    cashBonus: 60,
    excerpt: 'Subject 4-B exhibits complete depigmentation and hyper-acute cochlear ridges. Standard crouch pacing barely masks footsteps inside its 1.2x acoustic radius.',
  },
  {
    id: 'doc_03',
    code: 'SEC-041',
    title: 'Optic Sentinel Phase Drift',
    sectorHint: 'Sector 02+',
    cashBonus: 65,
    excerpt: 'Watchers exposed to reactor bleed develop cyan optic drift—widening sweep cadence and causing brief spatial flicker during high-speed pursuit.',
  },
  {
    id: 'doc_04',
    code: 'MED-052',
    title: 'Porcelain Husk Thermal Anomaly',
    sectorHint: 'Sector 02+',
    cashBonus: 70,
    excerpt: 'Ashen Husks retain furnace slag beneath their cracked shells. Direct proximity drains flashlight cells rapidly; keep flares ready when backing through narrow corridors.',
  },
  {
    id: 'doc_05',
    code: 'OPS-066',
    title: 'Warden Clamp Pylon Manual',
    sectorHint: 'Sector 03+',
    cashBonus: 75,
    excerpt: 'When THE WARDEN locks the extraction shaft, charge at least one Floor Containment Pylon. Luring the boss into its arc breaks lockdown and drops its armor for 6.5 seconds.',
  },
  {
    id: 'doc_06',
    code: 'BIO-074',
    title: 'Venom Lurker Spore Report',
    sectorHint: 'Sector 03+',
    cashBonus: 80,
    excerpt: 'Deep-deck Lurkers coat their shells in paralytic coolant moss. A grazing ambush leaves operators sluggish twice as long unless countered with Adrenaline.',
  },
  {
    id: 'doc_07',
    code: 'EXEC-088',
    title: 'Directive: Abandonment Protocol',
    sectorHint: 'Sector 04+',
    cashBonus: 85,
    excerpt: 'Board consensus confirmed: salvage quotas remain active exclusively to recover prototype hardware before the automated purge floods Deck 06.',
  },
  {
    id: 'doc_08',
    code: 'CORE-099',
    title: 'Blackbox Frequency 19.4 Hz',
    sectorHint: 'Sector 05+',
    cashBonus: 95,
    excerpt: 'Every monster on Site-09 responds to the lift siren because the hoist motor resonates at the exact frequency used during neural conditioning.',
  },
];

export const RARE_MONSTER_VARIANTS = {
  stalker: {
    variantId: 'albino_stalker',
    name: 'ALBINO STALKER',
    baseType: 'stalker',
    tint: '#e2e8f0',
    auraColor: 'rgba(241, 245, 249, 0.55)',
    rippleColor: '#f8fafc',
    bounty: 140,
    speedMult: 1.08,
    hearingMult: 1.25,
    desc: 'Pale mutated acoustic predator with 25% sharper hearing and frost-white echo rings.',
  },
  watcher: {
    variantId: 'phase_watcher',
    name: 'PHASE WATCHER',
    baseType: 'watcher',
    tint: '#38bdf8',
    auraColor: 'rgba(56, 189, 248, 0.55)',
    rippleColor: '#38bdf8',
    bounty: 150,
    speedMult: 1.1,
    hearingMult: 1.0,
    desc: 'Electric-cyan sentinel with rapid corridor scans and erratic flicker-blinks while hunting.',
  },
  husk: {
    variantId: 'ashen_husk',
    name: 'ASHEN HUSK',
    baseType: 'husk',
    tint: '#fb923c',
    auraColor: 'rgba(251, 146, 60, 0.58)',
    rippleColor: '#fb923c',
    bounty: 165,
    speedMult: 1.1,
    hearingMult: 1.0,
    batteryDrainAura: 4.5,
    desc: 'Ember-cracked stalker that saps nearby flashlight cells if you let it close in.',
  },
  lurker: {
    variantId: 'venom_lurker',
    name: 'VENOM LURKER',
    baseType: 'lurker',
    tint: '#4ade80',
    auraColor: 'rgba(74, 222, 128, 0.58)',
    rippleColor: '#4ade80',
    bounty: 170,
    speedMult: 1.08,
    hearingMult: 1.05,
    extraSlow: 1.8,
    desc: 'Bio-toxic ambush carapace whose pounce shock inflicts prolonged slowdown.',
  },
};

export const RARE_VARIANT_LIST = Object.values(RARE_MONSTER_VARIANTS);
export const VALID_RELIC_IDS = RARE_RELIC_CATALOG.map((r) => r.id);
export const VALID_DOCUMENT_IDS = HIDDEN_DOCUMENT_CATALOG.map((d) => d.id);
export const VALID_VARIANT_IDS = RARE_VARIANT_LIST.map((v) => v.variantId);

export function pickRareRelic(sector = 1, rng = Math.random, excludeIds = []) {
  const secretPool = RARE_RELIC_CATALOG.filter(
    (r) => r.id !== 'aegis_prototype' && !excludeIds.includes(r.id)
  );
  const pool = secretPool.length > 0 ? secretPool : RARE_RELIC_CATALOG.filter((r) => r.id !== 'aegis_prototype');
  const idx = Math.floor(rng() * pool.length);
  const picked = pool[Math.max(0, Math.min(pool.length - 1, idx))];
  return {
    ...picked,
    value: picked.value + Math.min(100, Math.max(0, sector - 1) * 15),
  };
}

export function pickHiddenDocuments(count = 1, rng = Math.random, alreadyCollected = {}) {
  const uncollected = HIDDEN_DOCUMENT_CATALOG.filter((d) => !alreadyCollected?.[d.id]);
  const pool = uncollected.length >= count ? uncollected.slice() : HIDDEN_DOCUMENT_CATALOG.slice();
  const chosen = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

export function maybeMutateMonsterVariant(monster, sector = 1, rng = Math.random, alreadyMutated = false) {
  if (!monster || monster.isBoss || alreadyMutated || sector <= 0) return null;
  const spec = RARE_MONSTER_VARIANTS[monster.type];
  if (!spec) return null;
  // High enough chance so players regularly discover unusual encounters (55% S01, 75% S02, 100% S03+)
  const chance = sector >= 3 ? 1.0 : sector === 2 ? 0.75 : 0.55;
  if (rng() > chance) return null;

  monster.variantId = spec.variantId;
  monster.variantName = spec.name;
  monster.variantTint = spec.tint;
  monster.variantAura = spec.auraColor;
  monster.variantRipple = spec.rippleColor;
  monster.variantBounty = spec.bounty;
  monster.isRareVariant = true;
  monster.patrolSpeed = Math.round(monster.patrolSpeed * spec.speedMult);
  monster.chaseSpeed = Math.round(monster.chaseSpeed * spec.speedMult);
  if (monster.investigateSpeed) {
    monster.investigateSpeed = Math.round(monster.investigateSpeed * spec.speedMult);
  }
  if (spec.hearingMult) {
    monster.hearingMult = (monster.hearingMult || 1) * spec.hearingMult;
  }
  if (spec.batteryDrainAura) {
    monster.batteryDrainAura = spec.batteryDrainAura;
  }
  if (spec.extraSlow) {
    monster.extraSlow = spec.extraSlow;
  }
  return spec;
}
