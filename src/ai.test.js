import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from './rng.js';
import { TILE, bfsNextStep, generateMap, generateTutorialMap, rebuildWallSegments } from './map.js';
import { getPlayerStats, getSectorConfig, sanitizeSave } from './upgrades.js';
import {
  createRunState,
  cycleBeamMode,
  emitRipple,
  hydrateRunState,
  performInteract,
  quickFlipAim,
  serializeRunState,
  stepSimulation,
} from './entities.js';

const IDLE_INPUT = { mx: 0, my: 0, aimAngle: 0, crouch: false, sprint: false };

function makeOpenArenaMap(w = 11, h = 9) {
  const grid = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 1 : 0))
  );
  const cfg = getSectorConfig(1);
  const map = {
    grid,
    gridW: w,
    gridH: h,
    width: w * TILE,
    height: h * TILE,
    biome: cfg.biome,
    segments: [],
    explored: new Uint8Array(w * h),
    lift: {
      tx: 2,
      ty: 2,
      x: 2.5 * TILE,
      y: 2.5 * TILE,
      halfSize: 54,
      consoleX: 2.5 * TILE,
      consoleY: 2.5 * TILE + 58,
    },
    playerStart: { x: 2.5 * TILE, y: 4.5 * TILE },
    doors: [],
    lockers: [],
    loot: [],
    batteries: [],
    keycards: [],
    traps: [],
    terminals: [],
    hazards: [],
    steamVents: [],
    props: [],
    decals: [],
    ceilingLights: [],
    patrolPoints: [
      { x: 2.5 * TILE, y: 2.5 * TILE },
      { x: 8.5 * TILE, y: 2.5 * TILE },
      { x: 8.5 * TILE, y: 6.5 * TILE },
      { x: 2.5 * TILE, y: 6.5 * TILE },
    ],
    monsterSpawns: [],
    objectiveNodes: [],
    bossPylons: [],
    secretWalls: [],
    documents: [],
    walkableTiles: [],
  };
  for (let ty = 1; ty < h - 1; ty++) {
    for (let tx = 1; tx < w - 1; tx++) {
      if (map.grid[ty][tx] === 0) map.walkableTiles.push({ tx, ty });
    }
  }
  rebuildWallSegments(map);
  return map;
}

test('bfsNextStep avoids closed unlocked doors during patrol and smooths open-room paths', () => {
  const map = makeOpenArenaMap(11, 7);
  // Build a wall dividing left (x=1..4) and right (x=6..9) with two gaps:
  // top gap (x=5, y=2) has a CLOSED door; bottom gap (x=5, y=4) is open.
  for (let y = 1; y <= 5; y++) {
    if (y !== 2 && y !== 4) map.grid[y][5] = 1;
  }
  map.doors.push({
    tx: 5,
    ty: 2,
    x: 5.5 * TILE,
    y: 2.5 * TILE,
    open: false,
    broken: false,
    locked: false,
    hp: 2,
    maxHp: 2,
    horizontal: false,
    openAnim: 0,
  });

  // With avoidClosedDoors: true, path from (4,2) to (6,2) must route south toward open gap (5,4)
  const patrolStep = bfsNextStep(map, 4.5 * TILE, 2.5 * TILE, 6.5 * TILE, 2.5 * TILE, {
    avoidClosedDoors: true,
    smooth: false,
  });
  assert.ok(patrolStep, 'Patrol path should find open alternate route');
  assert.ok(patrolStep.y > 2.5 * TILE, 'Patrol step should detour around closed door rather than walking into it');

  // With avoidClosedDoors: false (chase), path goes straight through the closed door tile (5,2)
  const chaseStep = bfsNextStep(map, 4.5 * TILE, 2.5 * TILE, 6.5 * TILE, 2.5 * TILE, {
    avoidClosedDoors: false,
    smooth: false,
  });
  assert.ok(chaseStep, 'Chase path should route through breakable door');
  assert.equal(Math.floor(chaseStep.x / TILE), 5);
  assert.equal(Math.floor(chaseStep.y / TILE), 2);

  // Open-room path smoothing jumps ahead diagonally instead of single-tile stair-stepping
  const openMap = makeOpenArenaMap(11, 9);
  const smoothed = bfsNextStep(openMap, 2.5 * TILE, 2.5 * TILE, 6.5 * TILE, 5.5 * TILE, { smooth: true });
  const unsmoothed = bfsNextStep(openMap, 2.5 * TILE, 2.5 * TILE, 6.5 * TILE, 5.5 * TILE, { smooth: false });
  const dSmooth = Math.hypot(smoothed.x - 2.5 * TILE, smoothed.y - 2.5 * TILE);
  const dRaw = Math.hypot(unsmoothed.x - 2.5 * TILE, unsmoothed.y - 2.5 * TILE);
  assert.ok(dSmooth > dRaw * 1.4, 'Path smoothing should skip intermediate stair-step tiles in open rooms');
});

