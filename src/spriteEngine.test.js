import test from 'node:test';
import assert from 'node:assert/strict';
import { drawArticulatedMonster, drawArticulatedPlayer } from './spriteEngine.js';

function createValidatingCtx() {
  let drawCalls = 0;
  const assertFinite = (vals, label) => {
    for (const v of vals) {
      assert.equal(typeof v, 'number', `${label} expected number, got ${typeof v}`);
      assert.ok(Number.isFinite(v), `${label} received non-finite value: ${v}`);
    }
  };
  const makeGradient = () => ({
    addColorStop(offset, color) {
      assertFinite([offset], 'addColorStop');
      assert.ok(offset >= 0 && offset <= 1, `addColorStop out of range: ${offset}`);
      assert.equal(typeof color, 'string');
    },
  });
  return {
    get drawCalls() {
      return drawCalls;
    },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save() {},
    restore() {},
    translate(x, y) { assertFinite([x, y], 'translate'); },
    rotate(a) { assertFinite([a], 'rotate'); },
    scale(x, y) { assertFinite([x, y], 'scale'); },
    beginPath() {},
    closePath() {},
    moveTo(x, y) { assertFinite([x, y], 'moveTo'); },
    lineTo(x, y) { assertFinite([x, y], 'lineTo'); },
    quadraticCurveTo(cpx, cpy, x, y) { assertFinite([cpx, cpy, x, y], 'quadraticCurveTo'); },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) { assertFinite([cp1x, cp1y, cp2x, cp2y, x, y], 'bezierCurveTo'); },
    arc(x, y, r, s, e) {
      assertFinite([x, y, r, s, e], 'arc');
      assert.ok(r >= 0, `arc negative radius: ${r}`);
    },
    ellipse(x, y, rx, ry, rot, s, e) {
      assertFinite([x, y, rx, ry, rot, s, e], 'ellipse');
      assert.ok(rx >= 0 && ry >= 0, `ellipse negative radius: ${rx}, ${ry}`);
    },
    rect(x, y, w, h) { assertFinite([x, y, w, h], 'rect'); },
    roundRect(x, y, w, h, r) {
      assertFinite([x, y, w, h], 'roundRect');
      if (typeof r === 'number') assert.ok(r >= 0);
    },
    fillRect(x, y, w, h) { assertFinite([x, y, w, h], 'fillRect'); drawCalls++; },
    strokeRect(x, y, w, h) { assertFinite([x, y, w, h], 'strokeRect'); drawCalls++; },
    fill() { drawCalls++; },
    stroke() { drawCalls++; },
    clip() {},
    setLineDash() {},
    createPattern() { return '#334155'; },
    createLinearGradient(x0, y0, x1, y1) {
      assertFinite([x0, y0, x1, y1], 'createLinearGradient');
      return makeGradient();
    },
    createRadialGradient(x0, y0, r0, x1, y1, r1) {
      assertFinite([x0, y0, r0, x1, y1, r1], 'createRadialGradient');
      assert.ok(r0 >= 0 && r1 >= 0, `radial gradient negative radius: ${r0}, ${r1}`);
      return makeGradient();
    },
  };
}

test('drawArticulatedPlayer renders all 6 operator suits across movement, crouch, sprint, and aim angles', () => {
  const suits = ['scavenger', 'medic', 'engineer', 'hazmat', 'ghost', 'specops'];
  const states = [
    { vx: 0, vy: 0, sprinting: false, crouching: false, carryWeight: 0, beamActive: false },
    { vx: 110, vy: 45, sprinting: false, crouching: false, carryWeight: 0.25, beamActive: true },
    { vx: -170, vy: -80, sprinting: true, crouching: false, carryWeight: 0.45, beamActive: true, adrenalineTimer: 3 },
    { vx: 40, vy: -30, sprinting: false, crouching: true, carryWeight: 0.1, beamActive: true, channeling: true },
  ];
  const angles = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5, 0.73];

  for (const suit of suits) {
    for (const st of states) {
      for (const aimAngle of angles) {
        const ctx = createValidatingCtx();
        drawArticulatedPlayer(
          ctx,
          {
            x: 100,
            y: 100,
            vx: st.vx,
            vy: st.vy,
            aimAngle,
            walkPhase: 1.7,
            sprinting: st.sprinting,
            crouching: st.crouching,
            carryWeight: st.carryWeight,
            adrenalineTimer: st.adrenalineTimer || 0,
            channel: st.channeling ? { progress: 0.5 } : null,
            beamMode: 'high',
          },
          st.beamActive,
          4.25,
          suit
        );
        assert.ok(ctx.drawCalls > 15, `expected rich articulated draw calls for ${suit}, got ${ctx.drawCalls}`);
      }
    }
  }
});

test('drawArticulatedMonster renders all 5 monster types across patrol, chase, frozen, disguised, waking, and bashing states', () => {
  const configs = [
    { type: 'stalker', state: 'PATROL', radius: 17 },
    { type: 'stalker', state: 'CHASE', radius: 17, bashing: true },
    { type: 'watcher', state: 'PATROL', radius: 18 },
    { type: 'watcher', state: 'CHASE', radius: 18 },
    { type: 'husk', state: 'PATROL', radius: 17, frozen: true },
    { type: 'husk', state: 'CHASE', radius: 17, wakeTimer: 0.4 },
    { type: 'lurker', state: 'PATROL', radius: 16, disguised: true },
    { type: 'lurker', state: 'CHASE', radius: 16, disguised: false, wakeTimer: 0.25 },
    { type: 'lurker', state: 'CHASE', radius: 16, disguised: false },
    { type: 'warden', state: 'PATROL', radius: 24 },
    { type: 'warden', state: 'CHASE', radius: 24, bashing: true },
  ];
  const angles = [0, 1.1, Math.PI, -1.2];

  for (const cfg of configs) {
    for (const angle of angles) {
      const ctx = createValidatingCtx();
      drawArticulatedMonster(
        ctx,
        {
          x: 200,
          y: 200,
          vx: cfg.state === 'CHASE' ? 120 : 40,
          vy: cfg.state === 'CHASE' ? -60 : 15,
          angle,
          walkPhase: 2.3,
          stunTimer: 0,
          wakeTimer: cfg.wakeTimer || 0,
          frozen: Boolean(cfg.frozen),
          disguised: Boolean(cfg.disguised),
          bashing: Boolean(cfg.bashing),
          ...cfg,
        },
        6.8
      );
      assert.ok(ctx.drawCalls >= 10, `expected rich draw calls for ${cfg.type}, got ${ctx.drawCalls}`);
    }
  }
});
