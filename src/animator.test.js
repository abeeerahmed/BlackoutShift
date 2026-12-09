import test from 'node:test';
import assert from 'node:assert/strict';
import { getMonsterFrame, getPlayerFrame } from './animator.js';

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

test('getMonsterFrame drives 6x5 pixel atlases for Stalker, Husk, Lurker (Pod/Spider), and Warden', () => {
  const stalkerChaseLeft = getMonsterFrame({ type: 'stalker', angle: Math.PI, state: 'CHASE', vx: -90, vy: 0 }, 0.7);
  assert.equal(stalkerChaseLeft.row, 2);
  assert.equal(stalkerChaseLeft.flipX, true);
  assert.ok(stalkerChaseLeft.col >= 0 && stalkerChaseLeft.col < 6);

  const stalkerBash = getMonsterFrame({ type: 'stalker', angle: 0, state: 'CHASE', bashing: true }, 0.4);
  assert.equal(stalkerBash.row, 3);
  assert.equal(stalkerBash.flipX, false);

  const huskFrozen = getMonsterFrame({ type: 'husk', angle: 0, frozen: true, state: 'PATROL' }, 2.5);
  assert.equal(huskFrozen.row, 0);
  assert.equal(huskFrozen.col, 0);

  const huskWake = getMonsterFrame({ type: 'husk', angle: Math.PI, wakeTimer: 0.4, state: 'CHASE' }, 1.1);
  assert.equal(huskWake.row, 4);
  assert.equal(huskWake.flipX, true);

  const lurkerPod = getMonsterFrame({ type: 'lurker', angle: Math.PI, disguised: true, state: 'PATROL' }, 0.9);
  assert.equal(lurkerPod.row, 0);
  assert.equal(lurkerPod.flipX, false);

  const lurkerHatch = getMonsterFrame({ type: 'lurker', angle: 0, disguised: false, wakeTimer: 0.35 }, 0.6);
  assert.equal(lurkerHatch.row, 1);

  const lurkerSpiderChase = getMonsterFrame({ type: 'lurker', angle: Math.PI, disguised: false, state: 'CHASE' }, 1.2);
  assert.equal(lurkerSpiderChase.row, 3);
  assert.equal(lurkerSpiderChase.flipX, true);

  const wardenRoar = getMonsterFrame({ type: 'warden', angle: 0, roarTimer: 0.6, state: 'CHASE' }, 0.8);
  assert.equal(wardenRoar.row, 4);
  assert.ok(wardenRoar.col >= 3 && wardenRoar.col < 6);

  const wardenStun = getMonsterFrame({ type: 'warden', angle: 0, stunTimer: 1.2, state: 'CHASE' }, 0.8);
  assert.equal(wardenStun.row, 4);
  assert.ok(wardenStun.col >= 0 && wardenStun.col < 3);

  const wardenAttack = getMonsterFrame({ type: 'warden', angle: Math.PI, bashing: true, state: 'CHASE' }, 0.5);
  assert.equal(wardenAttack.row, 3);
  assert.equal(wardenAttack.flipX, true);
});

