import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRadialDeadzone, pollGamepadInput } from './gamepad.js';

test('applyRadialDeadzone zeroes drift inside deadzone and rescales smoothly to 1', () => {
  const drift = applyRadialDeadzone(0.08, -0.1, 0.2);
  assert.equal(drift.mag, 0);
  assert.equal(drift.x, 0);
  assert.equal(drift.y, 0);

  const fullRight = applyRadialDeadzone(1, 0, 0.2);
  assert.ok(Math.abs(fullRight.x - 1) < 1e-6);
  assert.equal(fullRight.y, 0);
  assert.ok(Math.abs(fullRight.mag - 1) < 1e-6);
});

test('pollGamepadInput maps sticks, held sprint, and one-shot edge triggers without repeating', () => {
  const mkButtons = (downIndices = []) =>
    Array.from({ length: 16 }, (_, idx) => ({ pressed: downIndices.includes(idx), value: downIndices.includes(idx) ? 1 : 0 }));

  const pad1 = {
    connected: true,
    axes: [0.8, 0, 0, -0.9],
    buttons: mkButtons([0, 5, 12]), // A interact, RB sprint, D-Pad up (flare)
  };
  const frame1 = pollGamepadInput(pad1, {});
  assert.equal(frame1.active, true);
  assert.ok(frame1.mx > 0.7);
  assert.ok(Math.abs(frame1.aimAngle + Math.PI / 2) < 1e-4);
  assert.equal(frame1.sprint, true);
  assert.equal(frame1.edges.interact, true);
  assert.equal(frame1.edges.gadget, 'flare');

  // Holding same buttons on frame 2 must not re-fire one-shot edges
  const frame2 = pollGamepadInput(pad1, frame1.nextPressed);
  assert.equal(frame2.sprint, true);
  assert.equal(frame2.edges.interact, false);
  assert.equal(frame2.edges.gadget, null);

  // Disconnected pad returns safe neutral state
  const disconnected = pollGamepadInput({ connected: false }, frame2.nextPressed);
  assert.equal(disconnected.active, false);
  assert.equal(disconnected.mx, 0);
});
