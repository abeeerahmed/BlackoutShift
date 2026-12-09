import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DISCOVERED_OBJECTS,
  VALID_WORLD_OBJECT_IDS,
  WORLD_OBJECT_GUIDE_DEFS,
  deriveMigratedDiscoveredObjects,
  getDiscoveredCount,
  resolveWorldObjectStates,
} from './worldObjectsGuide.js';

test('world object catalog preserves all 4 objects, rewards, and durations', () => {
  assert.equal(WORLD_OBJECT_GUIDE_DEFS.length, 4);
  const byId = Object.fromEntries(WORLD_OBJECT_GUIDE_DEFS.map((o) => [o.id, o]));

  assert.equal(byId.keycard_vault.name, 'KEYCARDS & VAULT');
  assert.deepEqual(byId.keycard_vault.effects, ['SILENT UNLOCK', '$210-$310 RELIC']);
  assert.equal(byId.cctv_terminal.name, 'CCTV TERMINAL');
  assert.deepEqual(byId.cctv_terminal.effects, ['REVEALS MAP 10s', 'LOOT + FOES']);
  assert.equal(byId.shock_trap.name, 'SHOCK TRAP');
  assert.deepEqual(byId.shock_trap.effects, ['SNEAK + USE = +$45', 'STUNS FOES 5.5s']);
  assert.equal(byId.steam_vent_glass.name, 'STEAM VENTS & GLASS');
  assert.deepEqual(byId.steam_vent_glass.effects, ['STEAM MASKS NOISE', 'AVOID GLASS']);
});

test('deriveMigratedDiscoveredObjects unlocks entries from legacy save stats without overwriting explicit flags', () => {
  const fresh = deriveMigratedDiscoveredObjects({});
  assert.deepEqual(fresh, DEFAULT_DISCOVERED_OBJECTS);
  assert.equal(getDiscoveredCount(fresh), 2);

  const legacy = deriveMigratedDiscoveredObjects({
    tutorialDone: true,
    stats: {
      vaultsOpened: 2,
      terminalsHacked: 1,
      trapsDisarmed: 3,
    },
  });
  for (const id of VALID_WORLD_OBJECT_IDS) {
    assert.equal(legacy[id], true);
  }
  assert.equal(getDiscoveredCount(legacy), 4);
});

test('resolveWorldObjectStates returns discovered, undiscovered, and disabled states accurately', () => {
  const allSectorStates = resolveWorldObjectStates({
    discoveredObjects: {
      keycard_vault: false,
      cctv_terminal: true,
      shock_trap: false,
      steam_vent_glass: true,
    },
    sectorContext: 'all',
  });
  assert.equal(allSectorStates.find((o) => o.id === 'keycard_vault').status, 'undiscovered');
  assert.equal(allSectorStates.find((o) => o.id === 'cctv_terminal').status, 'discovered');
  assert.equal(allSectorStates.find((o) => o.id === 'shock_trap').status, 'undiscovered');
  assert.equal(allSectorStates.find((o) => o.id === 'steam_vent_glass').status, 'discovered');

  const trainingStates = resolveWorldObjectStates({
    discoveredObjects: {
      keycard_vault: true,
      cctv_terminal: true,
      shock_trap: true,
      steam_vent_glass: true,
    },
    sectorContext: 'training',
  });
  assert.equal(trainingStates.find((o) => o.id === 'keycard_vault').status, 'disabled');
  assert.equal(trainingStates.find((o) => o.id === 'shock_trap').status, 'disabled');
  assert.equal(trainingStates.find((o) => o.id === 'cctv_terminal').status, 'discovered');
  assert.equal(trainingStates.find((o) => o.id === 'steam_vent_glass').status, 'discovered');

  const liveFloorStates = resolveWorldObjectStates({
    discoveredObjects: {
      keycard_vault: true,
      cctv_terminal: true,
      shock_trap: true,
      steam_vent_glass: true,
    },
    sectorContext: 'live',
    runMap: {
      isTutorial: false,
      keycards: [],
      breaker: null,
      terminals: [{ id: 1 }],
      traps: [],
      steamVents: [{ id: 1 }],
      hazards: [],
    },
  });
  assert.equal(liveFloorStates.find((o) => o.id === 'keycard_vault').status, 'disabled');
  assert.equal(liveFloorStates.find((o) => o.id === 'cctv_terminal').status, 'discovered');
  assert.equal(liveFloorStates.find((o) => o.id === 'shock_trap').status, 'disabled');
  assert.equal(liveFloorStates.find((o) => o.id === 'steam_vent_glass').status, 'discovered');
});
