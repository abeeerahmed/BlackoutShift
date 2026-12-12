import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BELT_PRESET_DEFS,
  applyBeltPreset,
  computeDirectionalThreatCues,
  computeOverQuotaMeter,
  getActiveAnomalyModifiers,
  pickMidShiftAnomaly,
  restockBeltFromStash,
  stepBoltPhysics,
} from './gameplayCraft.js';
import { sanitizeSave } from './upgrades.js';

test('computeDirectionalThreatCues prioritizes nearest chasing/offscreen threats and filters disguised lurkers', () => {
  const state = {
    player: { x: 500, y: 500 },
    monsters: [
      { id: 1, type: 'stalker', x: 850, y: 500, state: 'CHASE' },
      { id: 2, type: 'watcher', x: 500, y: 180, state: 'PATROL' },
      { id: 3, type: 'lurker', x: 560, y: 500, state: 'disguised', disguised: true },
      { id: 4, type: 'warden', x: 1080, y: 500, state: 'ALERT', roarTimer: 0.5 },
      { id: 5, type: 'husk', x: 500, y: 2400, state: 'PATROL' },
    ],
  };

  const cues = computeDirectionalThreatCues(state, 1280, 720, 100, 200, 1);
  assert.ok(cues.length >= 2 && cues.length <= 3);
  assert.equal(cues.some((c) => c.type === 'lurker'), false);
  assert.equal(cues.some((c) => c.type === 'husk'), false);
  assert.equal(cues[0].isChasing, true);
  assert.ok(cues[0].urgency >= cues[1].urgency);
});

test('stepBoltPhysics produces parabolic arc, ricochets once off wall, and lands cleanly', () => {
  const bolt = { x: 100, y: 100, vx: 400, vy: 0, life: 0.55, maxLife: 0.55 };
  // Free flight step -> parabolic z > 0
  const freeRes = stepBoltPhysics(bolt, {}, 0.04, (_m, x, y) => ({ x, y }));
  assert.equal(freeRes.ricocheted, false);
  assert.equal(freeRes.landed, false);
  assert.ok(bolt.z > 0);
  assert.ok(bolt.trail.length === 1);

  // Wall collision on X -> ricochets once and reverses vx
  const hitRes = stepBoltPhysics(bolt, {}, 0.04, (_m, x, y) => ({ x: Math.min(120, x), y }));
  assert.equal(hitRes.ricocheted, true);
  assert.equal(hitRes.landed, false);
  assert.equal(bolt.bounces, 1);
  assert.ok(bolt.vx < 0);

  // Second wall hit or life expiry -> lands
  bolt.life = 0.01;
  const landRes = stepBoltPhysics(bolt, {}, 0.04, (_m, x, y) => ({ x, y }));
  assert.equal(landRes.landed, true);
  assert.equal(bolt.z, 0);
});

test('computeOverQuotaMeter tracks 0-100%, 100-150%, 150-200%, and 200%+ milestones cleanly', () => {
  const c50 = computeOverQuotaMeter(100, 200);
  assert.equal(c50.stage, 'collecting');
  assert.equal(c50.barFillPct, 50);
  assert.equal(c50.overdriveMode, false);

  const c110 = computeOverQuotaMeter(220, 200);
  assert.equal(c110.stage, 'met');
  assert.equal(c110.overdriveMode, true);
  assert.equal(c110.badgeText, 'LIFT READY');

  const c160 = computeOverQuotaMeter(320, 200);
  assert.equal(c160.stage, 'overdrive');
  assert.equal(c160.badgeText, '150% +35%$');

  const c210 = computeOverQuotaMeter(420, 200);
  assert.equal(c210.stage, 'apex');
  assert.equal(c210.barFillPct, 100);
});

test('pickMidShiftAnomaly and getActiveAnomalyModifiers support Sector 02+ tactical anomalies', () => {
  const fakeMap = {
    loot: [
      { id: 1, x: 200, y: 300, value: 45, collected: false },
      { id: 2, x: 700, y: 900, value: 165, collected: false },
    ],
  };

  // Force tactical pool (first rng < 0.62) and pick vault_override (index 2 => ~0.85)
  let step = 0;
  const seqRng = () => [0.1, 0.85][step++] ?? 0.5;
  const ev = pickMidShiftAnomaly(2, seqRng, fakeMap, { x: 100, y: 100 });
  assert.equal(ev.kind, 'vault_override');
  assert.equal(ev.targetX, 700);
  assert.equal(ev.targetValue, 165);

  const mods = getActiveAnomalyModifiers(ev);
  assert.deepEqual(mods.vaultMarker, { x: 700, y: 900, value: 165 });

  const blackoutMods = getActiveAnomalyModifiers({ kind: 'blackout_flicker' });
  assert.equal(blackoutMods.noiseMult, 0.6);

  const surgeMods = getActiveAnomalyModifiers({ kind: 'power_surge' });
  assert.equal(surgeMods.beamRangeMult, 1.18);
  assert.equal(surgeMods.revealLootGlints, true);
});

test('applyBeltPreset and restockBeltFromStash move gadgets cleanly without losing items', () => {
  const save = sanitizeSave({});
  save.inventory = { flare: 1, cell: 1, emp: 0, adrenaline: 0, sensor: 0, smoke: 0 };
  save.stash = { flare: 1, cell: 1, emp: 2, adrenaline: 1, sensor: 1, smoke: 2 };

  assert.equal(BELT_PRESET_DEFS.length, 3);
  const res = applyBeltPreset(save, 'boss');
  assert.equal(res.ok, true);
  assert.equal(res.beltUsed, res.beltCap);
  assert.ok((save.inventory.emp || 0) >= 1);
  assert.ok((save.inventory.flare || 0) >= 1);

  // Simulate consuming 1 EMP & 1 Flare in a shift, then restocking from stash
  save.inventory.emp = 0;
  save.inventory.flare = 0;
  const desired = { emp: 1, flare: 1, adrenaline: 1 };
  const restock = restockBeltFromStash(save, desired);
  assert.ok(restock.restocked >= 2);
  assert.equal(save.inventory.emp, 1);
  assert.equal(save.inventory.flare, 1);
});
