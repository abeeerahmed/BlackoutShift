import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACILITY_OBJECTIVE_DEFS,
  OBJECTIVE_BY_ID,
  pickFacilityObjective,
  advanceFacilityObjective,
  formatObjectiveHudText,
} from './facilityObjectives.js';
import { createRng } from './rng.js';

test('pickFacilityObjective returns null for tutorial sector and valid randomized objectives for S01+', () => {
  assert.equal(pickFacilityObjective(0, createRng('tut')), null);

  const seenIds = new Set();
  for (let i = 0; i < 40; i++) {
    const obj = pickFacilityObjective(1 + (i % 6), createRng(`obj-seed-${i}`));
    assert.ok(obj, 'Non-tutorial sector must receive an objective');
    assert.ok(OBJECTIVE_BY_ID[obj.id], `Unknown objective id: ${obj.id}`);
    assert.equal(obj.completed, false);
    assert.equal(obj.completedCount, 0);
    assert.ok(obj.rewardCash >= OBJECTIVE_BY_ID[obj.id].rewardCash);
    seenIds.add(obj.id);
  }

  assert.equal(
    seenIds.size,
    FACILITY_OBJECTIVE_DEFS.length,
    'All 4 facility objective types should be selectable across seeds'
  );
});

test('advanceFacilityObjective tracks progress and transitions cleanly to completed state', () => {
  const obj = pickFacilityObjective(2, () => 0.01); // research_data (targetCount = 2)
  assert.equal(obj.targetCount, 2);

  const step1 = advanceFacilityObjective(obj);
  assert.equal(step1.completedNow, false);
  assert.equal(obj.completedCount, 1);
  assert.equal(obj.completed, false);

  const hudActive = formatObjectiveHudText(obj);
  assert.equal(hudActive.status, 'ACTIVE');
  assert.ok(hudActive.label.includes('1/2'));

  const step2 = advanceFacilityObjective(obj);
  assert.equal(step2.completedNow, true);
  assert.equal(obj.completedCount, 2);
  assert.equal(obj.completed, true);

  // Advancing again is a no-op
  const step3 = advanceFacilityObjective(obj);
  assert.equal(step3.completedNow, false);
  assert.equal(obj.completedCount, 2);

  const hudDone = formatObjectiveHudText(obj);
  assert.equal(hudDone.status, 'COMPLETE');
  assert.ok(hudDone.sub.includes(`+$${obj.rewardCash}`));
});