test('Watcher gaze range syncs with beam mode, dazzles in High Beam, and updates lastKnown for SEARCH', () => {
  const map = makeOpenArenaMap(13, 9);
  const cfg = getSectorConfig(1);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('watcher-ai'));
  state.monsters = [
    {
      id: 1,
      type: 'watcher',
      x: 7.5 * TILE,
      y: 4.5 * TILE,
      vx: 0,
      vy: 0,
      radius: 14,
      angle: Math.PI,
      state: 'PATROL',
      stateTimer: 0,
      targetX: 7.5 * TILE,
      targetY: 4.5 * TILE,
      lastKnownX: 1.5 * TILE,
      lastKnownY: 1.5 * TILE,
      searchPoints: [],
      searchIndex: 0,
      alertLevel: 0,
      stunTimer: 0,
      pingTimer: 0,
      sawChaseLocker: false,
      roarTimer: 0,
      lungeTimer: 0,
      alertCueTimer: 0,
      gazeRange: 250,
      gazeHalfAngle: 0.58,
      dazzled: false,
      patrolScanTimer: 0,
      reDisguiseCooldown: 0,
      postStunOverdrive: false,
      trail: [],
      stepAccum: 0,
      growlCd: 2,
      bashTimer: 0,
      bashing: false,
      freezeSoundCd: 0,
    },
  ];
  const watcher = state.monsters[0];

  // Put player facing Watcher from 140px away in HIGH beam -> Watcher should become dazzled and spot player
  state.player.x = watcher.x - 140;
  state.player.y = watcher.y;
  state.player.flashlightOn = true;
  state.player.beamMode = 'high';
  stepSimulation(state, { mx: 0, my: 0, aimAngle: 0, crouch: false, sprint: false }, 1 / 30);

  assert.equal(watcher.dazzled, true, 'High beam directly on Watcher should dazzle it');
  assert.ok(watcher.gazeRange >= 320, 'Watcher gazeRange should reflect bright player beam');
  assert.equal(watcher.state, 'CHASE', 'Watcher should spot player in direct LOS');
  assert.ok(Math.hypot(watcher.lastKnownX - state.player.x, watcher.lastKnownY - state.player.y) < 8,
    'Watcher should update lastKnownX/Y to player position on sight');

  // Switch to stealth beam -> gazeRange contracts
  cycleBeamMode(state);
  stepSimulation(state, { mx: 0, my: 0, aimAngle: Math.PI, crouch: false, sprint: false }, 1 / 30);
  assert.ok(watcher.gazeRange < 240, 'Watcher gazeRange should shrink when player dims flashlight');
});

test('Husk respects LOS fairness through walls and freezes cleanly inside flashlight cone', () => {
  const map = makeOpenArenaMap(13, 9);
  // Solid dividing wall at x=6
  for (let y = 1; y <= 7; y++) map.grid[y][6] = 1;
  map.walkableTiles = map.walkableTiles.filter((t) => t.tx !== 6);
  rebuildWallSegments(map);

  const cfg = getSectorConfig(2);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('husk-los'));
  state.player.x = 3.5 * TILE;
  state.player.y = 4.5 * TILE;
  state.player.flashlightOn = false;

  const husk = {
    id: 2,
    type: 'husk',
    x: 9.5 * TILE,
    y: 4.5 * TILE,
    vx: 0,
    vy: 0,
    radius: 14,
    angle: Math.PI,
    state: 'PATROL',
    stateTimer: 0,
    targetX: 9.5 * TILE,
    targetY: 4.5 * TILE,
    lastKnownX: 9.5 * TILE,
    lastKnownY: 4.5 * TILE,
    searchPoints: [],
    searchIndex: 0,
    alertLevel: 0,
    stunTimer: 0,
    pingTimer: 0,
    sawChaseLocker: false,
    frozen: false,
    wakeTimer: 0,
    roarTimer: 0,
    lungeTimer: 0,
    alertCueTimer: 0,
    gazeRange: 250,
    gazeHalfAngle: 0.58,
    dazzled: false,
    patrolScanTimer: 0,
    reDisguiseCooldown: 0,
    postStunOverdrive: false,
    trail: [],
    stepAccum: 0,
    growlCd: 2,
    bashTimer: 0,
    bashing: false,
    freezeSoundCd: 0,
  };
  state.monsters = [husk];

  // Separated by a solid wall at ~288px (> 165px supernatural proximity) -> should NOT wall-hack chase
  for (let i = 0; i < 15; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 30);
  }
  assert.notEqual(husk.state, 'CHASE', 'Husk should not aggro through solid walls beyond close proximity');

  // Move Husk into the same room in front of player's flashlight -> freezes with zero velocity
  husk.x = 5.0 * TILE;
  husk.y = 4.5 * TILE;
  state.player.flashlightOn = true;
  state.player.beamMode = 'normal';
  stepSimulation(state, { mx: 0, my: 0, aimAngle: 0, crouch: false, sprint: false }, 1 / 30);
  assert.equal(husk.frozen, true, 'Husk inside player flashlight cone must freeze');
  assert.equal(husk.vx, 0);
  assert.equal(husk.vy, 0);
});

