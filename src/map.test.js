import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from './rng.js';
import {
  TILE,
  GRID_W,
  GRID_H,
  isWall,
  generateMap,
  generateTutorialMap,
  buildGuaranteedFallbackMap,
  validateGeneratedMap,
  getTotalMonsterCount,
  resolveCircleWorldCollision,
  bfsNextStep,
} from './map.js';
import { getSectorConfig, getPlayerStats, sanitizeSave } from './upgrades.js';
import { createRunState } from './entities.js';

test('procedural map generation produces valid, connected maps across sectors and seeds', () => {
  const liftPositions = new Set();
  const seeds = ['alpha-101', 'bravo-202', 'charlie-303', 'delta-404', 'echo-505'];

  for (let sector = 1; sector <= 8; sector++) {
    for (const seed of seeds) {
      const rng = createRng(`${seed}-S${sector}`);
      const cfg = getSectorConfig(sector, false, rng);
      const map = generateMap(cfg, rng);
      const validation = validateGeneratedMap(map, cfg);

      assert.equal(validation.valid, true, `Map failed validation on S${sector}/${seed}: ${validation.errors.join('; ')}`);
      assert.equal(map.grid.length, GRID_H);
      assert.equal(map.grid[0].length, GRID_W);
      assert.ok(map.rooms.length >= 4, 'Should carve multiple rooms');
      assert.ok(map.loot.length >= 6, 'Should place loot items');
      assert.ok(map.props.length >= 5, 'Should place storytelling room props');
      liftPositions.add(`${map.lift.tx},${map.lift.ty}`);
    }
  }

  assert.ok(liftPositions.size >= 3, `Expected varied lift corner placements across seeds, got ${liftPositions.size}`);
});

test('tutorial map generates cleanly with lift, door, loot, and single stalker', () => {
  const cfg = getSectorConfig(0);
  const map = generateTutorialMap(cfg);
  assert.equal(map.isTutorial, true);
  assert.equal(isWall(map, Math.floor(map.playerStart.x / TILE), Math.floor(map.playerStart.y / TILE)), false);
  assert.equal(isWall(map, Math.floor(map.lift.x / TILE), Math.floor(map.lift.y / TILE)), false);
  assert.equal(map.monsterSpawns.length, 1);
  assert.ok(bfsNextStep(map, map.playerStart.x, map.playerStart.y, map.loot[0].x, map.loot[0].y, false));
});

test('monster spawning assigns unique valid positions without overlapping walls, doors, or lift bay', () => {
  for (let sector = 1; sector <= 8; sector++) {
    const rng = createRng(`spawn-check-${sector}`);
    const cfg = getSectorConfig(sector, false, rng);
    const map = generateMap(cfg, rng);
    const expected = getTotalMonsterCount(cfg);

    assert.equal(map.monsterSpawns.length, expected);
    const coordSet = new Set();
    const doorSet = new Set(map.doors.map((d) => `${d.tx},${d.ty}`));
    const save = sanitizeSave({});
    const stats = getPlayerStats(save);
    const run = createRunState(map, cfg, stats, save.inventory, rng);

    assert.equal(run.monsters.length, expected);
    const monsterCoords = new Set();
    for (const m of run.monsters) {
      const tx = Math.floor(m.x / TILE);
      const ty = Math.floor(m.y / TILE);
      const key = `${tx},${ty}`;
      assert.equal(coordSet.has(key), false, `Duplicate spawn tile in map: ${key}`);
      assert.equal(monsterCoords.has(key), false, `Duplicate monster instance tile: ${key}`);
      monsterCoords.add(key);
      assert.equal(isWall(map, tx, ty), false, `Monster ${m.id} spawned inside wall at ${key}`);
      assert.equal(doorSet.has(key), false, `Monster ${m.id} spawned on door at ${key}`);
      const distPlayerTiles = Math.hypot(m.x - map.playerStart.x, m.y - map.playerStart.y) / TILE;
      assert.ok(distPlayerTiles >= 4.5, `Monster ${m.id} spawned too close to player (${distPlayerTiles.toFixed(2)} tiles)`);
    }
  }
});

test('boss sectors (S04 and S08) spawn The Warden in a distinct boss location alongside all other threats', () => {
  for (const bossSector of [4, 8]) {
    const rng = createRng(`boss-sector-${bossSector}`);
    const cfg = getSectorConfig(bossSector, false, rng);
    assert.equal(cfg.isBossSector, true);
    assert.equal(cfg.wardens, 1);

    const map = generateMap(cfg, rng);
    const bossSpawns = map.monsterSpawns.filter((s) => s.isBossSpawn);
    assert.equal(bossSpawns.length, 1, `S0${bossSector} should reserve one dedicated boss spawn`);

    const save = sanitizeSave({});
    const run = createRunState(map, cfg, getPlayerStats(save), save.inventory, rng);
    const wardens = run.monsters.filter((m) => m.type === 'warden');
    assert.equal(wardens.length, 1);
    assert.equal(wardens[0].isBoss, true);

    const wardenTile = `${Math.floor(wardens[0].x / TILE)},${Math.floor(wardens[0].y / TILE)}`;
    const othersAtWardenTile = run.monsters.filter(
      (m) => m !== wardens[0] && `${Math.floor(m.x / TILE)},${Math.floor(m.y / TILE)}` === wardenTile
    );
    assert.equal(othersAtWardenTile.length, 0, 'Warden must never share a spawn tile with another monster');
  }
});

