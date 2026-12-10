import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from './rng.js';
import { TILE, generateMap, validateGeneratedMap, isWall } from './map.js';
import { createRunState, performInteract, stepSimulation } from './entities.js';
import { calculateExtractionRewards, getPlayerStats, getSectorConfig, sanitizeSave } from './upgrades.js';

const NO_INPUT = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  crouch: false,
  aimAngle: 0,
};

test('legacy save migration initializes Safe Room collections, customization, and new stats safely', () => {
  const legacyRaw = {
    bankedCash: 640,
    relicCores: 3,
    bestSector: 4,
    totalExtracts: 7,
    equippedSuit: 'engineer',
    ownedSuits: { scavenger: true, medic: true, engineer: true },
    upgrades: { lens: 2, boots: 1 },
  };
  const migrated = sanitizeSave(legacyRaw);
  assert.equal(migrated.bankedCash, 640);
  assert.equal(migrated.relicCores, 3);
  assert.equal(migrated.equippedSuit, 'engineer');
  assert.deepEqual(migrated.recoveredRelics, {});
  assert.deepEqual(migrated.recoveredDocuments, {});
  assert.deepEqual(migrated.rareEncounters, {});
  assert.equal(migrated.customization.beam, 'tungsten');
  assert.equal(migrated.stats.objectivesCompleted, 0);
  assert.equal(migrated.stats.secretsFound, 0);
  assert.equal(migrated.stats.bossPylonsUsed, 0);
});

test('non-tutorial sectors spawn facility objectives, hidden documents, secret walls, and boss pylons on S04', () => {
  for (const sector of [1, 2, 4]) {
    const rng = createRng(`features-s${sector}`);
    const cfg = getSectorConfig(sector, false, rng);
    const map = generateMap(cfg, rng);
    const valid = validateGeneratedMap(map, cfg);

    assert.equal(valid.valid, true, `Map failed validation on S${sector}: ${valid.errors.join('; ')}`);
    assert.ok(map.facilityObjective, `S${sector} must include a facilityObjective`);
    assert.ok(map.objectiveNodes.length >= 1, `S${sector} must spawn objectiveNodes`);
    assert.ok(map.documents.length >= 1, `S${sector} must spawn hidden documents`);
    if (sector === 4) {
      assert.ok(map.bossPylons.length >= 2, 'Boss sector S04 must spawn Containment Overload Pylons');
    }
  }
});

test('breaching a secret wall opens the tile, bumps map.revision, and unlocks the hidden Rare Relic', () => {
  let foundMap = null;
  let foundCfg = null;
  for (let i = 0; i < 12; i++) {
    const rng = createRng(`secret-breach-${i}`);
    const cfg = getSectorConfig(2, false, rng);
    const map = generateMap(cfg, rng);
    if (map.secretWalls && map.secretWalls.length > 0) {
      foundMap = map;
      foundCfg = cfg;
      break;
    }
  }
  assert.ok(foundMap, 'Expected at least one generated map to contain a secret alcove');

  const save = sanitizeSave({});
  const state = createRunState(foundMap, foundCfg, getPlayerStats(save), save.inventory, createRng('breach-run'));
  const sw = foundMap.secretWalls[0];
  const prevRev = foundMap.revision || 0;

  assert.equal(isWall(foundMap, sw.tx, sw.ty), true, 'Secret wall should start solid');

  // Position player adjacent to secret wall on its entry side and clear unrelated entry-tile pickups
  state.player.x = (sw.entryTx + 0.5) * TILE;
  state.player.y = (sw.entryTy + 0.5) * TILE;
  state.monsters = [];
  for (const item of foundMap.loot) {
    if (!item.inSecretRoom && Math.hypot(item.x - state.player.x, item.y - state.player.y) < 60) {
      item.collected = true;
    }
  }
  for (const bat of foundMap.batteries) {
    if (Math.hypot(bat.x - state.player.x, bat.y - state.player.y) < 60) bat.collected = true;
  }
  for (const node of foundMap.objectiveNodes || []) {
    if (Math.hypot(node.x - state.player.x, node.y - state.player.y) < 60) node.completed = true;
  }

  // Trigger interact to start breaching channel, then advance simulation past channel duration
  stepSimulation(state, NO_INPUT, 0.016);
  assert.equal(state.prompt?.kind, 'secret_wall');
  performInteract(state);
  assert.equal(state.player.channel?.kind, 'secret_wall');

  for (let step = 0; step < 60; step++) {
    stepSimulation(state, NO_INPUT, 0.02);
  }

  assert.equal(sw.breached, true);
  assert.equal(isWall(foundMap, sw.tx, sw.ty), false, 'Breached secret wall must become walkable');
  assert.ok((foundMap.revision || 0) > prevRev, 'Breaching secret wall must increment map.revision');
  assert.equal(state.secretsBreached, 1);

  const secretRelic = foundMap.loot.find((l) => l.isRareRelic);
  if (secretRelic) {
    assert.equal(secretRelic.inSecretRoom, false, 'Rare relic must be unlocked after breaching secret wall');
  }
});

