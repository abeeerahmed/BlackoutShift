import test from 'node:test';
import assert from 'node:assert/strict';
import { getPlayerFrame } from './animator.js';

test('getPlayerFrame selects idle, walk, run, crouch, back-facing rows and horizontal flipX accurately', () => {
  const idleRight = getPlayerFrame({ aimAngle: 0, vx: 0, vy: 0, walkPhase: 0, crouching: false, sprinting: false }, 0.5);
  assert.equal(idleRight.row, 0);
  assert.equal(idleRight.flipX, false);
  assert.ok(idleRight.col >= 0 && idleRight.col < 6);

  const walkLeft = getPlayerFrame({ aimAngle: Math.PI, vx: -120, vy: 0, walkPhase: 2.1, crouching: false, sprinting: false }, 1.0);
  assert.equal(walkLeft.row, 1);
  assert.equal(walkLeft.flipX, true);
  assert.ok(walkLeft.col >= 0 && walkLeft.col < 6);

  const runRight = getPlayerFrame({ aimAngle: 0.2, vx: 220, vy: 20, walkPhase: 3.4, crouching: false, sprinting: true }, 1.2);
  assert.equal(runRight.row, 2);
  assert.equal(runRight.flipX, false);

  const crouchSneak = getPlayerFrame({ aimAngle: Math.PI * 0.9, vx: -60, vy: 0, walkPhase: 1.5, crouching: true, sprinting: false }, 1.4);
  assert.equal(crouchSneak.row, 3);
  assert.equal(crouchSneak.flipX, true);

  const facingNorth = getPlayerFrame({ aimAngle: -Math.PI / 2, vx: 0, vy: -110, walkPhase: 1.8, crouching: false, sprinting: false }, 1.6);
  assert.equal(facingNorth.row, 4);
  assert.equal(facingNorth.flipX, false);
});
