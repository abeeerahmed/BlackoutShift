import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIXED_DT,
  MAX_CATCHUP_STEPS,
  applyRenderInterpolation,
  captureSimulationSnapshot,
  createFixedTimestepLoop,
  lerpAngle,
  resetRenderInterpolation,
} from './gameLoop.js';

test('fixed timestep eliminates slow-motion at 20 FPS and 10 FPS', () => {
  for (const fps of [60, 30, 20, 10]) {
    let simTime = 0;
    let totalSteps = 0;
    const loop = createFixedTimestepLoop({
      onStep: (dt) => {
        simTime += dt;
        totalSteps += 1;
      },
    });
    const frameDt = 1 / fps;
    for (let i = 0; i < fps; i++) {
      loop.advance(frameDt);
    }
    const simulatedWithRemainder = simTime + loop.getAccumulator();
    assert.ok(
      Math.abs(simulatedWithRemainder - 1.0) < 0.002,
      `Expected ~1.0s simulated at ${fps} FPS, got ${simulatedWithRemainder} (steps=${totalSteps})`
    );
    assert.ok(totalSteps >= 59 && totalSteps <= 61, `Expected ~60 steps/sec at ${fps} FPS, got ${totalSteps}`);
  }
});

test('extreme frame spikes clamp catch-up steps to avoid spiral of death', () => {
  let stepsInSpike = 0;
  const loop = createFixedTimestepLoop({
    onStep: () => {
      stepsInSpike += 1;
    },
  });
  const res = loop.advance(4.5);
  assert.equal(stepsInSpike, MAX_CATCHUP_STEPS);
  assert.equal(res.steps, MAX_CATCHUP_STEPS);
  assert.ok(loop.getAccumulator() < FIXED_DT);
});

test('interpolates between previous and current simulation snapshots at >60 FPS', () => {
  const state = {
    player: { x: 100, y: 200, aimAngle: 0, visualAngle: 0 },
    monsters: [{ id: 'm1', x: 300, y: 400, angle: Math.PI - 0.1, visualAngle: Math.PI - 0.1 }],
    bolts: [{ x: 50, y: 60 }],
  };

  let renderAlphaSeen = -1;
  const loop = createFixedTimestepLoop({
    onCapture: () => captureSimulationSnapshot(state),
    onStep: () => {
      state.player.x += 12;
      state.player.y += 6;
      state.player.aimAngle = 0.2;
      state.player.visualAngle = 0.2;
      state.monsters[0].x -= 10;
      state.monsters[0].angle = -Math.PI + 0.1;
      state.monsters[0].visualAngle = -Math.PI + 0.1;
      state.bolts[0].x += 20;
    },
    onRender: (_dt, alpha, _steps, prevSnap) => {
      renderAlphaSeen = alpha;
      applyRenderInterpolation(state, prevSnap, alpha);
    },
  });

  // First 120Hz frame (accumulator = 0.5 * FIXED_DT): no step yet, alpha = 1 because no prevSnapshot
  loop.advance(FIXED_DT * 0.5);
  assert.equal(state.player.renderX, 100);

  // Second 120Hz frame (accumulator crosses FIXED_DT -> steps once, remainder = 0)
  loop.advance(FIXED_DT * 0.5);
  assert.equal(renderAlphaSeen, 0);
  assert.equal(state.player.x, 112);
  assert.equal(state.player.renderX, 100);

  // Third 120Hz frame (accumulator = 0.5 * FIXED_DT -> no step, interpolates halfway)
  loop.advance(FIXED_DT * 0.5);
  assert.ok(Math.abs(renderAlphaSeen - 0.5) < 1e-6);
  assert.ok(Math.abs(state.player.renderX - 106) < 1e-6);
  assert.ok(Math.abs(state.player.renderY - 203) < 1e-6);
  assert.ok(Math.abs(state.monsters[0].renderX - 295) < 1e-6);
  assert.ok(Math.abs(state.bolts[0].renderX - 60) < 1e-6);

  // Shortest-arc wraparound crosses +/-PI rather than sweeping 2*PI
  const wrapped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(wrapped) - Math.PI) < 0.001);

  resetRenderInterpolation(state);
  assert.equal(state.player.renderX, state.player.x);
});

test('large teleports snap immediately without smearing across walls', () => {
  const state = {
    player: { x: 100, y: 100, aimAngle: 0, visualAngle: 0 },
    monsters: [],
    bolts: [],
  };
  const snap = captureSimulationSnapshot(state);
  state.player.x = 500;
  state.player.y = 500;
  applyRenderInterpolation(state, snap, 0.5);
  assert.equal(state.player.renderX, 500);
  assert.equal(state.player.renderY, 500);
});