test('Warden boss lockdown blocks lift until a Containment Pylon is armed and discharged on The Warden', () => {
  const rng = createRng('warden-pylon-test');
  const cfg = getSectorConfig(4, false, rng);
  const map = generateMap(cfg, rng);
  const save = sanitizeSave({});
  const state = createRunState(map, cfg, getPlayerStats(save), save.inventory, createRng('warden-run'));

  assert.equal(state.bossLockdown.active, true, 'Boss sector starts under Warden lift lockdown');
  const warden = state.monsters.find((m) => m.type === 'warden');
  assert.ok(warden, 'Warden must exist on S04');
  assert.ok(map.bossPylons.length >= 1, 'S04 must have boss pylons');

  // Stand at lift console with quota met -> lift must report boss_locked
  state.player.bagValue = cfg.quota + 100;
  state.player.x = map.lift.consoleX;
  state.player.y = map.lift.consoleY;
  warden.x = TILE * 2.5;
  warden.y = TILE * 2.5;
  stepSimulation(state, NO_INPUT, 0.016);
  assert.equal(state.prompt?.kind, 'boss_locked');

  // Move to a containment pylon and arm it
  const pylon = map.bossPylons[0];
  state.player.x = pylon.x;
  state.player.y = pylon.y;
  for (const item of map.loot || []) {
    if (Math.hypot(item.x - state.player.x, item.y - state.player.y) < 60) item.collected = true;
  }
  for (const bat of map.batteries || []) {
    if (Math.hypot(bat.x - state.player.x, bat.y - state.player.y) < 60) bat.collected = true;
  }
  for (const node of map.objectiveNodes || []) {
    if (Math.hypot(node.x - state.player.x, node.y - state.player.y) < 60) node.completed = true;
  }
  stepSimulation(state, NO_INPUT, 0.016);
  performInteract(state);
  assert.equal(state.player.channel?.kind, 'boss_pylon');

  for (let i = 0; i < 45; i++) {
    stepSimulation(state, NO_INPUT, 0.02);
  }
  assert.equal(pylon.armed, true, 'Pylon should become armed after channeling');

  // Lure Warden into pylon arc radius
  warden.x = pylon.x + 20;
  warden.y = pylon.y;
  state.player.x = map.lift.consoleX;
  state.player.y = map.lift.consoleY;
  stepSimulation(state, NO_INPUT, 0.02);

  assert.equal(pylon.discharged, true, 'Pylon should discharge on Warden contact');
  assert.ok(warden.stunTimer >= 6.0, `Expected 6.5s Warden stun, got ${warden.stunTimer}`);
  assert.equal(warden.overdrive, true, 'Warden should enter Phase 2 Overdrive after pylon stun');
  assert.equal(state.bossLockdown.active, false, 'Discharging required pylon must unlock the lift');
  assert.equal(state.pylonsDischargedCount, 1);

  // Now lift console must allow calling the lift
  stepSimulation(state, NO_INPUT, 0.016);
  assert.equal(state.prompt?.kind, 'call_lift');
});

test('calculateExtractionRewards awards facility objective, rare anomaly, and boss lockdown bonuses', () => {
  const cfg = getSectorConfig(4, false, createRng('reward-s4'));
  const rewards = calculateExtractionRewards({
    baseBag: cfg.quota + 80,
    sectorConfig: cfg,
    stalkerAlerts: 0,
    closeCalls: 1,
    usedVault: true,
    hp: 2,
    maxHp: 2,
    prevStreak: 1,
    objectiveCompleted: true,
    objectiveRewardCash: 200,
    objectiveRewardCores: 1,
    rareEncounterBounty: 150,
    bossLockdownBroken: true,
  });

  assert.equal(rewards.objectiveBonus, 200);
  assert.equal(rewards.rareBonus, 150);
  assert.equal(rewards.bossBounty, 350);
  assert.ok(rewards.coresEarned >= 3, 'Should grant base + boss + objective cores');
  assert.ok(rewards.totalCash >= cfg.quota + 80 + 200 + 150 + 350);
});
