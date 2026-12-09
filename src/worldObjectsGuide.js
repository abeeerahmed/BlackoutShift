export const DEFAULT_DISCOVERED_OBJECTS = {
  keycard_vault: false,
  cctv_terminal: true,
  shock_trap: false,
  steam_vent_glass: true,
};

export const WORLD_OBJECT_GUIDE_DEFS = [
  {
    id: 'keycard_vault',
    code: 'OBJ-01',
    name: 'KEYCARDS & VAULT',
    icon: './assets/obj_keycard.png',
    iconAlt: 'Worn laminated facility security keycard with magnetic strip and gold contact chip',
    desc: 'Magnetic clearance cards in side wings unlock sealed Sector Vaults without tripping Breaker alarms.',
    concealedDesc: 'Encrypted clearance hardware detected in Sector 01+ wings. Recover a card or verify spec to unseal dossier.',
    effects: ['SILENT UNLOCK', '$210-$310 RELIC'],
    promptSpec: '[E] Take Security Keycard → [E] Unlock Vault Silently',
    outputSpec: '$210–$310 Vault Relic (+1 Core◆)',
    riskSpec: 'Consumed on use; replaces loud 330px Breaker alert',
    tacticalNote:
      'Keycards bypass the Sector Vault breaker alarm completely, letting you claim high-tier relics without summoning Stalkers. Counts toward Silent Clearance (+$100) and Vault missions.',
    tutorialActive: false,
  },
  {
    id: 'cctv_terminal',
    code: 'OBJ-02',
    name: 'CCTV TERMINAL',
    icon: './assets/obj_cctv.png',
    iconAlt: 'Armored industrial surveillance monitor displaying monochrome corridor camera feed',
    desc: 'Armored security deck linking floor camera telemetry directly to your tactical minimap.',
    concealedDesc: 'Facility camera relay station. Link terminal telemetry in-sector to confirm sweep specs.',
    effects: ['REVEALS MAP 10s', 'LOOT + FOES'],
    promptSpec: '[E] Hack CCTV Terminal (0.8s channel)',
    outputSpec: '10.0s minimap reveal of all loot & active monsters',
    riskSpec: '260px relay ping on link; 2x hack speed with Jax',
    tacticalNote:
      'Completing the override tags every remaining salvage item and enemy patrol across the sector for 10 seconds. Check escape doors before initiating the 0.8s link.',
    tutorialActive: true,
  },
  {
    id: 'shock_trap',
    code: 'OBJ-03',
    name: 'SHOCK TRAP',
    icon: './assets/obj_shock_trap.png',
    iconAlt: 'Bolted steel electrical floor trap with twin ceramic electrodes and arc discharge',
    desc: 'Armed high-voltage floor plate. Crouch before disarming to salvage components quietly.',
    concealedDesc: 'High-voltage perimeter trap reported in deep sectors. Crouch-disarm or inspect spec for safe bypass.',
    effects: ['SNEAK + USE = +$45', 'STUNS FOES 5.5s'],
    promptSpec: 'SNEAK + [E] Disarm Shock Trap (0.5s channel)',
    outputSpec: '+$45 Scrap (+$65 Jax) • Surges stun threats 5.5s',
    riskSpec: 'Uncrouched contact triggers 290px blast & 1.8s slow',
    tacticalNote:
      'Always hold or toggle SNEAK before stepping onto wired floor plates. Disarming turns a lethal acoustic hazard into immediate extraction quota scrap.',
    tutorialActive: false,
  },
  {
    id: 'steam_vent_glass',
    code: 'OBJ-04',
    name: 'STEAM VENTS & GLASS',
    icon: './assets/obj_steam_vent.png',
    iconAlt: 'Riveted industrial ventilation duct housing with turbine blades, shutoff valve, and steam',
    desc: 'Pressurized exhaust vents mask footsteps; shattered floor glass amplifies noise spikes.',
    concealedDesc: 'Environmental acoustic modifiers found across all wings. Verify pressure cycles before sprinting.',
    effects: ['STEAM MASKS NOISE', 'AVOID GLASS'],
    promptSpec: 'Passive terrain (5s vent cycle / 9s Steam Surge)',
    outputSpec: 'Active steam reduces step & hazard ripple by 65% (0.35x)',
    riskSpec: 'Uncrouched glass emits 265px crunch (110px under steam)',
    tacticalNote:
      'Time corridor crossings with active steam discharges to muffle heavy loot steps, and toggle SNEAK across shattered glass shards so Stalkers cannot triangulate you.',
    tutorialActive: true,
  },
];

