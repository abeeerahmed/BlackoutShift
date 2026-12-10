import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from './map.js';
import {
  MINIMAP_RADAR_RADIUS_TILES,
  collectMinimapMonsterBlips,
  summarizeMinimapThreats,
  computeMinimapTransform,
  computeRadarSweepState,
  computeSweepBlipBoost,
  getMonsterBlipStyle,
} from './minimap.js';

test('collectMinimapMonsterBlips limits passive radar to close quarters so Sonar reveals mid and long-range threats', () => {
  const player = { x: 10 * TILE, y: 10 * TILE, aimAngle: 0 };
  const monsters = [
    { id: 'near_stalker', type: 'stalker', x: 13 * TILE, y: 10 * TILE, state: 'patrol', pingTimer: 0, vx: 40, vy: 0 },
    { id: 'mid_unscanned_stalker', type: 'stalker', x: 18 * TILE, y: 10 * TILE, state: 'patrol', pingTimer: 0 },
    { id: 'far_stalker', type: 'stalker', x: 30 * TILE, y: 10 * TILE, state: 'patrol', pingTimer: 0 },
    { id: 'remote_sonar', type: 'watcher', x: 24 * TILE, y: 10 * TILE, state: 'patrol', pingTimer: 3.5 },
    { id: 'chasing_husk', type: 'husk', x: 19 * TILE, y: 10 * TILE, state: 'chase', pingTimer: 0 },
    { id: 'disguised_mid_lurker', type: 'lurker', x: 13.5 * TILE, y: 10 * TILE, state: 'disguised', pingTimer: 0 },
    { id: 'disguised_scanned_lurker', type: 'lurker', x: 16 * TILE, y: 10 * TILE, state: 'disguised', pingTimer: 4.0 },
    { id: 'disguised_close_lurker', type: 'lurker', x: 11.8 * TILE, y: 10 * TILE, state: 'disguised', pingTimer: 0 },
  ];

  const blips = collectMinimapMonsterBlips(monsters, player);
  const byId = new Map(blips.map((b) => [b.id, b]));

  assert.equal(byId.has('near_stalker'), true);
  assert.equal(byId.get('near_stalker').source, 'proximity');
  assert.equal(byId.get('near_stalker').threat, 'critical');
  assert.equal(byId.get('near_stalker').heading, 0);

  // Mid-range & far patrolling threats stay hidden until Sonar or CCTV scans them
  assert.equal(byId.has('mid_unscanned_stalker'), false);
  assert.equal(byId.has('far_stalker'), false);
  assert.equal(byId.has('disguised_mid_lurker'), false);
  assert.equal(byId.has('disguised_close_lurker'), true);
  assert.equal(byId.has('disguised_scanned_lurker'), true);
  assert.equal(byId.get('disguised_scanned_lurker').source, 'sonar');

  assert.equal(byId.has('remote_sonar'), true);
  assert.equal(byId.get('remote_sonar').source, 'sonar');
  assert.equal(byId.get('remote_sonar').isNearby, false);

  assert.equal(byId.has('chasing_husk'), true);
  assert.equal(byId.get('chasing_husk').source, 'chase');
  assert.equal(byId.get('chasing_husk').threat, 'chase');

  // CCTV reveals even distant patrolling monsters
  const cctvBlips = collectMinimapMonsterBlips(monsters, player, { cctvRevealTimer: 5 });
  assert.equal(cctvBlips.some((b) => b.id === 'far_stalker' && b.source === 'cctv'), true);
});

