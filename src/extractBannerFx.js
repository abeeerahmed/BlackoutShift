// Extraction Countdown Banner Chromatic Aberration & Arrival Spark Physics Helpers

export function computeExtractBannerFxState(extraction, totalDuration = 10) {
  if (!extraction || !extraction.active) {
    return {
      active: false,
      stage: 'IDLE',
      isArrived: false,
      intensity: 0,
      pulsePeriodSec: 1.2,
      chromaOffsetPx: 0,
      chromaAlpha: 0,
    };
  }

  const dur = Math.max(1, Number(totalDuration) || 10);
  const timer = Math.max(0, Number(extraction.timer) || 0);
  const isArrived = timer <= 0 || extraction.stage === 'OPEN';
  const stage = isArrived ? 'OPEN' : extraction.stage || 'CALLING';
  const progress = Math.min(1, Math.max(0, 1 - timer / dur));

  if (isArrived) {
    return {
      active: true,
      stage: 'OPEN',
      isArrived: true,
      intensity: 1,
      pulsePeriodSec: 0.68,
      chromaOffsetPx: 2.8,
      chromaAlpha: 0.88,
    };
  }

  if (stage === 'FINAL_HOLD') {
    return {
      active: true,
      stage: 'FINAL_HOLD',
      isArrived: false,
      intensity: 0.85 + progress * 0.15,
      pulsePeriodSec: 0.48,
      chromaOffsetPx: 3.4,
      chromaAlpha: 0.86,
    };
  }

  if (stage === 'APPROACHING') {
    return {
      active: true,
      stage: 'APPROACHING',
      isArrived: false,
      intensity: 0.55 + progress * 0.25,
      pulsePeriodSec: 0.78,
      chromaOffsetPx: 2.3,
      chromaAlpha: 0.72,
    };
  }

  return {
    active: true,
    stage: 'CALLING',
    isArrived: false,
    intensity: 0.32 + progress * 0.22,
    pulsePeriodSec: 1.08,
    chromaOffsetPx: 1.5,
    chromaAlpha: 0.58,
  };
}

export function createArrivalSparkBurst(
  count = 26,
  rng = Math.random,
  accentColor = '#4ade80',
  secondaryColor = '#86efac'
) {
  const safeCount = Math.max(0, Math.min(48, Math.floor(count)));
  const palette = [
    '#ffffff',
    '#fef08a',
    '#fbbf24',
    accentColor || '#4ade80',
    secondaryColor || '#86efac',
    '#38bdf8',
  ];

  const sparks = [];
  for (let i = 0; i < safeCount; i++) {
    // Distribute emitters along the banner perimeter, biasing corners & edges
    const edgeRoll = rng();
    let xPct;
    let yPct;
    let baseAngle;

    if (edgeRoll < 0.28) {
      // Left edge burst
      xPct = 2 + rng() * 14;
      yPct = 15 + rng() * 70;
      baseAngle = Math.PI + (rng() - 0.5) * 1.35;
    } else if (edgeRoll < 0.56) {
      // Right edge burst
      xPct = 84 + rng() * 14;
      yPct = 15 + rng() * 70;
      baseAngle = (rng() - 0.5) * 1.35;
    } else if (edgeRoll < 0.78) {
      // Top edge spray
      xPct = 8 + rng() * 84;
      yPct = 4 + rng() * 14;
      baseAngle = -Math.PI / 2 + (rng() - 0.5) * 1.5;
    } else {
      // Bottom edge weld shower
      xPct = 8 + rng() * 84;
      yPct = 82 + rng() * 14;
      baseAngle = Math.PI / 2 + (rng() - 0.5) * 1.45;
    }

    const speed = 58 + rng() * 78;
    const dx = Math.cos(baseAngle) * speed;
    const dy = Math.sin(baseAngle) * speed + 12 + rng() * 16; // subtle downward spark gravity
    const rotDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const length = 8 + rng() * 10;
    const thickness = 2.2 + rng() * 1.4;
    const durationMs = Math.round(620 + rng() * 500);
    const delayMs = Math.round(rng() * 140);
    const color = palette[Math.floor(rng() * palette.length) % palette.length];

    sparks.push({
      xPct: Number(xPct.toFixed(1)),
      yPct: Number(yPct.toFixed(1)),
      dx: Number(dx.toFixed(1)),
      dy: Number(dy.toFixed(1)),
      rotDeg: Number(rotDeg.toFixed(1)),
      length: Number(length.toFixed(1)),
      thickness: Number(thickness.toFixed(1)),
      durationMs,
      delayMs,
      color,
    });
  }

  return sparks;
}