export const VALID_WORLD_OBJECT_IDS = WORLD_OBJECT_GUIDE_DEFS.map((d) => d.id);

export function deriveMigratedDiscoveredObjects(parsedSave) {
  const base = { ...DEFAULT_DISCOVERED_OBJECTS };
  const raw =
    parsedSave?.discoveredObjects &&
    typeof parsedSave.discoveredObjects === 'object' &&
    !Array.isArray(parsedSave.discoveredObjects)
      ? parsedSave.discoveredObjects
      : null;

  if (raw) {
    for (const id of VALID_WORLD_OBJECT_IDS) {
      if (Object.prototype.hasOwnProperty.call(raw, id)) {
        base[id] = Boolean(raw[id]);
      }
    }
  }

  // Backward-compatible discovery migration from legacy save counters & badges
  const stats = parsedSave?.stats || {};
  const ach = parsedSave?.achievements || {};
  if ((Number(stats.vaultsOpened) || 0) > 0 || ach.keycard_pro) {
    base.keycard_vault = true;
  }
  if ((Number(stats.terminalsHacked) || 0) > 0 || ach.cctv_hacker || parsedSave?.tutorialDone || (Number(parsedSave?.totalExtracts) || 0) > 0) {
    base.cctv_terminal = true;
  }
  if ((Number(stats.trapsDisarmed) || 0) > 0 || ach.trap_master) {
    base.shock_trap = true;
  }
  if ((Number(parsedSave?.totalExtracts) || 0) > 0 || parsedSave?.tutorialDone) {
    base.steam_vent_glass = true;
  }

  return base;
}

export function isObjectEnabledInContext(def, { sectorContext = 'all', runMap = null } = {}) {
  if (sectorContext === 'training') {
    if (!def.tutorialActive) {
      return {
        enabled: false,
        reason: 'OFFLINE IN TRAINING (S00) — ACTIVE SECTOR 01+',
      };
    }
    return { enabled: true, reason: '' };
  }

  if (runMap && sectorContext === 'live') {
    if (runMap.isTutorial && !def.tutorialActive) {
      return {
        enabled: false,
        reason: 'OFFLINE IN TRAINING BAY — DEPLOYS SECTOR 01+',
      };
    }
    if (def.id === 'keycard_vault' && (!runMap.keycards || runMap.keycards.length === 0) && !runMap.breaker) {
      return { enabled: false, reason: 'NO VAULT HARDWARE ON THIS FLOOR' };
    }
    if (def.id === 'cctv_terminal' && (!runMap.terminals || runMap.terminals.length === 0)) {
      return { enabled: false, reason: 'NO CCTV TERMINALS ON THIS FLOOR' };
    }
    if (def.id === 'shock_trap' && (!runMap.traps || runMap.traps.length === 0)) {
      return { enabled: false, reason: 'NO ARMED SHOCK TRAPS ON THIS FLOOR' };
    }
    if (
      def.id === 'steam_vent_glass' &&
      (!runMap.steamVents || runMap.steamVents.length === 0) &&
      (!runMap.hazards || !runMap.hazards.some((h) => h.type === 'glass'))
    ) {
      return { enabled: false, reason: 'NO VENTS OR GLASS ON THIS FLOOR' };
    }
  }

  return { enabled: true, reason: '' };
}

export function resolveWorldObjectStates({
  discoveredObjects = DEFAULT_DISCOVERED_OBJECTS,
  sectorContext = 'all',
  runMap = null,
} = {}) {
  return WORLD_OBJECT_GUIDE_DEFS.map((def) => {
    const isDiscovered = Boolean(discoveredObjects?.[def.id]);
    const avail = isObjectEnabledInContext(def, { sectorContext, runMap });
    let status = 'discovered';
    let statusLabel = 'VERIFIED';

    if (!avail.enabled) {
      status = 'disabled';
      statusLabel = 'DISABLED';
    } else if (!isDiscovered) {
      status = 'undiscovered';
      statusLabel = 'UNVERIFIED';
    }

    return {
      ...def,
      discovered: isDiscovered,
      enabled: avail.enabled,
      disabledReason: avail.reason,
      status,
      statusLabel,
      displayDesc: status === 'undiscovered' ? def.concealedDesc : def.desc,
    };
  });
}

export function getDiscoveredCount(discoveredObjects) {
  let count = 0;
  for (const id of VALID_WORLD_OBJECT_IDS) {
    if (discoveredObjects?.[id]) count += 1;
  }
  return count;
}