test('summarizeMinimapThreats prioritizes chase > critical > near > ping > clear', () => {
  assert.equal(summarizeMinimapThreats([]).statusText, 'CLEAR');
  assert.equal(summarizeMinimapThreats([]).dangerLevel, 'clear');

  const pingOnly = summarizeMinimapThreats([
    { distTiles: 18, isNearby: false, threat: 'remote' },
  ]);
  assert.equal(pingOnly.dangerLevel, 'ping');
  assert.equal(pingOnly.statusText, '1 PING');

  const nearSummary = summarizeMinimapThreats([
    { distTiles: 8.5, isNearby: true, threat: 'near' },
    { distTiles: 9.2, isNearby: true, threat: 'near' },
  ]);
  assert.equal(nearSummary.dangerLevel, 'near');
  assert.equal(nearSummary.nearbyCount, 2);
  assert.equal(nearSummary.statusText, '2 NEAR');

  const closeSummary = summarizeMinimapThreats([
    { distTiles: 3.1, isNearby: true, threat: 'critical' },
    { distTiles: 7.4, isNearby: true, threat: 'near' },
  ]);
  assert.equal(closeSummary.dangerLevel, 'critical');
  assert.equal(closeSummary.statusText, '2 CLOSE');

  const chaseSummary = summarizeMinimapThreats([
    { distTiles: 6.0, isNearby: true, threat: 'chase' },
  ]);
  assert.equal(chaseSummary.dangerLevel, 'chase');
  assert.equal(chaseSummary.statusText, 'HUNT');
});

test('computeMinimapTransform fits full sector cleanly and centers zoomed radar view clamped to map bounds', () => {
  const map = { gridW: 36, gridH: 24 };
  const playerCorner = { x: 2 * TILE, y: 2 * TILE };

  const sectorXf = computeMinimapTransform(map, playerCorner, 160, 112, 'sector');
  assert.equal(sectorXf.zoomMode, 'sector');
  assert.ok(sectorXf.scale > 0);
  assert.ok(sectorXf.offsetX >= 6);
  assert.ok(sectorXf.offsetY >= 6);

  const radarXf = computeMinimapTransform(map, playerCorner, 160, 112, 'radar');
  assert.equal(radarXf.zoomMode, 'radar');
  assert.ok(radarXf.scale > sectorXf.scale);
  // Clamped so top-left of map never leaves wasted void outside viewport
  assert.ok(radarXf.offsetX <= 80);
  assert.ok(radarXf.offsetY <= 56);

  // Distinct species styles
  assert.equal(getMonsterBlipStyle({ type: 'warden' }).shape, 'boss');
  assert.equal(getMonsterBlipStyle({ type: 'watcher' }).shape, 'triangle');
  assert.equal(MINIMAP_RADAR_RADIUS_TILES > 0, true);
});

test('computeRadarSweepState sweeps smoothly across canvas and accelerates under active threats', () => {
  const s0 = computeRadarSweepState(0.2, 160, 112, 'clear');
  const s1 = computeRadarSweepState(1.2, 160, 112, 'clear');
  assert.ok(s1.lineX > s0.lineX, 'sweep line should advance left-to-right over time');
  assert.ok(s1.radialAngle > s0.radialAngle, 'radial arm should rotate smoothly');
  assert.equal(s0.palette.rgb, '56, 189, 248');

  const nearSweep = computeRadarSweepState(0.5, 160, 112, 'near');
  const chaseSweep = computeRadarSweepState(0.5, 160, 112, 'chase');
  assert.ok(chaseSweep.periodSec < nearSweep.periodSec && nearSweep.periodSec < s0.periodSec);
  assert.equal(nearSweep.palette.rgb, '245, 158, 11');
  assert.equal(chaseSweep.palette.rgb, '244, 63, 94');
});

test('computeSweepBlipBoost peaks on the leading scanline and decays smoothly behind it', () => {
  assert.equal(computeSweepBlipBoost(85, 80, 30), 0, 'ahead of scanline should not boost');
  assert.equal(computeSweepBlipBoost(80, 80, 30), 1, 'exact scanline crossing should peak at 1');
  const mid = computeSweepBlipBoost(65, 80, 30);
  assert.ok(mid > 0.2 && mid < 0.7, `expected mid-trail decay, got ${mid}`);
  assert.equal(computeSweepBlipBoost(45, 80, 30), 0, 'beyond trail width should decay to 0');
});
