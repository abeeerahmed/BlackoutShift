import test from 'node:test';
import assert from 'node:assert/strict';
import { BACKUP_PREFIX, decodeSaveBackup, encodeSaveBackup } from './saveBackup.js';
import { sanitizeSave } from './upgrades.js';

test('encodeSaveBackup and decodeSaveBackup round-trip progression accurately', () => {
  const original = sanitizeSave({
    bankedCash: 1420,
    relicCores: 9,
    bestSector: 5,
    totalExtracts: 11,
    equippedSuit: 'engineer',
    ownedSuits: { scavenger: true, medic: true, engineer: true },
    upgrades: { lens: 2, boots: 3, exo: 1, decoys: 2, sonar: 1 },
  });

  const code = encodeSaveBackup(original, '1.1.0');
  assert.ok(code.startsWith(BACKUP_PREFIX));

  const decoded = decodeSaveBackup(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.meta.app, '1.1.0');
  assert.equal(decoded.save.bankedCash, 1420);
  assert.equal(decoded.save.relicCores, 9);
  assert.equal(decoded.save.bestSector, 5);
  assert.equal(decoded.save.equippedSuit, 'engineer');
  assert.equal(decoded.save.upgrades.boots, 3);
});

test('decodeSaveBackup rejects corrupted, oversized, or wrong-prefix codes safely', () => {
  assert.equal(decodeSaveBackup('').ok, false);
  assert.equal(decodeSaveBackup('NOT_VALID_CODE').ok, false);
  assert.equal(decodeSaveBackup('BKS1:%%%bad-base64%%%').ok, false);
  assert.equal(decodeSaveBackup(`BKS1:${'A'.repeat(40000)}`).ok, false);

  // Tampered values inside valid envelope are clamped/sanitized cleanly
  const tampered = `BKS1:${Buffer.from(JSON.stringify({ v: 1, save: { bankedCash: -999, upgrades: { lens: 99 }, equippedSuit: 'specops', ownedSuits: { specops: false } } }), 'utf8').toString('base64')}`;
  const res = decodeSaveBackup(tampered);
  assert.equal(res.ok, true);
  assert.equal(res.save.bankedCash, 0);
  assert.equal(res.save.upgrades.lens, 5);
  assert.equal(res.save.equippedSuit, 'scavenger');
});
