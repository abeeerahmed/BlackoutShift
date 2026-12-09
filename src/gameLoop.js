export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.25;
export const MAX_CATCHUP_STEPS = 8;
const TELEPORT_SNAP_DIST = 96;

export function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function captureSimulationSnapshot(state) {
  if (!state || !state.player) return null;
  const p = state.player;
  const monsters = new Map();
  if (Array.isArray(state.monsters)) {
    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      monsters.set(m.id ?? i, {
        x: m.x,
        y: m.y,
        angle: m.angle || 0,
        visualAngle: Number.isFinite(m.visualAngle) ? m.visualAngle : m.angle || 0,
      });
    }
  }
  const bolts = Array.isArray(state.bolts)
    ? state.bolts.map((b) => ({ x: b.x, y: b.y }))
    : [];

  return {
    player: {
      x: p.x,
      y: p.y,
      aimAngle: p.aimAngle || 0,
      visualAngle: Number.isFinite(p.visualAngle) ? p.visualAngle : p.aimAngle || 0,
    },
    monsters,
    bolts,
  };
}

export function resetRenderInterpolation(state) {
  if (!state || !state.player) return;
  const p = state.player;
  p.renderX = p.x;
  p.renderY = p.y;
  p.renderAngle = p.aimAngle || 0;
  p.renderVisualAngle = Number.isFinite(p.visualAngle) ? p.visualAngle : p.aimAngle || 0;

  if (Array.isArray(state.monsters)) {
    for (const m of state.monsters) {
      m.renderX = m.x;
      m.renderY = m.y;
      m.renderAngle = m.angle || 0;
      m.renderVisualAngle = Number.isFinite(m.visualAngle) ? m.visualAngle : m.angle || 0;
    }
  }
  if (Array.isArray(state.bolts)) {
    for (const b of state.bolts) {
      b.renderX = b.x;
      b.renderY = b.y;
    }
  }
}

export function applyRenderInterpolation(state, prevSnap, alpha) {
  if (!state || !state.player) return;
  const t = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
  if (!prevSnap || t >= 0.999) {
    resetRenderInterpolation(state);
    return;
  }

  const p = state.player;
  const pp = prevSnap.player;
  if (pp && Math.hypot(p.x - pp.x, p.y - pp.y) <= TELEPORT_SNAP_DIST) {
    p.renderX = pp.x + (p.x - pp.x) * t;
    p.renderY = pp.y + (p.y - pp.y) * t;
    p.renderAngle = lerpAngle(pp.aimAngle, p.aimAngle || 0, t);
    const curVis = Number.isFinite(p.visualAngle) ? p.visualAngle : p.aimAngle || 0;
    p.renderVisualAngle = lerpAngle(pp.visualAngle, curVis, t);
  } else {
    p.renderX = p.x;
    p.renderY = p.y;
    p.renderAngle = p.aimAngle || 0;
    p.renderVisualAngle = Number.isFinite(p.visualAngle) ? p.visualAngle : p.aimAngle || 0;
  }

  if (Array.isArray(state.monsters)) {
    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      const pm = prevSnap.monsters?.get(m.id ?? i);
      if (pm && Math.hypot(m.x - pm.x, m.y - pm.y) <= TELEPORT_SNAP_DIST) {
        m.renderX = pm.x + (m.x - pm.x) * t;
        m.renderY = pm.y + (m.y - pm.y) * t;
        m.renderAngle = lerpAngle(pm.angle, m.angle || 0, t);
        const mVis = Number.isFinite(m.visualAngle) ? m.visualAngle : m.angle || 0;
        m.renderVisualAngle = lerpAngle(pm.visualAngle, mVis, t);
      } else {
        m.renderX = m.x;
        m.renderY = m.y;
        m.renderAngle = m.angle || 0;
        m.renderVisualAngle = Number.isFinite(m.visualAngle) ? m.visualAngle : m.angle || 0;
      }
    }
  }

  if (Array.isArray(state.bolts)) {
    for (let i = 0; i < state.bolts.length; i++) {
      const b = state.bolts[i];
      const pb = prevSnap.bolts?.[i];
      if (pb && Math.hypot(b.x - pb.x, b.y - pb.y) <= TELEPORT_SNAP_DIST) {
        b.renderX = pb.x + (b.x - pb.x) * t;
        b.renderY = pb.y + (b.y - pb.y) * t;
      } else {
        b.renderX = b.x;
        b.renderY = b.y;
      }
    }
  }
}

export function createFixedTimestepLoop({
  fixedDt = FIXED_DT,
  maxFrameDt = MAX_FRAME_DT,
  maxSteps = MAX_CATCHUP_STEPS,
  shouldStep = () => true,
  onCapture = () => null,
  onStep = () => {},
  onRender = () => {},
} = {}) {
  let accumulator = 0;
  let prevSnapshot = null;

  return {
    reset() {
      accumulator = 0;
      prevSnapshot = null;
    },
    getAccumulator() {
      return accumulator;
    },
    advance(rawFrameDt) {
      const frameDt = Math.min(maxFrameDt, Math.max(0, Number.isFinite(rawFrameDt) ? rawFrameDt : 0));
      if (!shouldStep()) {
        accumulator = 0;
        prevSnapshot = null;
        onRender(frameDt, 1, 0, null);
        return { steps: 0, alpha: 1, accumulator: 0, prevSnapshot: null };
      }

      accumulator += frameDt;
      let steps = 0;
      while (accumulator >= fixedDt && steps < maxSteps) {
        if (!shouldStep()) break;
        prevSnapshot = onCapture();
        onStep(fixedDt);
        accumulator -= fixedDt;
        steps += 1;
      }

      if (steps >= maxSteps && accumulator >= fixedDt) {
        accumulator = fixedDt * 0.99;
      }

      const active = shouldStep();
      const alpha = active && prevSnapshot ? Math.max(0, Math.min(1, accumulator / fixedDt)) : 1;
      onRender(frameDt, alpha, steps, active ? prevSnapshot : null);
      return { steps, alpha, accumulator, prevSnapshot: active ? prevSnapshot : null };
    },
  };
}
