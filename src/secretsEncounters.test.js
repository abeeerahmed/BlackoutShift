import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RARE_RELIC_CATALOG,
  HIDDEN_DOCUMENT_CATALOG,
  RARE_MONSTER_VARIANTS,
  pickRareRelic,
  pickHiddenDocuments,
  maybeMutateMonsterVariant,
} from './secretsEncounters.js';
import { createRng } from './rng.js';

test('pickRareRelic scales value with sector and avoids prototype-only relic', () => {
  const r1 = pickRareRelic(1, createRng('relic-s1'));
  const r5 = pickRareRelic(5, createRng('relic-s1'));
  assert.notEqual(r1.id, 'aegis_prototype');
  assert.ok(RARE_RELIC_CATALOG.some((r) => r.id === r1.id));
  assert.ok(r5.value > r1.value, 'Higher sectors should increase rare relic value');
});

test('pickHiddenDocuments prioritizes uncollected field documents before repeating', () => {
  const collected = {};
  for (const doc of HIDDEN_DOCUMENT_CATALOG.slice(0, 6)) {
    collected[doc.id] = true;
  }
  const picked = pickHiddenDocuments(2, createRng('doc-pick'), collected);
  assert.equal(picked.length, 2);
  const pickedIds = new Set(picked.map((d) => d.id));
  assert.equal(pickedIds.size, 2);
  for (const d of picked) {
    assert.equal(Boolean(collected[d.id]), false, `Expected uncollected doc, got ${d.id}`);
  }
});

test('maybeMutateMonsterVariant mutates standard monsters with anomaly traits and never mutates bosses', () => {
  const boss = { type: 'warden', isBoss: true, patrolSpeed: 100, chaseSpeed: 160 };
  assert.equal(maybeMutateMonsterVariant(boss, 4, () => 0, false), null);
  assert.equal(boss.isRareVariant, undefined);

  const husk = { type: 'husk', isBoss: false, patrolSpeed: 100, chaseSpeed: 160 };
  const mutated = maybeMutateMonsterVariant(husk, 3, () => 0.1, false);
  assert.ok(mutated);
  assert.equal(husk.isRareVariant, true);
  assert.equal(husk.variantId, RARE_MONSTER_VARIANTS.husk.variantId);
  assert.ok(husk.batteryDrainAura > 0);
  assert.ok(husk.chaseSpeed > 160);

  // Second monster should not mutate when alreadyMutated=true
  const stalker = { type: 'stalker', isBoss: false, patrolSpeed: 100, chaseSpeed: 160 };
  assert.equal(maybeMutateMonsterVariant(stalker, 3, () => 0, true), null);
});
