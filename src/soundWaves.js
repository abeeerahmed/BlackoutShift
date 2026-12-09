/**
 * Pure acoustic visual-wave classification and concentric crest math.
 * Used by simulation emission (src/entities.js) and canvas rendering (src/renderer.js).
 */

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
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
      color: color || '#f87171',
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
      color: color || '#f43f5e',
    };
  }

  if (source === 'decoy' || kind === 'cctv' || kind === 'decoy_thrown') {
    const isImpact = source === 'decoy' || kind === 'cctv';
    return {
      waveform: 'ping',
      ringCount: isImpact ? 3 : 2,
      lineWidth: isImpact ? 2.4 : 1.75,
      baseAlpha: isImpact ? 0.92 : 0.78,
      speedMult: isImpact ? 1.55 : 1.4,
      dash: [7, 5],
      wobbleLobes: 0,
      wobbleAmp: 0,
      color: color || '#38bdf8',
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
      color: color || '#fbbf24',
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
      color: color || '#94a3b8',
    };
  }

  const ringCount = rad >= 170 ? 3 : 2;
  return {
    waveform: 'pulse',
    ringCount,
    lineWidth: rad >= 170 ? 2.35 : 1.85,
    baseAlpha: rad >= 170 ? 0.88 : 0.78,
    speedMult: rad >= 170 ? 1.48 : 1.4,
    dash: null,
    wobbleLobes: 0,
    wobbleAmp: 0,
    color: color || '#e2e8f0',
  };
}

const CREST_FACTORS = [1.0, 0.72, 0.46];
const CREST_ALPHAS = [1.0, 0.56, 0.3];
const CREST_WIDTHS = [1.0, 0.74, 0.52];

export function computeWaveCrests(ripple, quality = 'high') {
  if (!ripple || !(ripple.maxRadius > 0)) {
    return { progress: 1, crests: [], epicenter: null, wobble: null };
  }
  const maxR = Math.max(1, ripple.maxRadius);
  const rad = Math.max(0, ripple.radius || 0);
  const progress = clamp(rad / maxR, 0, 1);
  if (progress >= 1) {
    return { progress: 1, crests: [], epicenter: null, wobble: null };
  }

  const waveform = ripple.waveform || 'pulse';
  const rawCount = clamp(Math.round(ripple.ringCount || 1), 1, 3);
  const count = quality === 'low' ? Math.min(2, rawCount) : rawCount;
  const baseWidth = ripple.lineWidth || (ripple.source === 'alarm' ? 2.8 : 2);
  const baseAlpha = ripple.baseAlpha ?? 0.85;
  const fade = Math.pow(1 - progress, 1.15);

  const crests = [];
  for (let i = 0; i < count; i++) {
    const crestRadius = rad * CREST_FACTORS[i];
    if (crestRadius < 3) continue;
    const alpha = clamp(fade * baseAlpha * CREST_ALPHAS[i], 0, 1);
    if (alpha <= 0.015) continue;
    const width = Math.max(0.85, baseWidth * CREST_WIDTHS[i]);
    const useDash =
      quality !== 'low' &&
      ripple.dash &&
      ((waveform === 'sharp' && i === 0) || (waveform === 'ping' && i > 0) || waveform === 'quiet');
    crests.push({
      index: i,
      radius: crestRadius,
      alpha,
      lineWidth: width,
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
  if (progress < 0.42 && (rawCount >= 2 || maxR >= 90)) {
    const epFade = 1 - progress / 0.42;
    epicenter = {
      radius: 2.5 + progress * 14,
      alpha: clamp(epFade * 0.68, 0, 1),
      showCrosshair: waveform === 'ping' || waveform === 'alarm',
    };
  }

  return { progress, crests, epicenter };
}
