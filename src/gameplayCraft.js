// Pure gameplay craft calculators for BLACKOUT SHIFT:
// - Directional peripheral threat cues (archetype-coded edge arcs)
// - Parabolic & ricochet decoy bolt physics
// - Live Over-Quota Push-Your-Luck milestone bar
// - Mid-shift facility anomalies (Sector 02+)
// - 1-Tap Tactical Belt Loadout Presets & Instant Restock-from-Stash

import { CONSUMABLE_DEFS, getBeltCapacity, getBeltUsed, STASH_MAX_PER_ITEM } from './upgrades.js';

export const THREAT_ARCHETYPE_STYLE = {
  stalker: { color: '#f59e0b', rgb: '245, 158, 11', label: 'ACOUSTIC', maxDist: 440 },
  watcher: { color: '#c084fc', rgb: '192, 132, 252', label: 'OPTIC', maxDist: 480 },
  husk: { color: '#e2e8f0', rgb: '226, 232, 240', label: 'PHOTOPHOBIC', maxDist: 400 },
  lurker: { color: '#fb923c', rgb: '251, 146, 60', label: 'AMBUSH', maxDist: 360 },
  warden: { color: '#f43f5e', rgb: '244, 63, 94', label: 'APEX', maxDist: 680 },
};

/**
 * Computes up to 3 screen-edge directional threat cues for active monsters near the player.
 */
export function computeDirectionalThreatCues(state, viewW = 1280, viewH = 720, camX = 0, camY = 0, zoom = 1) {
  const p = state?.player;
  const monsters = state?.monsters;
  if (!p || !Array.isArray(monsters) || monsters.length === 0) return [];

  const cues = [];
  const margin = 36;
  const px = p.renderX ?? p.x;
  const py = p.renderY ?? p.y;

  for (const m of monsters) {
    if (!m || m.dead || m.removed || m.stunTimer > 0) continue;
    // Disguised lurkers stay stealthy until waking/triggered
    if (m.type === 'lurker' && (m.disguised || m.state === 'disguised')) continue;

    const mx = m.renderX ?? m.x;
    const my = m.renderY ?? m.y;
    const dx = mx - px;
    const dy = my - py;
    const dist = Math.hypot(dx, dy);
    const style = THREAT_ARCHETYPE_STYLE[m.type] || THREAT_ARCHETYPE_STYLE.stalker;
    const isChasing = m.state === 'CHASE' || m.state === 'ALERT' || m.state === 'BASH' || (m.roarTimer || 0) > 0;
    const effectiveRange = isChasing ? style.maxDist * 1.28 : style.maxDist;

    if (dist > effectiveRange || dist < 12) continue;

    const sx = (mx - camX) * zoom;
    const sy = (my - camY) * zoom;
    const isOffscreen = sx < margin || sx > viewW - margin || sy < margin || sy > viewH - margin;
    // Show cues for off-screen nearby threats, or chasing/roaring threats closing in
    if (!isOffscreen && !isChasing && dist > 230) continue;

    const proximity01 = Math.max(0, Math.min(1, 1 - dist / effectiveRange));
    const urgency = Math.min(1, proximity01 * (isChasing ? 1.25 : 0.85) + ((m.roarTimer || 0) > 0 ? 0.35 : 0));

    cues.push({
      id: m.id ?? `${m.type}_${Math.round(mx)}_${Math.round(my)}`,
      type: m.type || 'stalker',
      angle: Math.atan2(dy, dx),
      dist,
      urgency: Number(urgency.toFixed(3)),
      isChasing,
      isOffscreen,
      color: m.variantTint || style.color,
      rgb: style.rgb,
      arcSpan: 0.24 + urgency * 0.28,
      pulseSpeed: isChasing ? 10 : 5.2,
    });
  }

  cues.sort((a, b) => b.urgency - a.urgency);
  return cues.slice(0, 3);
}

/**
 * Steps a thrown Decoy Bolt with 3D parabolic height, spin, and 1 wall-ricochet bounce
 * before landing and emitting its full acoustic lure beacon.
 */
