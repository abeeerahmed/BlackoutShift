import { TILE } from './map.js';

export const LOW_BATTERY_GLITCH_THRESHOLD = 15;
export const EM_TRAP_RADIUS_PX = TILE * 4.5;
export const EM_PYLON_RADIUS_PX = TILE * 5.2;
export const EM_MONSTER_RADIUS_PX = TILE * 5.4;
export const EM_BREAKER_RADIUS_PX = TILE * 3.2;

function clamp01(v) {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function proximityFactor(dist, maxDist) {
  if (!Number.isFinite(dist) || dist >= maxDist || maxDist <= 0) return 0;
  const linear = 1 - dist / maxDist;
  return clamp01(linear * linear * 0.45 + linear * 0.55);
}

/**
 * Evaluates electromagnetic anomaly interference around the player.
 * Sources include active electric shock traps, expanding EMP fields, armed containment pylons,
 * rare/electromagnetic anomaly entities, active EM deck events, and live unflipped vault breakers.
 */
export function computeElectromagneticInterference(state) {
  if (!state || !state.player) {
    return { emIntensity: 0, sourceKind: 'none', nearestDistPx: Infinity };
  }
  const p = state.player;
  const map = state.map || {};
  let maxEm = 0;
  let sourceKind = 'none';
  let nearestDistPx = Infinity;

  const consider = (strength, kind, distPx = Infinity) => {
    const s = clamp01(strength);
    if (s > maxEm) {
      maxEm = s;
      sourceKind = kind;
    }
    if (s > 0.02 && distPx < nearestDistPx) {
      nearestDistPx = distPx;
    }
  };

  // 1. Active Electric Shock Traps
  if (Array.isArray(map.hazards)) {
    for (const h of map.hazards) {
      if (!h || h.type !== 'electric' || h.disarmed) continue;
      const dist = Math.hypot(p.x - h.x, p.y - h.y);
      const f = proximityFactor(dist, EM_TRAP_RADIUS_PX);
      if (f > 0) consider(f * 0.96, 'shock_trap', dist);
    }
  }

  // 2. Active EMP Discharge Waves
  if (Array.isArray(state.empRings)) {
    for (const ring of state.empRings) {
      if (!ring) continue;
      const dist = Math.hypot(p.x - ring.x, p.y - ring.y);
      const maxR = (ring.maxRadius || 220) * 1.25;
      const f = proximityFactor(dist, maxR) * clamp01(ring.alpha ?? 1);
      if (f > 0) consider(Math.min(1, f * 1.15), 'emp_wave', dist);
    }
  }

  // 3. Armed Boss Containment Pylons
  if (Array.isArray(map.bossPylons)) {
    for (const pylon of map.bossPylons) {
      if (!pylon || pylon.discharged) continue;
      const dist = Math.hypot(p.x - pylon.x, p.y - pylon.y);
      const weight = pylon.armed ? 0.95 : 0.42;
      const f = proximityFactor(dist, EM_PYLON_RADIUS_PX) * weight;
      if (f > 0) consider(f, 'boss_pylon', dist);
    }
  }

  // 4. Anomaly / Electromagnetic Entities (Warden Boss, Rare Anomaly Variants, Watcher EM gaze)
  if (Array.isArray(state.monsters)) {
    for (const m of state.monsters) {
      if (!m || m.dead || m.removed) continue;
      const isEmEntity = m.type === 'warden' || Boolean(m.isRareVariant) || m.type === 'watcher';
      if (!isEmEntity) continue;
      const dist = Math.hypot(p.x - m.x, p.y - m.y);
      const range = m.type === 'warden' ? TILE * 6.8 : m.isRareVariant ? TILE * 6.0 : EM_MONSTER_RADIUS_PX;
      const weight = m.type === 'warden' ? 0.95 : m.isRareVariant ? 0.9 : 0.72;
      const f = proximityFactor(dist, range) * weight;
      if (f > 0) consider(f, m.type === 'warden' ? 'warden_em' : m.isRareVariant ? 'rare_anomaly' : 'watcher_em', dist);
    }
  }

  // 5. High-voltage unflipped Vault Breaker (close range)
  if (map.breaker && !map.breaker.activated) {
    const dist = Math.hypot(p.x - map.breaker.x, p.y - map.breaker.y);
    const f = proximityFactor(dist, EM_BREAKER_RADIUS_PX) * 0.62;
    if (f > 0) consider(f, 'vault_breaker', dist);
  }

  // 6. Active Deck Environmental EM Events & Watcher Flicker
  if (state.envEvent) {
    if (state.envEvent.kind === 'breaker_interference') {
      consider(0.68, 'em_event', 0);
    } else if (state.envEvent.kind === 'power_flicker') {
      consider(0.45, 'power_surge', 0);
    }
  }
  if ((state.watcherFlicker || 0) > 0.12) {
    consider(clamp01(state.watcherFlicker * 0.95), 'watcher_em', 0);
  }

  return {
    emIntensity: maxEm,
    sourceKind,
    nearestDistPx,
  };
}

/**
 * Computes deterministic, real-time visual glitch & static audio modulation parameters
 * for the player's flashlight beam when battery < 15% or near electromagnetic anomalies.
 */
export function computeFlashlightGlitchState(state, nowSec = 0) {
  const p = state?.player;
  const beamActive = Boolean(p && p.flashlightOn && !p.hidingLocker && (p.battery || 0) > 0);
  if (!beamActive) {
    return {
      active: false,
      intensity: 0,
      lowBatteryIntensity: 0,
      emIntensity: 0,
      cause: 'none',
      sourceKind: 'none',
      flickerGain: 1,
      chromaOffset: 0,
      rangeScale: 1,
      angleJitter: 0,
      sliceCount: 0,
      dropout: false,
      burstStrength: 0,
      staticGain: 0,
      crackleTrigger: false,
    };
  }

  const battery = Number.isFinite(p.battery) ? p.battery : 100;
  const lowBatteryActive = battery < LOW_BATTERY_GLITCH_THRESHOLD;
  const lowBatteryIntensity = lowBatteryActive
    ? clamp01(0.32 + ((LOW_BATTERY_GLITCH_THRESHOLD - battery) / LOW_BATTERY_GLITCH_THRESHOLD) * 0.68)
    : 0;

  const em = computeElectromagneticInterference(state);
  const emActive = em.emIntensity >= 0.08;
  const envBoost = clamp01((state.envBeamFlicker || 0) * 0.65);
  const rawIntensity = clamp01(Math.max(lowBatteryIntensity, em.emIntensity, envBoost));

  if (!lowBatteryActive && !emActive && envBoost < 0.1) {
    return {
      active: false,
      intensity: 0,
      lowBatteryIntensity: 0,
      emIntensity: 0,
      cause: 'none',
      sourceKind: 'none',
      flickerGain: 1,
      chromaOffset: 0,
      rangeScale: 1,
      angleJitter: 0,
      sliceCount: 0,
      dropout: false,
      burstStrength: 0,
      staticGain: 0,
      crackleTrigger: false,
    };
  }

  const cause =
    lowBatteryActive && emActive
      ? 'both'
      : emActive
        ? 'em_anomaly'
        : lowBatteryActive
          ? 'low_battery'
          : 'em_anomaly';

  const t = Number.isFinite(nowSec) ? nowSec : 0;
  // Multi-frequency deterministic chaos oscillator for jagged, realistic electrical interference
  const waveA = Math.sin(t * 23.7) * Math.sin(t * 7.3 + 0.8);
  const waveB = Math.sin(t * 53.1 + 1.9) * Math.cos(t * 14.9);
  const pulseGate = Math.sin(t * 4.3 + Math.sin(t * 1.9) * 2.1);
  const spikeRaw = Math.max(0, waveA * 0.62 + waveB * 0.38);
  const burstStrength = clamp01(
    (pulseGate > 0.25 - rawIntensity * 0.6 ? 0.42 + spikeRaw * 0.85 : spikeRaw * 0.45) * rawIntensity
  );

  // Brief realistic voltage dropouts during heavy bursts
  const dropoutThreshold = 0.72 - rawIntensity * 0.28;
  const dropout = burstStrength > dropoutThreshold && Math.sin(t * 41.3) > 0.35;

  const flickerGain = dropout
    ? Math.max(0.16, 0.36 - rawIntensity * 0.18)
    : clamp01(1 - burstStrength * (0.46 + rawIntensity * 0.22));

  const chromaOffset = (1.6 + rawIntensity * 5.8) * (0.45 + burstStrength * 0.95);
  const rangeScale = dropout ? 0.74 : 1 - burstStrength * (0.14 + rawIntensity * 0.1);
  const angleJitter =
    (emActive ? 1 : 0.45) * Math.sin(t * 67.4) * (0.012 + burstStrength * 0.042) * rawIntensity;
  const sliceCount = Math.max(2, Math.min(7, Math.round(2 + rawIntensity * 3.5 + burstStrength * 2.5)));

  const staticGain = clamp01(rawIntensity * 0.72 + burstStrength * 0.36);
  const crackleTrigger = dropout || (burstStrength > 0.52 && Math.sin(t * 37.9) > 0.72);

  return {
    active: true,
    intensity: rawIntensity,
    lowBatteryIntensity,
    emIntensity: em.emIntensity,
    cause,
    sourceKind: em.sourceKind,
    flickerGain,
    chromaOffset,
    rangeScale,
    angleJitter,
    sliceCount,
    dropout,
    burstStrength,
    staticGain,
    crackleTrigger,
  };
}
