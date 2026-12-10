import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from './map.js';
import {
  FOG_EXPLORED,
  FOG_UNEXPLORED,
  FOG_VISIBLE,
  computeExplorationStats,
  getTileFogState,
  isFogFrontierTile,
  revealFogOfWar,
} from './fogOfWar.js';

function makeCorridorMap() {
  // 14x7 map with a horizontal corridor along y=2 (x=1..12) and a separate walled-off room at y=5 (x=1..12)
  const gw = 14;
  const gh = 7;
  const grid = Array.from({ length: gh }, () => new Array(gw).fill(1));
  for (let x = 1; x <= 12; x++) {
    grid[2][x] = 0; // Main corridor
    grid[5][x] = 0; // Parallel corridor separated by solid walls at y=3 and y=4
  }
  return {
    gridW: gw,
    gridH: gh,
    grid,
    explored: new Uint8Array(gw * gh),
    visible: new Uint8Array(gw * gh),
  };
}

test('revealFogOfWar reveals corridor floors and flanking walls while keeping distant and walled-off corridors shrouded', () => {
  const map = makeCorridorMap();
  const player = { x: 2.5 * TILE, y: 2.5 * TILE, aimAngle: 0, flashlightOn: false };

  const res = revealFogOfWar(map, player, { walkRadiusTiles: 2.2 });
  assert.ok(res.newlyRevealed > 0, 'initial position should reveal corridor tiles');
  assert.equal(getTileFogState(map, 2, 2), FOG_VISIBLE, 'player tile must be actively visible');
  assert.equal(getTileFogState(map, 4, 2), FOG_VISIBLE, 'corridor within walk radius should be visible');

  // Bordering corridor walls above & below revealed corridor tiles must also be revealed
  assert.equal(getTileFogState(map, 2, 1), FOG_VISIBLE, 'north corridor wall should reveal automatically');
  assert.equal(getTileFogState(map, 2, 3), FOG_VISIBLE, 'south corridor wall should reveal automatically');

  // Distant corridor and parallel walled-off room must stay unexplored fog
  assert.equal(getTileFogState(map, 11, 2), FOG_UNEXPLORED, 'far end of corridor must remain unexplored fog');
  assert.equal(getTileFogState(map, 2, 5), FOG_UNEXPLORED, 'room behind solid walls must remain unexplored fog');
});

test('walking through corridors persistently expands explored memory while active vision moves with player', () => {
  const map = makeCorridorMap();
  const player = { x: 2.5 * TILE, y: 2.5 * TILE, aimAngle: 0, flashlightOn: false };

  revealFogOfWar(map, player, { walkRadiusTiles: 2.2 });
  const statsStart = computeExplorationStats(map);

  // Walk down the corridor step by step
  for (let x = 3.5; x <= 10.5; x += 1.0) {
    player.x = x * TILE;
    revealFogOfWar(map, player, { walkRadiusTiles: 2.2 });
  }
  const statsEnd = computeExplorationStats(map);

  assert.ok(
    statsEnd.exploredWalkable > statsStart.exploredWalkable,
    `walking should increase explored tiles (${statsStart.exploredWalkable} -> ${statsEnd.exploredWalkable})`
  );
  assert.ok(statsEnd.exploredPct > statsStart.exploredPct, 'explored percentage should increase');

  // Start of corridor stays explored (memory), not re-shrouded, while current position is actively visible
  assert.equal(getTileFogState(map, 2, 2), FOG_EXPLORED, 'visited start of corridor should remain explored memory');
  assert.equal(getTileFogState(map, 10, 2), FOG_VISIBLE, 'current corridor position should be actively visible');
  assert.equal(getTileFogState(map, 10, 5), FOG_UNEXPLORED, 'unvisited parallel corridor must remain fogged');
});

test('flashlight beam extends corridor reveal along aim direction and frontier detection marks fog border accurately', () => {
  const map = makeCorridorMap();
  const player = { x: 2.5 * TILE, y: 2.5 * TILE, aimAngle: 0, flashlightOn: true };

  revealFogOfWar(map, player, {
    walkRadiusTiles: 2.0,
    flashlightOn: true,
    beamRange: 5.5 * TILE,
    beamHalfAngle: 0.42,
  });

  // Tile at x=7 along aim angle should be visible via flashlight beam
  assert.equal(getTileFogState(map, 7, 2), FOG_VISIBLE, 'flashlight beam should reveal corridor ahead');
  assert.equal(getTileFogState(map, 10, 2), FOG_UNEXPLORED, 'corridor past beam range stays unexplored');

  // An unexplored tile directly next to an explored tile is a fog frontier
  assert.equal(isFogFrontierTile(map, 8, 2), true, 'unexplored corridor tile bordering revealed corridor is a frontier');
  assert.equal(isFogFrontierTile(map, 2, 2), false, 'explored tile is not a fog frontier');
  assert.equal(isFogFrontierTile(map, 12, 5), false, 'deep unexplored tile away from explored edge is not a frontier');
});
