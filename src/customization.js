// Operator Customization Catalog & Persistence Helpers
// Suit colorways, helmet visor optics, flashlight beam skins, and extraction animations.

export const SUIT_TINT_DEFS = [
  {
    id: 'default',
    name: 'Standard Issue',
    cost: 0,
    coreCost: 0,
    color: null,
    trimColor: '#f59e0b',
    badgeHex: '#64748b',
    desc: 'Factory Site-09 contractor rig with default operator coloration.',
  },
  {
    id: 'hazard_amber',
    name: 'Hazard Amber',
    cost: 160,
    coreCost: 0,
    color: 'rgba(245, 158, 11, 0.28)',
    trimColor: '#fbbf24',
    badgeHex: '#f59e0b',
    desc: 'High-visibility industrial rig plated for deep sub-level maintenance.',
  },
  {
    id: 'bio_cobalt',
    name: 'Cobalt Recon',
    cost: 240,
    coreCost: 0,
    color: 'rgba(56, 189, 248, 0.28)',
    trimColor: '#38bdf8',
    badgeHex: '#0284c7',
    desc: 'Cold-sector ballistic weave with low-glare cryo trim.',
  },
  {
    id: 'crimson_spec',
    name: 'Crimson Breach',
    cost: 340,
    coreCost: 1,
    color: 'rgba(239, 68, 68, 0.28)',
    trimColor: '#f87171',
    badgeHex: '#dc2626',
    desc: 'Containment-response assault rig issued to Warden lockdown squads.',
  },
  {
    id: 'ghost_silver',
    name: 'Ghost Ash',
    cost: 420,
    coreCost: 1,
    color: 'rgba(226, 232, 240, 0.24)',
    trimColor: '#e2e8f0',
    badgeHex: '#cbd5e1',
    desc: 'Matte composite shell engineered to scatter corridor surveillance.',
  },
  {
    id: 'reactor_emerald',
    name: 'Reactor Surge',
    cost: 520,
    coreCost: 2,
    color: 'rgba(52, 211, 153, 0.28)',
    trimColor: '#34d399',
    badgeHex: '#10b981',
    desc: 'Irradiated containment chassis braided with phosphor telemetry strips.',
  },
];

export const VISOR_STYLE_DEFS = [
  {
    id: 'amber',
    name: 'Amber Optics',
    cost: 0,
    coreCost: 0,
    glow: 'rgba(251, 191, 36, 0.55)',
    core: '#fde68a',
    badgeHex: '#f59e0b',
    desc: 'Standard dust-cutting amber visor emitter.',
  },
  {
    id: 'nvg_green',
    name: 'NVG Phosphor',
    cost: 140,
    coreCost: 0,
    glow: 'rgba(74, 222, 128, 0.62)',
    core: '#86efac',
    badgeHex: '#22c55e',
    desc: 'Gen-4 military phosphor goggles tuned for dark corridor sweeps.',
  },
  {
    id: 'tac_cyan',
    name: 'Tactical Cyan',
    cost: 220,
    coreCost: 0,
    glow: 'rgba(56, 189, 248, 0.65)',
    core: '#bae6fd',
    badgeHex: '#38bdf8',
    desc: 'Telemetry HUD lens with crisp cyan ocular projection.',
  },
  {
    id: 'threat_crimson',
    name: 'Threat Red',
    cost: 320,
    coreCost: 1,
    glow: 'rgba(248, 113, 113, 0.68)',
    core: '#fecaca',
    badgeHex: '#ef4444',
    desc: 'Thermal-edge targeting visor calibrated for anomaly tracking.',
  },
  {
    id: 'gold_cmd',
    name: 'Director Gold',
    cost: 460,
    coreCost: 2,
    glow: 'rgba(250, 204, 21, 0.72)',
    core: '#fef08a',
    badgeHex: '#eab308',
    desc: 'Mirrored gold command faceplate reserved for senior site officers.',
  },
];

