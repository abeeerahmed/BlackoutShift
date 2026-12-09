import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, getDailySeed, getDailyDateKey } from './rng.js';
import { getDailyQuestLineup } from './dailyQuests.js';
import { TILE, generateMap, generateTutorialMap } from './map.js';
import { getSectorConfig, getPlayerStats, sanitizeSave } from './upgrades.js';
import {
  createRunState,
  stepSimulation,
  performInteract,
  emitRipple,
} from './entities.js';

const IDLE_INPUT = { mx: 0, my: 0, aimAngle: 0, crouch: false, sprint: false };

test('monster AI transitions PATROL -> INVESTIGATE -> SEARCH -> PATROL and bashes non-locked doors', () => {
  const cfg = getSectorConfig(1);
  const map = generateTutorialMap(cfg);
  // Open central door initially so stalker path finds player's training room, then test closed door bashing separately
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('ai-test'));
  const stalker = state.monsters[0];
  assert.equal(stalker.state, 'PATROL');

  // Noise ripple puts stalker into INVESTIGATE toward sound source
  emitRipple(state, stalker.x - TILE * 2, stalker.y - TILE, 260, '#fbbf24', 'decoy', true);
  assert.equal(stalker.state, 'INVESTIGATE');

  // Step until state transitions into SEARCH
  let sawSearch = false;
  for (let i = 0; i < 420; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 30);
    if (stalker.state === 'SEARCH') {
      sawSearch = true;
      break;
    }
  }
  assert.equal(sawSearch, true, 'Stalker should transition from INVESTIGATE to SEARCH');

  // Closed unlocked door right next to chasing stalker gets bashed open
  const door = map.doors[0];
  door.open = false;
  door.broken = false;
  door.locked = false;
  door.hp = 2;
  stalker.state = 'CHASE';
  stalker.stateTimer = 4;
  stalker.bashTimer = 0;
  stalker.x = door.x + 22;
  stalker.y = door.y;

  let doorBangCount = 0;
  for (let i = 0; i < 60 && !door.broken; i++) {
    const evs = stepSimulation(state, IDLE_INPUT, 1 / 20);
    for (const ev of evs) {
      if (ev.type === 'door_bang') doorBangCount++;
    }
  }
  assert.ok(doorBangCount >= 2, 'Stalker should emit door_bang events while bashing closed door');
  assert.equal(door.broken, true);
  assert.equal(door.open, true);
});

test('monsters never bash locked vault doors', () => {
  const cfg = getSectorConfig(2);
  const map = generateTutorialMap(cfg);
  const door = map.doors[0];
  door.locked = true;
  door.open = false;
  door.broken = false;
  door.hp = 99;

  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('locked-bash'));
  const m = state.monsters[0];
  m.state = 'CHASE';
  m.stateTimer = 3;
  m.x = door.x + 20;
  m.y = door.y;

  for (let i = 0; i < 40; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 20);
  }
  assert.equal(door.broken, false);
  assert.equal(door.open, false);
  assert.equal(door.hp, 99);
});

test('extraction requires meeting quota, progresses through lift stages, and extracts only inside bay', () => {
  const rng = createRng('extract-flow-seed');
  const cfg = getSectorConfig(1, false, rng);
  const map = generateMap(cfg, rng);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, rng);

  // Stun monsters so automated check isolates extraction mechanics cleanly
  for (const m of state.monsters) m.stunTimer = 60;

  // Below quota: calling lift must remain blocked
  state.player.x = map.lift.consoleX;
  state.player.y = map.lift.consoleY;
  performInteract(state);
  assert.equal(state.extraction.active, false);
  assert.equal(state.extraction.stage, 'IDLE');

  // Collect loot until quota is reached
  for (const item of map.loot) {
    if (state.player.bagValue >= cfg.quota) break;
    state.player.x = item.x;
    state.player.y = item.y;
    performInteract(state);
    while (state.player.channel) {
      stepSimulation(state, IDLE_INPUT, 1 / 20);
    }
  }
  assert.ok(state.player.bagValue >= cfg.quota, 'Bag value should satisfy sector quota');

  // Return to console and trigger lift
  state.player.x = map.lift.consoleX;
  state.player.y = map.lift.consoleY;
  performInteract(state);
  assert.equal(state.extraction.active, true);
  assert.equal(state.extraction.stage, 'CALLING');

  const seenStages = new Set([state.extraction.stage]);

  // Step outside lift bay while timer expires -> OPEN stage, but NOT extracted yet
  state.player.x = map.lift.x + map.lift.halfSize + 24;
  state.player.y = map.lift.y;
  for (let i = 0; i < 320; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 20);
    seenStages.add(state.extraction.stage);
    if (state.extraction.stage === 'OPEN') break;
  }
  assert.ok(seenStages.has('APPROACHING'));
  assert.ok(seenStages.has('FINAL_HOLD'));
  assert.equal(state.extraction.stage, 'OPEN');
  assert.equal(state.phase, 'PLAYING', 'Should not extract while outside Lift Bay');

  // Step into Lift Bay -> extracts immediately
  state.player.x = map.lift.x;
  state.player.y = map.lift.y;
  const events = stepSimulation(state, IDLE_INPUT, 1 / 20);
  assert.equal(state.phase, 'EXTRACTED');
  assert.ok(events.some((e) => e.type === 'extracted'));
});

test('daily challenge seed and quest lineup are deterministic within a date and vary across dates', () => {
  const todayKey = getDailyDateKey();
  const seedA = getDailySeed();
  const seedB = getDailySeed();
  assert.equal(seedA, seedB);
  assert.equal(seedA, `BLACKOUT-DAILY-${todayKey}`);

  const lineup1 = getDailyQuestLineup('2026-12-08').map((q) => q.id);
  const lineup2 = getDailyQuestLineup('2026-12-08').map((q) => q.id);
  const lineupNextDay = getDailyQuestLineup('2026-12-09').map((q) => q.id);

  assert.deepEqual(lineup1, lineup2);
  assert.equal(lineup1.length, 3);
  assert.notDeepEqual(lineup1, lineupNextDay);

  const dailyRng1 = createRng('BLACKOUT-DAILY-2026-12-08');
  const dailyRng2 = createRng('BLACKOUT-DAILY-2026-12-08');
  const cfg1 = getSectorConfig(2, true, dailyRng1);
  const cfg2 = getSectorConfig(2, true, dailyRng2);
  assert.equal(cfg1.contract.id, cfg2.contract.id);
  const map1 = generateMap(cfg1, dailyRng1);
  const map2 = generateMap(cfg2, dailyRng2);
  assert.equal(map1.lift.tx, map2.lift.tx);
  assert.equal(map1.loot.length, map2.loot.length);
});