export function stepBoltPhysics(bolt, map, dt, resolveCollisionFn) {
  const safeDt = Math.max(0, Math.min(0.05, Number(dt) || 0));
  const maxLife = bolt.maxLife || 0.58;
  bolt.maxLife = maxLife;
  bolt.age = (bolt.age || 0) + safeDt;
  bolt.bounces = bolt.bounces || 0;
  bolt.spin = (bolt.spin || 0) + safeDt * (bolt.bounces > 0 ? 18 : 26);

  // Track short ribbon trail (up to 6 points)
  if (!Array.isArray(bolt.trail)) bolt.trail = [];
  bolt.trail.push({ x: bolt.x, y: bolt.y, z: bolt.z || 0 });
  if (bolt.trail.length > 6) bolt.trail.shift();

  const nextX = bolt.x + bolt.vx * safeDt;
  const nextY = bolt.y + bolt.vy * safeDt;
  const res = resolveCollisionFn(map, nextX, nextY, 4);
  const dxErr = res.x - nextX;
  const dyErr = res.y - nextY;
  const hitWall = Math.hypot(dxErr, dyErr) > 0.5;

  bolt.x = res.x;
  bolt.y = res.y;
  bolt.life = (bolt.life ?? maxLife) - safeDt;

  // Compute parabolic arc height above floor
  const t = Math.max(0, Math.min(1, bolt.age / Math.max(0.15, maxLife)));
  if (bolt.bounces === 0) {
    bolt.z = Math.max(0, Math.sin(t * Math.PI) * 18);
  } else {
    const bounceT = Math.max(0, Math.min(1, 1 - Math.max(0, bolt.life) / 0.24));
    bolt.z = Math.max(0, Math.sin(bounceT * Math.PI) * 9);
  }

  if (hitWall && bolt.bounces === 0) {
    // Reflect along wall normal and spark on first ricochet!
    const nx = Math.abs(dxErr) > 0.2 ? Math.sign(dxErr) : 0;
    const ny = Math.abs(dyErr) > 0.2 ? Math.sign(dyErr) : 0;
    if (nx !== 0) bolt.vx = -bolt.vx * 0.48;
    else bolt.vx *= 0.65;
    if (ny !== 0) bolt.vy = -bolt.vy * 0.48;
    else bolt.vy *= 0.65;
    bolt.bounces = 1;
    bolt.life = Math.min(bolt.life, 0.22);
    return { ricocheted: true, landed: false, x: bolt.x, y: bolt.y };
  }

  if (hitWall || bolt.life <= 0) {
    bolt.z = 0;
    return { ricocheted: false, landed: true, x: bolt.x, y: bolt.y };
  }

  return { ricocheted: false, landed: false, x: bolt.x, y: bolt.y };
}

/**
 * Computes live Over-Quota Push-Your-Luck progress bar metrics across 0% -> 100% -> 150% -> 200%+.
 */
export function computeOverQuotaMeter(bagValue, quota) {
  const safeBag = Math.max(0, Number(bagValue) || 0);
  const safeQuota = Math.max(1, Number(quota) || 180);
  const ratio = safeBag / safeQuota;
  const pctOfQuota = Math.round(ratio * 100);

  if (ratio < 1) {
    return {
      stage: 'collecting',
      pctOfQuota,
      barFillPct: Math.max(0, Math.min(100, Math.round(ratio * 100))),
      overdriveMode: false,
      badgeText: `QUOTA ${pctOfQuota}%`,
      nextTargetText: `$${Math.max(0, Math.ceil(safeQuota - safeBag))} TO LIFT`,
    };
  }

  // Over-quota push-your-luck mode: scale 100%..200% across the live bar (with 50% marker at 150%)
  const overFill = Math.max(8, Math.min(100, Math.round(((ratio - 1) / 1.0) * 100)));
  if (ratio >= 2.0) {
    return {
      stage: 'apex',
      pctOfQuota,
      barFillPct: 100,
      overdriveMode: true,
      badgeText: '200% APEX · +75%$ +◆',
      nextTargetText: 'MAX HAUL READY',
    };
  }
  if (ratio >= 1.5) {
    const need200 = Math.max(0, Math.ceil(safeQuota * 2.0 - safeBag));
    return {
      stage: 'overdrive',
      pctOfQuota,
      barFillPct: overFill,
      overdriveMode: true,
      badgeText: '150% +35%$',
      nextTargetText: `+$${need200} → 200%`,
    };
  }
  const need150 = Math.max(0, Math.ceil(safeQuota * 1.5 - safeBag));
  return {
    stage: 'met',
    pctOfQuota,
    barFillPct: overFill,
    overdriveMode: true,
    badgeText: 'LIFT READY',
    nextTargetText: `+$${need150} → +35%$`,
  };
}

