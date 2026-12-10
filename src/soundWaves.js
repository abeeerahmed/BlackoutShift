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

export function classifySoundWave({ maxRadius = 100, source = 'player', subKind = '', color = '#e2e8f0' } = {}) {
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
      color: color || '#f87171',
      accentColor: '#fecaca',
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
    return {
      waveform: 'roar',
      ringCount: heavy ? 3 : 2,
      lineWidth: heavy ? 2.6 : 2.1,
      baseAlpha: heavy ? 0.92 : 0.84,
      speedMult: heavy ? 1.5 : 1.38,
      dash: null,
      wobbleLobes: heavy ? 12 : 9,
      wobbleAmp: clamp(rad * 0.018, 2.2, 5.2),
      staggered: false,
      showPropagationBound: false,
      glowAlpha: 0.2,
      color: color || '#f43f5e',
      accentColor: '#fda4af',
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
      color: color || '#38bdf8',
      accentColor:
        ITEM_RIPPLE_SPECS[kind.slice('item_'.length)]?.accentColor || color || '#e0f2fe',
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
      color: color || '#38bdf8',
      accentColor: '#bae6fd',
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
      color: color || '#fbbf24',
      accentColor: '#fef08a',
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
      color: color || '#94a3b8',
      accentColor: '#cbd5e1',
    };
  }

  const isSprint = kind === 'sprint';
  const ringCount = isSprint || rad >= 170 ? 3 : 2;
  return {
    waveform: 'pulse',
    ringCount,
    lineWidth: isSprint ? 2.5 : rad >= 170 ? 2.35 : 1.85,
    baseAlpha: isSprint ? 0.92 : rad >= 170 ? 0.88 : 0.78,
    speedMult: isSprint ? 1.38 : rad >= 170 ? 1.48 : 1.4,
    dash: isSprint ? [10, 6] : null,
    wobbleLobes: 0,
    wobbleAmp: 0,
    staggered: isSprint || ringCount >= 2,
    showPropagationBound: isSprint,
    glowAlpha: isSprint ? 0.28 : 0.16,
    color: color || (isSprint ? '#fbbf24' : '#e2e8f0'),
    accentColor: isSprint ? '#fef3c7' : '#f8fafc',
  };
}

const CREST_FACTORS = [1.0, 0.72, 0.46, 0.28];
const CREST_ALPHAS = [1.0, 0.66, 0.42, 0.26];
const CREST_WIDTHS = [1.0, 0.76, 0.56, 0.42];

export function computeWaveCrests(ripple, quality = 'high') {
  if (!ripple || !(ripple.maxRadius > 0)) {
    return { progress: 1, crests: [], epicenter: null, propagationRing: null };
  }
  const maxR = Math.max(1, ripple.maxRadius);
  const rad = Math.max(0, ripple.radius || 0);
  const progress = clamp(rad / maxR, 0, 1);
  if (progress >= 1) {
    return { progress: 1, crests: [], epicenter: null, propagationRing: null };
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
      const lag = i * 0.055;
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
        (waveform === 'pulse' && ripple.showPropagationBound && i === count - 1) ||
        waveform === 'quiet');
    crests.push({
      index: i,
      radius: crestRadius,
      alpha,
      lineWidth: width,
      glowAlpha: i === 0 && quality !== 'low' ? clamp(alpha * glowAlpha * 2.2, 0, 0.42) : 0,
      dash: useDash ? ripple.dash : null,
      wobble:
        quality !== 'low' && i === 0 && waveform === 'roar' && (ripple.wobbleAmp || 0) > 0
          ? {
              lobes: ripple.wobbleLobes || 10,
              amplitude: (ripple.wobbleAmp || 3) * (1 - progress * 0.75),
            }
          : null,
    });
  }

  let epicenter = null;
  if (progress < 0.44 && (rawCount >= 2 || maxR >= 90)) {
    const epFade = 1 - progress / 0.44;
    epicenter = {
      radius: 3 + progress * 16,
      alpha: clamp(epFade * 0.74, 0, 1),
      showCrosshair: waveform === 'ping' || waveform === 'alarm' || waveform === 'item',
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

  return { progress, crests, epicenter, propagationRing };
}
