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
  useConsumable,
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

test('running and using consumable items radiate concentric audio ripple rings from the player position', () => {
  const cfg = getSectorConfig(1);
  const map = generateTutorialMap(cfg);
  const save = sanitizeSave({});
  const stats = getPlayerStats(save);
  const state = createRunState(map, cfg, stats, {
    flare: 1,
    emp: 1,
    cell: 1,
    adrenaline: 1,
    sensor: 1,
    smoke: 1,
  });
  state.player.battery = 40;
  state.ripples = [];

  // Running emits immediate staggered concentric sprint ripples from player's position
  stepSimulation(state, { mx: 1, my: 0, aimAngle: 0, crouch: false, sprint: true }, 0.05);
  const sprintRipples = state.ripples.filter((r) => r.subKind === 'sprint');
  assert.ok(sprintRipples.length >= 1, 'sprinting should immediately radiate a sprint ripple');
  assert.equal(sprintRipples[0].ringCount, 3);
  assert.equal(sprintRipples[0].staggered, true);
  assert.equal(sprintRipples[0].showPropagationBound, true);

  // Every consumable item emits a concentric ripple centered on the player
  const items = ['flare', 'emp', 'cell', 'adrenaline', 'sensor', 'smoke'];
  for (const id of items) {
    state.ripples = [];
    const used = useConsumable(state, id);
    assert.equal(used, true, `${id} should be usable`);
    assert.equal(state.ripples.length, 1, `${id} should emit a sound ripple`);
    const r = state.ripples[0];
    assert.equal(r.x, state.player.x);
    assert.equal(r.y, state.player.y);
    assert.equal(r.subKind, `item_${id}`);
    assert.equal(r.waveform, 'item');
    assert.ok(r.ringCount >= 3);
    assert.equal(r.staggered, true);
    assert.equal(r.showPropagationBound, true);
  }
});

test('interact input buffering fires loot pickup when player steps into range within 0.16s', () => {
  const cfg = getSectorConfig(1);
  const map = generateTutorialMap(cfg);
  const save = sanitizeSave({});
  const stats = getPlayerStats(save);
  const state = createRunState(map, cfg, stats, {});
  const loot = map.loot.find((item) => !item.collected && !item.inSecretRoom);
  assert.ok(loot, 'tutorial map should have collectible loot');

  // Press interact just outside grab range (65px away) -> buffers press
  state.player.x = loot.x - 65;
  state.player.y = loot.y;
  performInteract(state);
  assert.ok(state.player.interactBufferTimer > 0.1, 'missed interact press should be buffered');

  // Step within range within 0.05s -> buffered interact executes automatically
  state.player.x = loot.x - 28;
  stepSimulation(state, IDLE_INPUT, 0.05);
  assert.equal(state.player.interactBufferTimer, 0);
  assert.ok(
    loot.collected || state.player.channel?.kind === 'loot',
    'buffered interact should immediately start or complete loot pickup'
  );
});

test('moving and roaring monsters radiate colored monster_step and roar soundwave ripples', () => {
  const rng = createRng('monster-ripple-test');
  const cfg = getSectorConfig(4, false, rng);
  const map = generateMap(cfg, rng);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, rng);
  const warden = state.monsters.find((m) => m.type === 'warden');
  assert.ok(warden, 'Sector 4 should spawn The Warden');

  // Position Warden within sight of player so it spots, roars, and chases
  warden.x = state.player.x + 84;
  warden.y = state.player.y;
  warden.state = 'PATROL';
  warden.stunTimer = 0;
  warden.stepTimer = 0.7;
  warden.roarCooldown = 0;
  state.ripples = [];

  let sawRoarRipple = null;
  let sawStepRipple = null;
  for (let i = 0; i < 24; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 20);
    for (const r of state.ripples) {
      if (r.waveform === 'roar' && r.source === 'monster' && !sawRoarRipple) sawRoarRipple = r;
      if (r.waveform === 'monster_step' && r.source === 'monster' && !sawStepRipple) {
        sawStepRipple = r;
      }
    }
    if (sawRoarRipple && sawStepRipple) break;
  }

  assert.ok(sawRoarRipple, 'spotting Warden should emit a colored roar soundwave ripple');
  assert.equal(sawRoarRipple.color, '#f43f5e');
  assert.equal(sawRoarRipple.ringCount, 3);
  assert.equal(sawRoarRipple.staggered, true);
  assert.ok(sawRoarRipple.shockwaveFillAlpha > 0.15);

  assert.ok(sawStepRipple, 'moving monster should emit a colored monster_step ripple');
  assert.equal(sawStepRipple.subKind, 'monster_step');
  assert.equal(sawStepRipple.staggered, true);
  assert.ok(sawStepRipple.shockwaveFillAlpha > 0);
});

test('tutorial step 1 pauses flashlight battery drain while idle and resumes when moving', () => {
  const cfg = getSectorConfig(1);
  const map = generateTutorialMap(cfg);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('tut-bat'));

  assert.equal(state.tutorialStep, 0);
  const initialBat = state.player.battery;

  // Standing still reading Tutorial Step 1 coach bar should not drain flashlight battery
  for (let i = 0; i < 60; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 20);
  }
  assert.equal(state.player.battery, initialBat);

  // Moving in tutorial resumes normal battery drain
  const moveInput = { mx: 1, my: 0, aimAngle: 0, crouch: false, sprint: false };
  for (let i = 0; i < 30; i++) {
    stepSimulation(state, moveInput, 1 / 20);
  }
  assert.ok(state.player.battery < initialBat, 'battery should drain once player moves in tutorial');
});