/**
 * Selects a mid-shift facility anomaly for Sector 02+ (or classic ambient event on S01).
 */
export function pickMidShiftAnomaly(sector = 1, rng = Math.random, map = null, player = null) {
  const r = typeof rng === 'function' ? rng : Math.random;
  const secNum = Math.max(1, Number(sector) || 1);

  const classicPool = [
    { kind: 'power_flicker', duration: 7.5, label: 'POWER FLICKER: Deck lighting fluctuating' },
    { kind: 'emergency_lights', duration: 9.0, label: 'BACKUP LAMPS: Emergency sodium lighting online' },
    { kind: 'steam_surge', duration: 9.0, label: 'STEAM SURGE: Pressurized vents mask footsteps' },
    { kind: 'machinery_clank', duration: 5.0, label: 'HEAVY CLANG: Distant machinery drew nearby entities' },
    { kind: 'breaker_interference', duration: 6.5, label: 'EM INTERFERENCE: Radio & optics experiencing static' },
  ];

  // On Sector 02+, inject interactive tactical anomalies (60% chance when rolling an event)
  if (secNum >= 2 && r() < 0.62) {
    const tacticalPool = [
      {
        kind: 'blackout_flicker',
        duration: 8.5,
        label: 'BLACKOUT FLICKER: Grid dark — footsteps muffled 40%',
        noiseMult: 0.6,
      },
      {
        kind: 'power_surge',
        duration: 9.5,
        label: 'OPTIC POWER SURGE: Beam +18% & salvage glints revealed',
        beamRangeMult: 1.18,
      },
      {
        kind: 'vault_override',
        duration: 12.0,
        label: 'VAULT OVERRIDE: High-value salvage tagged on radar!',
      },
    ];
    const picked = { ...tacticalPool[Math.floor(r() * tacticalPool.length)] };
    if (picked.kind === 'vault_override' && Array.isArray(map?.loot)) {
      const remaining = map.loot.filter((it) => !it.collected && !it.inSecretRoom);
      if (remaining.length > 0) {
        remaining.sort((a, b) => (b.value || 0) - (a.value || 0));
        picked.targetX = remaining[0].x;
        picked.targetY = remaining[0].y;
        picked.targetValue = remaining[0].value || 0;
        picked.targetId = remaining[0].id ?? null;
      }
    }
    return picked;
  }

  return { ...classicPool[Math.floor(r() * classicPool.length)] };
}

/**
 * Returns live gameplay modifiers for the active mid-shift event.
 */
export function getActiveAnomalyModifiers(envEvent) {
  if (!envEvent || !envEvent.kind) {
    return { noiseMult: 1, beamRangeMult: 1, revealLootGlints: false, vaultMarker: null };
  }
  if (envEvent.kind === 'blackout_flicker') {
    return { noiseMult: 0.6, beamRangeMult: 0.92, revealLootGlints: false, vaultMarker: null };
  }
  if (envEvent.kind === 'power_surge') {
    return { noiseMult: 1, beamRangeMult: 1.18, revealLootGlints: true, vaultMarker: null };
  }
  if (envEvent.kind === 'vault_override' && Number.isFinite(envEvent.targetX) && Number.isFinite(envEvent.targetY)) {
    return {
      noiseMult: 1,
      beamRangeMult: 1,
      revealLootGlints: false,
      vaultMarker: { x: envEvent.targetX, y: envEvent.targetY, value: envEvent.targetValue || 0 },
    };
  }
  return { noiseMult: 1, beamRangeMult: 1, revealLootGlints: false, vaultMarker: null };
}

export const BELT_PRESET_DEFS = [
  {
    id: 'stealth',
    name: 'STEALTH',
    desc: 'Smoke · Radar · Cell · Flare',
    order: ['smoke', 'sensor', 'cell', 'flare', 'emp', 'adrenaline'],
  },
  {
    id: 'greed',
    name: 'GREED RUN',
    desc: 'Adren · Cell · Flare · Smoke',
    order: ['adrenaline', 'cell', 'flare', 'smoke', 'sensor', 'emp'],
  },
  {
    id: 'boss',
    name: 'BOSS HUNT',
    desc: 'EMP · Flare · Adren · Cell',
    order: ['emp', 'flare', 'adrenaline', 'cell', 'smoke', 'sensor'],
  },
];

