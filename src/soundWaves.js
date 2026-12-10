/**
 * Pure acoustic visual-wave classification and concentric crest math.
 * Used by simulation emission (src/entities.js) and canvas rendering (src/renderer.js).
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

const ITEM_RIPPLE_SPECS = {
  flare: {
    baseRadius: 155,
    color: '#fb923c',
    accentColor: '#fed7aa',
    subKind: 'item_flare',
    notifyMonsters: true,
    ringCount: 3,
  },
  emp: {
    baseRadius: 245,
    color: '#38bdf8',
    accentColor: '#bae6fd',
    subKind: 'item_emp',
    notifyMonsters: true,
    ringCount: 4,
  },
  cell: {
    baseRadius: 112,
    color: '#facc15',
    accentColor: '#fef08a',
    subKind: 'item_cell',
    notifyMonsters: false,
    ringCount: 3,
  },
  adrenaline: {
    baseRadius: 128,
    color: '#34d399',
    accentColor: '#a7f3d0',
    subKind: 'item_adrenaline',
    notifyMonsters: false,
    ringCount: 3,
  },
  sensor: {
    baseRadius: 124,
    color: '#38bdf8',
    accentColor: '#bae6fd',
    subKind: 'item_sensor',
    notifyMonsters: false,
    ringCount: 3,
  },
  smoke: {
    baseRadius: 148,
    color: '#cbd5e1',
    accentColor: '#f1f5f9',
    subKind: 'item_smoke',
    notifyMonsters: false,
    ringCount: 3,
  },
};

const MONSTER_SOUND_PALETTES = {
  warden: { color: '#f43f5e', accentColor: '#fda4af' },
  stalker: { color: '#ef4444', accentColor: '#fca5a5' },
  watcher: { color: '#c084fc', accentColor: '#e9d5ff' },
  lurker: { color: '#fb923c', accentColor: '#fed7aa' },
  husk: { color: '#93c5fd', accentColor: '#e0f2fe' },
};

function resolveAccentForColor(color, fallback = '#fda4af') {
  const c = String(color || '').toLowerCase();
  if (c === '#f43f5e') return '#fda4af';
  if (c === '#ef4444') return '#fca5a5';
  if (c === '#c084fc' || c === '#a855f7') return '#e9d5ff';
  if (c === '#fb923c' || c === '#f59e0b') return '#fed7aa';
  if (c === '#93c5fd' || c === '#e2e8f0') return '#e0f2fe';
  if (c === '#4ade80' || c === '#22c55e') return '#bbf7d0';
  if (c === '#38bdf8' || c === '#06b6d4') return '#bae6fd';
  return fallback;
}

export function getMonsterSoundRippleSpec(monsterType, action = 'step', options = {}) {
  const type = String(monsterType || 'stalker').toLowerCase();
  const palette = MONSTER_SOUND_PALETTES[type] || MONSTER_SOUND_PALETTES.stalker;
  const color = options.variantColor || palette.color;
  const accentColor = options.variantColor
    ? resolveAccentForColor(options.variantColor, palette.accentColor)
    : palette.accentColor;
  const chasing = Boolean(options.chasing);
  const investigating = Boolean(options.investigating);
  const overdrive = Boolean(options.overdrive);

  if (action === 'step') {
    const baseByType = {
      warden: chasing ? 172 : investigating ? 136 : 114,
      stalker: chasing ? 144 : investigating ? 114 : 96,
      watcher: chasing ? 134 : investigating ? 108 : 92,
      lurker: chasing ? 138 : investigating ? 110 : 90,
      husk: chasing ? 140 : investigating ? 112 : 98,
    };
    const baseRad = baseByType[type] || (chasing ? 140 : 96);
    const maxRadius = Math.round(baseRad * (overdrive ? 1.12 : 1));
    return {
      maxRadius,
      color,
      accentColor,
      subKind: 'monster_step',
      ringCount: chasing || (type === 'warden' && investigating) ? 3 : 2,
    };
  }

  if (action === 'door_bash') {
    return {
      maxRadius: type === 'warden' ? 305 : 265,
      color,
      accentColor,
      subKind: 'door_bash',
      ringCount: 3,
    };
  }

  if (action === 'roar') {
    return {
      maxRadius: overdrive ? 385 : type === 'warden' ? 325 : 255,
      color,
      accentColor,
      subKind: type === 'warden' ? 'warden_roar' : 'monster_alert',
      ringCount: 3,
    };
  }

  if (action === 'alert') {
    const alertRadByType = {
      warden: overdrive ? 360 : 305,
      stalker: 230,
      watcher: 220,
      lurker: 200,
      husk: 175,
    };
    return {
      maxRadius: alertRadByType[type] || 220,
      color,
      accentColor,
      subKind:
        type === 'warden'
          ? 'warden_roar'
          : type === 'lurker'
            ? 'lurker_growl'
            : 'monster_alert',
      ringCount: 3,
    };
  }

  // Default: 'growl' (ambient / chase vocalization or husk scrape)
  const growlBase =
    type === 'warden'
      ? chasing
        ? 265
        : 205
      : chasing
        ? 210
        : 150;
  return {
    maxRadius: Math.round(growlBase * (overdrive ? 1.12 : 1)),
    color,
    accentColor,
    subKind:
      type === 'warden'
        ? 'warden_roar'
        : type === 'lurker'
          ? 'lurker_growl'
          : 'monster_growl',
    ringCount: chasing || type === 'warden' ? 3 : 2,
  };
}

export function getItemSoundRippleSpec(itemId, noiseScale = 1) {
  const key = String(itemId || '');
  const spec = ITEM_RIPPLE_SPECS[key];
  if (!spec) return null;
  const scale = clamp(Number(noiseScale) || 1, 0.55, 1.5);
  return {
    maxRadius: Math.round(spec.baseRadius * scale),
    color: spec.color,
    accentColor: spec.accentColor,
    subKind: spec.subKind,
    notifyMonsters: spec.notifyMonsters,
    ringCount: spec.ringCount,
  };
}

export function classifySoundWave({
  maxRadius = 100,
  source = 'player',
  subKind = '',
  color = '#e2e8f0',
  accentColor = '',
  ringCount = 0,
} = {}) {
  const rad = Math.max(12, Number(maxRadius) || 100);
  const kind = String(subKind || '');

  if (source === 'alarm') {
    return {
      waveform: 'alarm',
      ringCount: 3,
      lineWidth: 2.8,
      baseAlpha: 0.94,
      speedMult: 1.55,
      dash: null,
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: true,
      showPropagationBound: false,
      glowAlpha: 0.24,
      shockwaveFillAlpha: 0.14,
      color: color || '#f87171',
      accentColor: accentColor || '#fecaca',
    };
  }

  if (
    kind === 'warden_roar' ||
    kind === 'monster_alert' ||
    kind === 'monster_growl' ||
    kind === 'lurker_growl' ||
    kind === 'door_bash'
  ) {
    const heavy = kind === 'warden_roar' || kind === 'door_bash' || rad >= 240;
    const rings = heavy || kind === 'monster_alert' || rad >= 180 ? 3 : 2;
    const baseCol = color || '#f43f5e';
    return {
      waveform: 'roar',
      ringCount: rings,
      lineWidth: heavy ? 3.0 : 2.35,
      baseAlpha: heavy ? 0.96 : 0.88,
      speedMult: heavy ? 1.44 : 1.34,
      dash: null,
      wobbleLobes: heavy ? 14 : 10,
      wobbleAmp: clamp(rad * 0.024, 3.0, 7.2),
      staggered: true,
      showPropagationBound: heavy,
      glowAlpha: heavy ? 0.38 : 0.28,
      shockwaveFillAlpha: heavy ? 0.24 : 0.16,
      color: baseCol,
      accentColor: accentColor || resolveAccentForColor(baseCol, '#fda4af'),
    };
  }

  if (kind === 'monster_step' || (source === 'monster' && !kind)) {
    const chasing = rad >= 124 || Number(ringCount) >= 3;
    const baseCol = color || '#ef4444';
    return {
      waveform: 'monster_step',
      ringCount: chasing ? 3 : 2,
      lineWidth: chasing ? 2.45 : 1.95,
      baseAlpha: chasing ? 0.92 : 0.82,
      speedMult: chasing ? 1.46 : 1.32,
      dash: chasing ? null : [7, 5],
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: true,
      showPropagationBound: false,
      glowAlpha: chasing ? 0.34 : 0.24,
      shockwaveFillAlpha: chasing ? 0.14 : 0.08,
      color: baseCol,
      accentColor: accentColor || resolveAccentForColor(baseCol, '#fca5a5'),
    };
  }

  if (kind.startsWith('item_')) {
    const isEmp = kind === 'item_emp';
    const isSmoke = kind === 'item_smoke';
    return {
      waveform: 'item',
      ringCount: isEmp ? 4 : 3,
      lineWidth: isEmp ? 2.6 : 2.2,
      baseAlpha: isEmp ? 0.94 : 0.88,
      speedMult: isEmp ? 1.42 : 1.32,
      dash: isSmoke ? [6, 5] : [9, 5],
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: true,
      showPropagationBound: true,
      glowAlpha: isEmp ? 0.3 : 0.24,
      shockwaveFillAlpha: isEmp ? 0.12 : 0,
      color: color || '#38bdf8',
      accentColor:
        accentColor ||
        ITEM_RIPPLE_SPECS[kind.slice('item_'.length)]?.accentColor ||
        color ||
        '#e0f2fe',
    };
  }

  if (source === 'decoy' || kind === 'cctv' || kind === 'decoy_thrown') {
    const isImpact = source === 'decoy' || kind === 'cctv';
    return {
      waveform: 'ping',
      ringCount: isImpact ? 3 : 3,
      lineWidth: isImpact ? 2.4 : 1.85,
      baseAlpha: isImpact ? 0.92 : 0.82,
      speedMult: isImpact ? 1.55 : 1.38,
      dash: [7, 5],
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: true,
      showPropagationBound: kind === 'decoy_thrown',
      glowAlpha: 0.22,
      shockwaveFillAlpha: 0,
      color: color || '#38bdf8',
      accentColor: accentColor || '#bae6fd',
    };
  }

  if (
    source === 'hazard' ||
    source === 'breaker' ||
    source === 'env_event' ||
    kind === 'door_slam' ||
    kind === 'glass' ||
    kind === 'electric' ||
    kind === 'trap_snap'
  ) {
    return {
      waveform: 'sharp',
      ringCount: rad >= 175 ? 3 : 2,
      lineWidth: rad >= 240 ? 2.5 : 2.1,
      baseAlpha: 0.9,
      speedMult: 1.5,
      dash: [11, 5],
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: true,
      showPropagationBound: false,
      glowAlpha: 0.2,
      shockwaveFillAlpha: 0,
      color: color || '#fbbf24',
      accentColor: accentColor || '#fef08a',
    };
  }

  if (rad <= 65 || kind === 'crouch' || kind === 'smoke_hiss' || kind === 'locker_enter') {
    return {
      waveform: 'quiet',
      ringCount: 1,
      lineWidth: 1.35,
      baseAlpha: 0.62,
      speedMult: 1.35,
      dash: kind === 'smoke_hiss' ? [5, 5] : null,
      wobbleLobes: 0,
      wobbleAmp: 0,
      staggered: false,
      showPropagationBound: false,
      glowAlpha: 0.1,
      shockwaveFillAlpha: 0,
      color: color || '#94a3b8',
      accentColor: accentColor || '#cbd5e1',
    };
  }

  const isSprint = kind === 'sprint';
  const resolvedRings = isSprint || rad >= 170 ? 3 : 2;
  return {
    waveform: 'pulse',
    ringCount: resolvedRings,
    lineWidth: isSprint ? 2.5 : rad >= 170 ? 2.35 : 1.85,
    baseAlpha: isSprint ? 0.92 : rad >= 170 ? 0.88 : 0.78,
    speedMult: isSprint ? 1.38 : rad >= 170 ? 1.48 : 1.4,
    dash: isSprint ? [10, 6] : null,
    wobbleLobes: 0,
    wobbleAmp: 0,
    staggered: isSprint || resolvedRings >= 2,
    showPropagationBound: isSprint,
    glowAlpha: isSprint ? 0.28 : 0.16,
    shockwaveFillAlpha: 0,
    color: color || (isSprint ? '#fbbf24' : '#e2e8f0'),
    accentColor: accentColor || (isSprint ? '#fef3c7' : '#f8fafc'),
  };
}

const CREST_FACTORS = [1.0, 0.72, 0.46, 0.28];
const CREST_ALPHAS = [1.0, 0.66, 0.42, 0.26];
const CREST_WIDTHS = [1.0, 0.76, 0.56, 0.42];

export function computeWaveCrests(ripple, quality = 'high') {
  if (!ripple || !(ripple.maxRadius > 0)) {
    return { progress: 1, crests: [], epicenter: null, propagationRing: null, shockwaveFill: null };
  }
  const maxR = Math.max(1, ripple.maxRadius);
  const rad = Math.max(0, ripple.radius || 0);
  const progress = clamp(rad / maxR, 0, 1);
  if (progress >= 1) {
    return { progress: 1, crests: [], epicenter: null, propagationRing: null, shockwaveFill: null };
  }

  const waveform = ripple.waveform || 'pulse';
  const rawCount = clamp(Math.round(ripple.ringCount || 1), 1, 4);
  const count = quality === 'low' ? Math.min(2, rawCount) : rawCount;
  const baseWidth = ripple.lineWidth || (ripple.source === 'alarm' ? 2.8 : 2);
  const baseAlpha = ripple.baseAlpha ?? 0.85;
  const staggered = Boolean(ripple.staggered);
  const glowAlpha = ripple.glowAlpha ?? 0.18;
  const fade = Math.pow(1 - progress, 1.15);

  const crests = [];
  for (let i = 0; i < count; i++) {
    let crestRadius;
    let ringFade = fade;
    if (staggered && count >= 2) {
      const lag = i * (waveform === 'roar' ? 0.068 : 0.055);
      const localP = clamp((progress - lag) / Math.max(0.2, 1 - lag), 0, 1);
      const easedP = 1 - Math.pow(1 - localP, 1.42);
      crestRadius = maxR * easedP;
      ringFade = Math.pow(1 - localP, 1.12);
    } else {
      crestRadius = rad * (CREST_FACTORS[i] ?? 0.35);
    }
    if (crestRadius < 3) continue;
    const alpha = clamp(ringFade * baseAlpha * (CREST_ALPHAS[i] ?? 0.25), 0, 1);
    if (alpha <= 0.015) continue;
    const width = Math.max(0.85, baseWidth * (CREST_WIDTHS[i] ?? 0.4));
    const useDash =
      quality !== 'low' &&
      ripple.dash &&
      ((waveform === 'sharp' && i === 0) ||
        (waveform === 'ping' && i > 0) ||
        (waveform === 'item' && i === count - 1) ||
        (waveform === 'monster_step' && i === count - 1) ||
        (waveform === 'pulse' && ripple.showPropagationBound && i === count - 1) ||
        waveform === 'quiet');
    const enableGlow =
      quality !== 'low' &&
      (i === 0 || (i === 1 && (waveform === 'roar' || waveform === 'monster_step')));
    const crestGlow = enableGlow
      ? clamp(alpha * glowAlpha * (i === 0 ? 2.3 : 1.35), 0, 0.48)
      : 0;
    const hasWobble =
      quality !== 'low' &&
      waveform === 'roar' &&
      (ripple.wobbleAmp || 0) > 0 &&
      (i === 0 || i === 1);
    crests.push({
      index: i,
      radius: crestRadius,
      alpha,
      lineWidth: width,
      glowAlpha: crestGlow,
      dash: useDash ? ripple.dash : null,
      wobble: hasWobble
        ? {
            lobes: (ripple.wobbleLobes || 10) + (i === 1 ? -2 : 0),
            amplitude:
              (ripple.wobbleAmp || 3) * (i === 0 ? 1 : 0.62) * (1 - progress * 0.72),
            phaseSign: i === 0 ? 1 : -1,
          }
        : null,
    });
  }

  let shockwaveFill = null;
  const fillAlphaBase = ripple.shockwaveFillAlpha || 0;
  if (fillAlphaBase > 0 && quality !== 'low' && progress < 0.78 && crests.length > 0) {
    const fillFade = Math.pow(1 - progress / 0.78, 1.35);
    const fillAlpha = clamp(fillFade * fillAlphaBase, 0, 0.3);
    if (fillAlpha > 0.012) {
      shockwaveFill = {
        radius: crests[0].radius,
        innerRatio: waveform === 'roar' ? 0.54 : 0.68,
        alpha: fillAlpha,
      };
    }
  }

  let epicenter = null;
  if (progress < 0.44 && (rawCount >= 2 || maxR >= 90)) {
    const epFade = 1 - progress / 0.44;
    epicenter = {
      radius: 3 + progress * (waveform === 'roar' ? 22 : 16),
      alpha: clamp(epFade * (waveform === 'roar' ? 0.86 : 0.74), 0, 1),
      showCrosshair: waveform === 'ping' || waveform === 'alarm' || waveform === 'item',
      showBurst: waveform === 'roar',
    };
  }

  let propagationRing = null;
  if (ripple.showPropagationBound && quality !== 'low' && maxR >= 70 && progress < 0.92) {
    const boundEnv = Math.sin(Math.min(1, progress / 0.92) * Math.PI);
    const boundAlpha = clamp(boundEnv * 0.32, 0, 0.34);
    if (boundAlpha > 0.02) {
      propagationRing = {
        radius: maxR,
        alpha: boundAlpha,
        dash: [5, 7],
      };
    }
  }

  return { progress, crests, epicenter, propagationRing, shockwaveFill };
}
