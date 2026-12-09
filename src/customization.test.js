import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CUSTOMIZATION,
  sanitizeCustomization,
  getCustomizationVisuals,
  isCustomizationUnlocked,
  tryUnlockCustomization,
  equipCustomization,
} from './customization.js';
import { sanitizeSave } from './upgrades.js';

test('sanitizeCustomization preserves defaults and rejects unknown or unowned ids', () => {
  const clean = sanitizeCustomization({
    suit: 'nonexistent',
    visor: 'gold_cmd', // not unlocked
    beam: 'cold_xenon',
    unlocked: {
      suit: ['default', 'fake_id'],
      beam: ['cold_xenon'],
    },
  });

  assert.equal(clean.suit, DEFAULT_CUSTOMIZATION.suit);
  assert.equal(clean.visor, DEFAULT_CUSTOMIZATION.visor);
  assert.equal(clean.beam, 'cold_xenon');
  assert.deepEqual(clean.unlocked.suit, ['default']);
  assert.ok(clean.unlocked.beam.includes('tungsten'));
  assert.ok(clean.unlocked.beam.includes('cold_xenon'));
});

test('tryUnlockCustomization deducts bankedCash and relicCores, unlocks, equips, and validates funds', () => {
  const save = sanitizeSave({ bankedCash: 200, relicCores: 0 });

  // Too expensive in cash
  const failCash = tryUnlockCustomization(save, 'beam', 'cold_xenon'); // $260
  assert.equal(failCash.ok, false);
  assert.equal(failCash.reason, 'insufficient_funds');
  assert.equal(save.bankedCash, 200);

  // Affordable beam ($180, 0 cores)
  const okBeam = tryUnlockCustomization(save, 'beam', 'phosphor_nvg');
  assert.equal(okBeam.ok, true);
  assert.equal(save.bankedCash, 20);
  assert.equal(save.customization.beam, 'phosphor_nvg');
  assert.equal(isCustomizationUnlocked(save, 'beam', 'phosphor_nvg'), true);

  // Core-gated visor fails without cores
  save.bankedCash = 999;
  const failCore = tryUnlockCustomization(save, 'visor', 'threat_crimson'); // 1 core
  assert.equal(failCore.ok, false);
  assert.equal(failCore.reason, 'insufficient_cores');

  // With 1 core, succeeds
  save.relicCores = 1;
  const okVisor = tryUnlockCustomization(save, 'visor', 'threat_crimson');
  assert.equal(okVisor.ok, true);
  assert.equal(save.relicCores, 0);
  assert.equal(save.customization.visor, 'threat_crimson');

  // Equip back to default
  assert.equal(equipCustomization(save, 'beam', 'tungsten'), true);
  assert.equal(save.customization.beam, 'tungsten');
  assert.equal(equipCustomization(save, 'beam', 'ultraviolet'), false);

  const vis = getCustomizationVisuals(save.customization);
  assert.equal(vis.beam.id, 'tungsten');
  assert.equal(vis.visor.id, 'threat_crimson');
});