export const BEAM_SKIN_DEFS = [
  {
    id: 'tungsten',
    name: 'Warm Tungsten',
    cost: 0,
    coreCost: 0,
    innerRgba: 'rgba(255, 246, 216, 0.22)',
    midRgba: 'rgba(248, 224, 178, 0.10)',
    outerRgba: 'rgba(248, 224, 178, 0)',
    shaftRgba: 'rgba(255, 244, 210, 0.08)',
    lampGlow: 'rgba(255, 244, 205, 0.42)',
    dustColor: 'rgba(255, 244, 214, 0.55)',
    previewHex: '#fde68a',
    desc: 'Classic Site-09 halogen worklight beam with warm golden falloff.',
  },
  {
    id: 'phosphor_nvg',
    name: 'Phosphor NVG',
    cost: 180,
    coreCost: 0,
    innerRgba: 'rgba(134, 239, 172, 0.23)',
    midRgba: 'rgba(74, 222, 128, 0.11)',
    outerRgba: 'rgba(34, 197, 94, 0)',
    shaftRgba: 'rgba(110, 231, 183, 0.09)',
    lampGlow: 'rgba(74, 222, 128, 0.46)',
    dustColor: 'rgba(167, 243, 208, 0.58)',
    previewHex: '#4ade80',
    desc: 'Green phosphor night-vision illuminator that cuts through haze.',
  },
  {
    id: 'cold_xenon',
    name: 'Cold Xenon',
    cost: 260,
    coreCost: 0,
    innerRgba: 'rgba(224, 242, 254, 0.25)',
    midRgba: 'rgba(125, 211, 252, 0.12)',
    outerRgba: 'rgba(56, 189, 248, 0)',
    shaftRgba: 'rgba(186, 230, 253, 0.09)',
    lampGlow: 'rgba(125, 211, 252, 0.48)',
    dustColor: 'rgba(224, 242, 254, 0.60)',
    previewHex: '#38bdf8',
    desc: 'High-Kelvin clinical arc beam built for forensic salvage sweeps.',
  },
  {
    id: 'tactical_red',
    name: 'Tactical Red',
    cost: 340,
    coreCost: 1,
    innerRgba: 'rgba(254, 202, 202, 0.23)',
    midRgba: 'rgba(248, 113, 113, 0.11)',
    outerRgba: 'rgba(220, 38, 38, 0)',
    shaftRgba: 'rgba(248, 113, 113, 0.09)',
    lampGlow: 'rgba(248, 113, 113, 0.48)',
    dustColor: 'rgba(254, 202, 202, 0.55)',
    previewHex: '#f87171',
    desc: 'Low-dilation darkroom crimson beam used by breach specialists.',
  },
  {
    id: 'ultraviolet',
    name: 'Ultraviolet Trace',
    cost: 480,
    coreCost: 2,
    innerRgba: 'rgba(233, 213, 255, 0.24)',
    midRgba: 'rgba(192, 132, 252, 0.12)',
    outerRgba: 'rgba(147, 51, 234, 0)',
    shaftRgba: 'rgba(196, 181, 253, 0.10)',
    lampGlow: 'rgba(192, 132, 252, 0.50)',
    dustColor: 'rgba(233, 213, 255, 0.62)',
    previewHex: '#c084fc',
    desc: 'Blacklight spectrum emitter calibrated to highlight anomalous residue.',
  },
];

export const EXTRACT_FX_DEFS = [
  {
    id: 'standard',
    name: 'Standard Signal',
    cost: 0,
    coreCost: 0,
    ringColor: '#4ade80',
    particleColor: '#86efac',
    badgeHex: '#4ade80',
    desc: 'Default green elevator lock-on pulse and pneumatic steam vent.',
  },
  {
    id: 'gold_flare',
    name: 'Gold Priority',
    cost: 220,
    coreCost: 0,
    ringColor: '#fbbf24',
    particleColor: '#fde68a',
    badgeHex: '#f59e0b',
    desc: 'Executive amber lift beacon with golden spark curtain.',
  },
  {
    id: 'plasma_arc',
    name: 'Plasma Arc',
    cost: 360,
    coreCost: 1,
    ringColor: '#38bdf8',
    particleColor: '#bae6fd',
    badgeHex: '#38bdf8',
    desc: 'High-voltage containment discharge rings crackling around the lift.',
  },
  {
    id: 'phantom_veil',
    name: 'Phantom Veil',
    cost: 500,
    coreCost: 2,
    ringColor: '#c084fc',
    particleColor: '#e9d5ff',
    badgeHex: '#a855f7',
    desc: 'Spectral violet phase-shift rings harvested from Site-09 anomalies.',
  },
];

