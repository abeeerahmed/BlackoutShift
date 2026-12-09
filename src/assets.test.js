import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assets,
  ensureAssetsForSector,
  loadGameAssets,
  loadJumpscareAsset,
  loadOperatorSuitAsset,
  loadSectorBiomeAssets,
} from './assets.js';

test('assets exposes diagnostics registry with expected structure', () => {
  assert.equal(Array.isArray(assets.diagnostics.failed), true);
  assert.equal(Array.isArray(assets.diagnostics.loadedUrls), true);
  assert.equal(typeof assets.diagnostics.timings, 'object');
  assert.equal(typeof assets.diagnostics.lastUpdated, 'number');
});

test('asset loaders resolve safely in headless Node environment without throwing', async () => {
  const root = await loadGameAssets({ suitId: 'scavenger', biomeId: 'bunker' });
  assert.equal(root, assets);

  const sectorRes = await ensureAssetsForSector(
    { sector: 4, biome: { id: 'reactor' }, stalkers: 1, watchers: 1, husks: 1, lurkers: 1, wardens: 1 },
    'specops'
  );
  assert.equal(sectorRes, assets);

  assert.equal(await loadSectorBiomeAssets('hospital'), null);
  assert.equal(await loadOperatorSuitAsset('ghost'), null);
  assert.equal(await loadJumpscareAsset('warden'), null);
});