test('Lurker uncoils on extraction alarm and Warden enters Phase 2 Overdrive after Containment Pylon stun', () => {
  const map = makeOpenArenaMap(13, 9);
  const cfg = getSectorConfig(4);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('boss-lurker'));

  const lurker = {
    id: 3,
    type: 'lurker',
    x: 10.5 * TILE,
    y: 4.5 * TILE,
    vx: 0,
    vy: 0,
    radius: 13,
    angle: 0,
    state: 'PATROL',
    stateTimer: 0,
    targetX: 10.5 * TILE,
    targetY: 4.5 * TILE,
    lastKnownX: 10.5 * TILE,
    lastKnownY: 4.5 * TILE,
    searchPoints: [],
    searchIndex: 0,
    alertLevel: 0,
    stunTimer: 0,
    pingTimer: 0,
    sawChaseLocker: false,
    disguised: true,
    wakeTimer: 0,
    roarTimer: 0,
    lungeTimer: 0,
    alertCueTimer: 0,
    gazeRange: 250,
    gazeHalfAngle: 0.58,
    dazzled: false,
    patrolScanTimer: 0,
    reDisguiseCooldown: 0,
    postStunOverdrive: false,
    trail: [],
    stepAccum: 0,
    growlCd: 2,
    bashTimer: 0,
    bashing: false,
    freezeSoundCd: 0,
  };
  const warden = {
    ...lurker,
    id: 4,
    type: 'warden',
    radius: 19,
    x: 6.5 * TILE,
    y: 4.5 * TILE,
    disguised: false,
    overdrive: false,
  };
  state.monsters = [lurker, warden];

  // Place armed Containment Pylon right under Warden
  map.bossPylons = [
    { id: 1, tx: 6, ty: 4, x: 6.5 * TILE, y: 4.5 * TILE, armed: true, discharged: false, radius: 120 },
  ];
  state.bossLockdown = { active: true, pylonsDischarged: 0, requiredPylons: 1, phase: 1 };

  const events = stepSimulation(state, IDLE_INPUT, 1 / 30);
  assert.ok(events.some((e) => e.type === 'boss_pylon_hit'), 'Armed pylon should discharge on Warden');
  assert.equal(state.bossLockdown.active, false, 'Pylon hit should break boss lockdown');
  assert.equal(warden.postStunOverdrive, true, 'Warden should queue Phase 2 Overdrive after pylon stun');
  assert.ok(warden.stunTimer > 5, 'Warden should be stunned by pylon');

  // Fast-forward past stun expiry -> Warden must roar into Phase 2 Overdrive rally
  warden.stunTimer = 0.02;
  const wakeEvents = stepSimulation(state, IDLE_INPUT, 1 / 20);
  assert.equal(warden.overdrive, true, 'Warden should enter overdrive upon waking from pylon stun');
  assert.equal(warden.state, 'INVESTIGATE', 'Warden should roar and rally toward player/lift upon waking');
  assert.ok(warden.roarTimer > 0.5, 'Warden should trigger roarTimer animation upon waking');
  assert.ok(wakeEvents.some((e) => e.type === 'warden_roar'), 'Warden should emit warden_roar');

  // Extraction alarm should uncoil disguised Lurker and rally it toward lift
  state.extraction.active = true;
  state.extraction.stage = 'CALLING';
  state.extraction.timer = 9;
  state.extraction.alarmPulse = 0.01;
  stepSimulation(state, IDLE_INPUT, 1 / 20);
  assert.equal(lurker.disguised, false, 'Extraction alarm should force disguised Lurker to uncoil');
  assert.equal(lurker.state, 'INVESTIGATE', 'Uncoiled Lurker should rally toward extraction lift');
});