export const CUSTOMIZATION_CATEGORIES = {
  suit: { key: 'suit', label: 'SUIT RIG', defs: SUIT_TINT_DEFS, defaultId: 'default' },
  visor: { key: 'visor', label: 'HELMET VISOR', defs: VISOR_STYLE_DEFS, defaultId: 'amber' },
  beam: { key: 'beam', label: 'FLASHLIGHT BEAM', defs: BEAM_SKIN_DEFS, defaultId: 'tungsten' },
  extractFx: { key: 'extractFx', label: 'EXTRACTION FX', defs: EXTRACT_FX_DEFS, defaultId: 'standard' },
};

export const DEFAULT_CUSTOMIZATION = {
  suit: 'default',
  visor: 'amber',
  beam: 'tungsten',
  extractFx: 'standard',
  unlocked: {
    suit: ['default'],
    visor: ['amber'],
    beam: ['tungsten'],
    extractFx: ['standard'],
  },
};

function findDef(category, id) {
  const cat = CUSTOMIZATION_CATEGORIES[category];
  if (!cat) return null;
  return cat.defs.find((d) => d.id === id) || null;
}

export function sanitizeCustomization(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawUnlocked = src.unlocked && typeof src.unlocked === 'object' ? src.unlocked : {};
  const out = {
    suit: DEFAULT_CUSTOMIZATION.suit,
    visor: DEFAULT_CUSTOMIZATION.visor,
    beam: DEFAULT_CUSTOMIZATION.beam,
    extractFx: DEFAULT_CUSTOMIZATION.extractFx,
    unlocked: {
      suit: ['default'],
      visor: ['amber'],
      beam: ['tungsten'],
      extractFx: ['standard'],
    },
  };

  for (const [catKey, cat] of Object.entries(CUSTOMIZATION_CATEGORIES)) {
    const validIds = new Set(cat.defs.map((d) => d.id));
    const list = Array.isArray(rawUnlocked[catKey]) ? rawUnlocked[catKey] : [];
    const dedup = new Set([cat.defaultId]);
    for (const itemId of list) {
      if (validIds.has(itemId)) dedup.add(itemId);
    }
    out.unlocked[catKey] = Array.from(dedup);
    out[catKey] = typeof src[catKey] === 'string' && dedup.has(src[catKey])
      ? src[catKey]
      : cat.defaultId;
  }

  return out;
}

export function getCustomizationVisuals(customization) {
  const safe = sanitizeCustomization(customization);
  return {
    suit: findDef('suit', safe.suit) || SUIT_TINT_DEFS[0],
    visor: findDef('visor', safe.visor) || VISOR_STYLE_DEFS[0],
    beam: findDef('beam', safe.beam) || BEAM_SKIN_DEFS[0],
    extractFx: findDef('extractFx', safe.extractFx) || EXTRACT_FX_DEFS[0],
  };
}

export function isCustomizationUnlocked(save, category, itemId) {
  const safe = sanitizeCustomization(save?.customization);
  return safe.unlocked[category]?.includes(itemId) || false;
}

export function tryUnlockCustomization(save, category, itemId) {
  const def = findDef(category, itemId);
  if (!def || !save) return { ok: false, reason: 'invalid' };
  save.customization = sanitizeCustomization(save.customization);
  const unlockedList = save.customization.unlocked[category];
  if (unlockedList.includes(itemId)) {
    save.customization[category] = itemId;
    return { ok: true, alreadyUnlocked: true, item: def };
  }
  const cashCost = def.cost || 0;
  const coreCost = def.coreCost || 0;
  if ((save.bankedCash || 0) < cashCost) return { ok: false, reason: 'insufficient_funds', needed: cashCost };
  if ((save.relicCores || 0) < coreCost) return { ok: false, reason: 'insufficient_cores', needed: coreCost };

  save.bankedCash -= cashCost;
  save.relicCores -= coreCost;
  unlockedList.push(itemId);
  save.customization[category] = itemId;
  return { ok: true, alreadyUnlocked: false, item: def };
}

export function equipCustomization(save, category, itemId) {
  const def = findDef(category, itemId);
  if (!def || !save) return false;
  save.customization = sanitizeCustomization(save.customization);
  if (!save.customization.unlocked[category].includes(itemId)) return false;
  save.customization[category] = itemId;
  return true;
}