/**
 * Rearranges owned Stash + Belt gadgets to match a 1-tap tactical preset up to Belt capacity.
 * Never buys or spends credits — strictly moves items between Belt and Protected Stash.
 */
export function applyBeltPreset(save, presetId) {
  const preset = BELT_PRESET_DEFS.find((p) => p.id === presetId);
  if (!save || !preset) return { ok: false, packedCount: 0, preset: null };

  if (!save.inventory) save.inventory = {};
  if (!save.stash) save.stash = {};

  const beltCap = getBeltCapacity(save);

  // 1. Move currently packed belt items back to stash (respecting stash cap per item)
  for (const def of CONSUMABLE_DEFS) {
    const id = def.id;
    const onBelt = Math.max(0, Math.floor(save.inventory[id] || 0));
    if (onBelt <= 0) continue;
    const inStash = Math.max(0, Math.floor(save.stash[id] || 0));
    const room = Math.max(0, STASH_MAX_PER_ITEM - inStash);
    const toMove = Math.min(onBelt, room);
    save.inventory[id] = onBelt - toMove;
    save.stash[id] = inStash + toMove;
  }

  // 2. Pack from stash in preset priority order (round-robin passes so varied kits pack first)
  let used = getBeltUsed(save);
  let packedCount = 0;
  let progress = true;
  while (used < beltCap && progress) {
    progress = false;
    for (const id of preset.order) {
      if (used >= beltCap) break;
      const inStash = Math.max(0, Math.floor(save.stash[id] || 0));
      if (inStash > 0) {
        save.stash[id] = inStash - 1;
        save.inventory[id] = (save.inventory[id] || 0) + 1;
        used++;
        packedCount++;
        progress = true;
      }
    }
  }

  return { ok: true, packedCount, beltUsed: used, beltCap, preset };
}

/**
 * Auto-restocks the active Belt from Protected Stash to match a desired kit snapshot
 * (e.g. the kit the player deployed with on the previous shift).
 */
export function restockBeltFromStash(save, desiredKit = null) {
  if (!save) return { restocked: 0, missing: 0 };
  if (!save.inventory) save.inventory = {};
  if (!save.stash) save.stash = {};

  const beltCap = getBeltCapacity(save);
  let used = getBeltUsed(save);
  let restocked = 0;
  let missing = 0;

  // If desiredKit is provided and non-empty, refill up to its quantities first
  const kitEntries =
    desiredKit && typeof desiredKit === 'object'
      ? Object.entries(desiredKit).filter(([, qty]) => Number(qty) > 0)
      : [];

  if (kitEntries.length > 0) {
    for (const [id, rawTarget] of kitEntries) {
      const target = Math.max(0, Math.floor(Number(rawTarget) || 0));
      const cur = Math.max(0, Math.floor(save.inventory[id] || 0));
      let need = Math.max(0, target - cur);
      while (need > 0 && used < beltCap) {
        const inStash = Math.max(0, Math.floor(save.stash[id] || 0));
        if (inStash <= 0) {
          missing += need;
          break;
        }
        save.stash[id] = inStash - 1;
        save.inventory[id] = (save.inventory[id] || 0) + 1;
        used++;
        restocked++;
        need--;
      }
    }
    return { restocked, missing, beltUsed: used, beltCap };
  }

  // Fallback: top up empty belt slots from stash using balanced default order
  const defaultOrder = ['flare', 'cell', 'emp', 'smoke', 'adrenaline', 'sensor'];
  let progress = true;
  while (used < beltCap && progress) {
    progress = false;
    for (const id of defaultOrder) {
      if (used >= beltCap) break;
      const inStash = Math.max(0, Math.floor(save.stash[id] || 0));
      if (inStash > 0) {
        save.stash[id] = inStash - 1;
        save.inventory[id] = (save.inventory[id] || 0) + 1;
        used++;
        restocked++;
        progress = true;
      }
    }
  }

  return { restocked, missing, beltUsed: used, beltCap };
}