test('Monster separation steering, Rig Shield knockback/hitstop, quickFlipAim, and hydrateRunState work cleanly', () => {
  const map = makeOpenArenaMap(11, 9);
  const cfg = getSectorConfig(1);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('combat-feel'));

  // Quick-turn flips player aimAngle by PI
  const prevAim = state.player.aimAngle;
  quickFlipAim(state);
  const delta = Math.abs((((state.player.aimAngle - prevAim) + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  assert.ok(Math.abs(delta - Math.PI) < 1e-6, 'quickFlipAim should rotate aimAngle by 180 degrees');

  // Two overlapping chasing stalkers should separate smoothly
  const mA = {
    id: 10,
    type: 'stalker',
    x: 7.0 * TILE,
    y: 4.5 * TILE,
    vx: 0,
    vy: 0,
    radius: 15,
    angle: Math.PI,
    patrolSpeed: 72,
    investigateSpeed: 102,
    searchSpeed: 84,
    chaseSpeed: 132,
    state: 'CHASE',
    stateTimer: 4,
    targetX: 3.5 * TILE,
    targetY: 4.5 * TILE,
    lastKnownX: 3.5 * TILE,
    lastKnownY: 4.5 * TILE,
    searchPoints: [],
    searchIndex: 0,
    alertLevel: 1,
    stunTimer: 0,
    pingTimer: 0,
    sawChaseLocker: false,
    roarTimer: 0,
    lungeTimer: 0,
    alertCueTimer: 0,
    gazeRange: 250,
    gazeHalfAngle: 0.58,
    dazzled: false,
    patrolScanTimer: 0,
    reDisguiseCooldown: 0,
    postStunOverdrive: false,
    trail: [],
    stepAccum: 0,
    growlCd: 2,
    bashTimer: 0,
    bashing: false,
    freezeSoundCd: 0,
  };
  const mB = { ...mA, id: 11, x: 7.0 * TILE + 2, y: 4.5 * TILE + 1, trail: [], searchPoints: [] };
  state.monsters = [mA, mB];
  state.player.x = 2.5 * TILE;
  state.player.y = 4.5 * TILE;
  for (let i = 0; i < 15; i++) stepSimulation(state, IDLE_INPUT, 1 / 30);
  assert.ok(Math.hypot(mA.x - mB.x, mA.y - mB.y) > 10, 'Overlapping monsters should separate');

  // Rig Shield impact applies knockback, hitstopTimer, and shieldFlashTimer
  state.monsters = [mA];
  mA.x = state.player.x + 12;
  mA.y = state.player.y;
  mA.lungeTimer = 0.2;
  state.player.hp = 2;
  state.player.invulnTimer = 0;
  stepSimulation(state, IDLE_INPUT, 1 / 30);
  assert.equal(state.player.hp, 1, 'First monster hit should absorb via Rig Shield');
  assert.ok(state.hitstopTimer > 0, 'Rig Shield impact should trigger brief hitstop');
  assert.ok(state.shieldFlashTimer > 0.3, 'Rig Shield impact should trigger shieldFlashTimer');
  assert.ok(Math.hypot(mA.x - state.player.x, mA.y - state.player.y) > 35, 'Rig Shield blow should knock attacker back');

  // Serialize & hydrate preserves merged wallSegments cleanly
  const genRng = createRng('hydrate-test');
  const fullCfg = getSectorConfig(1, false, genRng);
  const fullMap = generateMap(fullCfg, genRng);
  const fullState = createRunState(fullMap, fullCfg, getPlayerStats(save), save.inventory, genRng);
  const hydrated = hydrateRunState(serializeRunState(fullState), getPlayerStats(save), fullCfg, save.inventory, genRng);
  assert.ok(hydrated.map.segments.length > 0 && hydrated.map.segments.length <= fullMap.segments.length + 8,
    'Hydrated run should use merged wall segments instead of bloated per-tile walls');
});

test('Tutorial map spawns player facing open corridor rather than wall', () => {
  const cfg = getSectorConfig(0);
  const map = generateTutorialMap(cfg);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('spawn-aim'));
  const dx = Math.cos(state.player.aimAngle);
  const dy = Math.sin(state.player.aimAngle);
  const aheadTx = Math.floor((state.player.x + dx * TILE) / TILE);
  const aheadTy = Math.floor((state.player.y + dy * TILE) / TILE);
  assert.equal(map.grid[aheadTy][aheadTx], 0, 'Spawn flashlight aim should face an open floor tile');
});