test('bfsNextStep finds paths around obstacles, respects locked vault doors, and returns null when unreachable', () => {
  const rng = createRng('bfs-locked-check');
  const cfg = getSectorConfig(3, false, rng);
  const map = generateMap(cfg, rng);

  // Path from playerStart to lift console must exist
  const toLift = bfsNextStep(map, map.playerStart.x, map.playerStart.y, map.lift.consoleX, map.lift.consoleY, false);
  assert.ok(toLift && toLift.reachable, 'Lift console must be reachable');

  // If map has a locked door + breaker/vault core, test locked barrier enforcement
  const lockedDoor = map.doors.find((d) => d.locked);
  if (lockedDoor) {
    const vaultCore = map.loot.find((l) => l.name === 'Relic Core' || l.name === 'Prototype Core');
    if (vaultCore) {
      assert.equal(
        bfsNextStep(map, map.playerStart.x, map.playerStart.y, vaultCore.x, vaultCore.y, false),
        null,
        'Sealed vault loot should be unreachable before unlocking vault door'
      );
      assert.ok(
        bfsNextStep(map, map.playerStart.x, map.playerStart.y, vaultCore.x, vaultCore.y, true)?.reachable,
        'allowLockedDoors=true should find route through vault'
      );
      lockedDoor.locked = false;
      lockedDoor.open = true;
      assert.ok(
        bfsNextStep(map, map.playerStart.x, map.playerStart.y, vaultCore.x, vaultCore.y, false)?.reachable,
        'Unlocked vault door should open path cleanly'
      );
    }
  }

  // Wall tile target returns null
  assert.equal(bfsNextStep(map, map.playerStart.x, map.playerStart.y, TILE * 0.5, TILE * 0.5, false), null);
});

test('resolveCircleWorldCollision blocks walls and closed doors while allowing open doors', () => {
  const cfg = getSectorConfig(0);
  const map = generateTutorialMap(cfg);
  const door = map.doors[0];

  // Try pushing into left border wall
  const wallRes = resolveCircleWorldCollision(map, TILE * 0.85, 5.5 * TILE, 13);
  assert.ok(wallRes.x >= TILE + 12.9, `Expected wall push-out >= ${TILE + 13}, got ${wallRes.x}`);

  // Closed door blocks entity crossing its center line
  door.open = false;
  door.broken = false;
  const closedDoorRes = resolveCircleWorldCollision(map, door.x, door.y, 13);
  assert.ok(Math.abs(closedDoorRes.x - door.x) >= 12.5, 'Closed door must push entity out');

  // Open door allows passing directly through center
  door.open = true;
  const openDoorRes = resolveCircleWorldCollision(map, door.x, door.y, 13);
  assert.equal(Math.round(openDoorRes.x), Math.round(door.x));
  assert.equal(Math.round(openDoorRes.y), Math.round(door.y));
});

test('buildGuaranteedFallbackMap satisfies validateGeneratedMap across normal, boss, and extreme sector configs', () => {
  const configs = [
    getSectorConfig(1, false, createRng('fb-s1')),
    getSectorConfig(4, false, createRng('fb-s4')),
    getSectorConfig(8, true, createRng('fb-s8-daily')),
    {
      ...getSectorConfig(6, false, createRng('fb-extreme')),
      stalkers: 4,
      watchers: 3,
      husks: 3,
      lurkers: 3,
      wardens: 2,
      quota: 1200,
      lootTargetTotal: 1500,
    },
  ];

  for (const cfg of configs) {
    const map = buildGuaranteedFallbackMap(cfg, createRng('fb-seed'), ['simulated-failure']);
    const check = validateGeneratedMap(map, cfg);
    assert.equal(check.valid, true, `Fallback failed validation: ${check.errors.join('; ')}`);
    assert.equal(map.validation.valid, true);
    assert.equal(map.validation.fallbackUsed, true);
    assert.deepEqual(map.validation.failureReasons, ['simulated-failure']);
    assert.equal(map.monsterSpawns.length, getTotalMonsterCount(cfg));
    const save = sanitizeSave({});
    const run = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('fb-run'));
    assert.equal(run.monsters.length, getTotalMonsterCount(cfg));
  }
});

test('1000+ seed procedural map stress test produces 100% valid, connected, spawn-safe maps across all sectors and modifiers', () => {
  const TOTAL_RUNS = 1040;
  let fallbackCount = 0;

  for (let i = 0; i < TOTAL_RUNS; i++) {
    const sector = (i % 8) + 1;
    const isDaily = i % 5 === 0;
    const rng = createRng(`stress-seed-${i}-sector-${sector}`);
    const cfg = getSectorConfig(sector, isDaily, rng);

    // Inject periodic unusual edge configs (blackout, extra wardens, high quota)
    if (i % 41 === 0) {
      cfg.wardens = Math.max(1, cfg.wardens || 0);
      cfg.stalkers += 2;
      cfg.quota = Math.round(cfg.quota * 1.25);
      cfg.lootTargetTotal = Math.round(cfg.lootTargetTotal * 1.3);
    }

    const map = generateMap(cfg, rng);
    assert.ok(map && map.validation, `Missing validation metadata on run ${i}`);
    assert.equal(
      map.validation.valid,
      true,
      `Seed stress failure at index ${i} (S${sector}): ${map.validation.errors.join('; ')}`
    );

    const recheck = validateGeneratedMap(map, cfg);
    assert.equal(recheck.valid, true, `Recheck failed at index ${i}: ${recheck.errors.join('; ')}`);
    assert.equal(map.monsterSpawns.length, getTotalMonsterCount(cfg));

    if (map.validation.fallbackUsed) {
      fallbackCount++;
    }
  }

  assert.ok(fallbackCount < TOTAL_RUNS, 'Normal procedural generator should succeed on nearly all seeds');
});

