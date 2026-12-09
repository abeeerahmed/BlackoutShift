import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCameraBounds,
  computeClampedBlitRect,
  createSpatialGrid,
  getDprForQuality,
  getQualityProfile,
  isInCameraBounds,
  makeFlashlightConeKey,
  makeGazeCacheKey,
  shouldRebuildStaticMapLayer,
  shouldReuseFlashlightCone,
  shouldReuseGazeCone,
} from './renderPerf.js';

test('adaptive DPR and quality profiles respect low/med/high/ultra caps', () => {
  assert.equal(getDprForQuality('low', 3.0), 1.0);
  assert.equal(getDprForQuality('med', 3.0), 1.25);
  assert.equal(getDprForQuality('high', 3.0), 1.5);
  assert.equal(getDprForQuality('ultra', 3.0), 2.0);
  assert.equal(getDprForQuality('high', 1.0), 1.0);
  assert.equal(getQualityProfile('ultra').darkScale, 0.75);
  assert.equal(getQualityProfile('unknown').id, 'high');
});

test('camera bounds culling includes overlapping radii and excludes distant objects', () => {
  const bounds = computeCameraBounds(100, 200, 800, 600, 64);
  assert.equal(isInCameraBounds(500, 500, 16, bounds), true);
  assert.equal(isInCameraBounds(20, 200, 20, bounds), true); // 20 + 20 >= 36
  assert.equal(isInCameraBounds(10, 200, 10, bounds), false); // 10 + 10 < 36
  assert.equal(isInCameraBounds(1100, 950, 32, bounds), false);
});

test('spatial grid indexes multi-cell light radii and clears cleanly between frames', () => {
  const grid = createSpatialGrid(192);
  const flareA = { id: 'a', x: 190, y: 190, radius: 140 };
  const flareB = { id: 'b', x: 900, y: 900, radius: 120 };

  grid.insertCircle(flareA.x, flareA.y, flareA.radius, flareA);
  grid.insertCircle(flareB.x, flareB.y, flareB.radius, flareB);

  // Near cell boundary (200, 200) should still find flareA centered at (190, 190)
  const nearBoundary = grid.queryCell(250, 250);
  assert.equal(nearBoundary.includes(flareA), true);
  assert.equal(nearBoundary.includes(flareB), false);

  const farEmpty = grid.queryCell(550, 550);
  assert.equal(farEmpty.length, 0);

  grid.clear();
  assert.equal(grid.queryCell(250, 250).length, 0);
});

test('Watcher gaze cone cache reuses geometry when stationary and segments unchanged', () => {
  const segsV1 = [{ x1: 0, y1: 0, x2: 48, y2: 0 }];
  const segsV2 = [{ x1: 0, y1: 0, x2: 48, y2: 0 }];
  const cacheEntry = {
    key: makeGazeCacheKey(240, 320, 0.5),
    segsRef: segsV1,
    verts: [
      { x: 240, y: 320 },
      { x: 300, y: 340 },
      { x: 280, y: 380 },
    ],
  };

  assert.equal(shouldReuseGazeCone(cacheEntry, 240.1, 320.1, 0.5002, segsV1), true);
  assert.equal(shouldReuseGazeCone(cacheEntry, 245, 320, 0.5, segsV1), false);
  assert.equal(shouldReuseGazeCone(cacheEntry, 240, 320, 0.8, segsV1), false);
  assert.equal(shouldReuseGazeCone(cacheEntry, 240, 320, 0.5, segsV2), false);
});

test('player flashlight cone cache reuses geometry only when pose, beam, and segments match', () => {
  const segsV1 = [{ x1: 0, y1: 0, x2: 48, y2: 0 }];
  const segsV2 = [{ x1: 0, y1: 0, x2: 48, y2: 0 }];
  const cacheEntry = {
    key: makeFlashlightConeKey(120, 180, 1.25, 0.45, 340),
    segsRef: segsV1,
    verts: [
      { x: 120, y: 180 },
      { x: 260, y: 210 },
      { x: 230, y: 290 },
    ],
  };

  assert.equal(shouldReuseFlashlightCone(cacheEntry, 120.05, 180.04, 1.2502, 0.4501, 340.1, segsV1), true);
  assert.equal(shouldReuseFlashlightCone(cacheEntry, 122, 180, 1.25, 0.45, 340, segsV1), false);
  assert.equal(shouldReuseFlashlightCone(cacheEntry, 120, 180, 1.25, 0.25, 340, segsV1), false);
  assert.equal(shouldReuseFlashlightCone(cacheEntry, 120, 180, 1.25, 0.45, 420, segsV1), false);
  assert.equal(shouldReuseFlashlightCone(cacheEntry, 120, 180, 1.25, 0.45, 340, segsV2), false);
});

test('static map layer cache rebuilds on new map or late-loaded biome/props texture arrival', () => {
  const mapA = { width: 28, height: 22 };
  const mapB = { width: 28, height: 22 };
  const floorImg = { id: 'floor' };
  const wallTopImg = { id: 'top' };
  const wallFrontImg = { id: 'front' };
  const propsSheet = { id: 'props' };

  assert.equal(shouldRebuildStaticMapLayer(null, mapA, floorImg, wallTopImg, wallFrontImg, propsSheet), true);

  const cached = { mapRef: mapA, floorImg, wallTopImg, wallFrontImg, propsSheet: null };
  assert.equal(shouldRebuildStaticMapLayer(cached, mapA, floorImg, wallTopImg, wallFrontImg, null), false);
  assert.equal(shouldRebuildStaticMapLayer(cached, mapA, floorImg, wallTopImg, wallFrontImg, propsSheet), true);
  assert.equal(shouldRebuildStaticMapLayer(cached, mapB, floorImg, wallTopImg, wallFrontImg, null), true);
});

test('computeClampedBlitRect clamps to map bounds and guards out-of-bounds views', () => {
  const topLeft = computeClampedBlitRect(-40, -30, 600, 400, 1344, 1056, 64);
  assert.deepEqual(topLeft, { sx: 0, sy: 0, sw: 624, sh: 434 });

  const bottomRight = computeClampedBlitRect(1000, 800, 600, 400, 1344, 1056, 64);
  assert.deepEqual(bottomRight, { sx: 936, sy: 736, sw: 408, sh: 320 });

  const offMap = computeClampedBlitRect(2000, 2000, 400, 300, 1344, 1056, 64);
  assert.equal(offMap.sw, 0);
  assert.equal(offMap.sh, 0);
});
