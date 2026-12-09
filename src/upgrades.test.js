import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_WARDEN_BOUNTY,
  BIOMES,
  SHIFT_CONTRACTS,
  getBiomeForSector,
  sanitizeSave,
  sanitizeMidRun,
  loadSave,
  loadMidRun,
  tryPurchaseUpgrade,
  tryPurchaseConsumable,
  trySellConsumable,
  tryPurchaseSuit,
  tryPurchaseBundle,
  calculateExtractionRewards,
} from './upgrades.js';

test('sector biome mapping assigns S04 to subway vault and rewards include Warden bounty', () => {
  assert.equal(getBiomeForSector(4), BIOMES.subway);
  assert.equal(getBiomeForSector(5), BIOMES.subway);
  assert.equal(getBiomeForSector(6), BIOMES.reactor);

  const bossRewards = calculateExtractionRewards({
    baseBag: 600,
    sectorConfig: {
      sector: 4,
      quota: 525,
      isBossSector: true,
      contract: SHIFT_CONTRACTS.blackout,
    },
    stalkerAlerts: 0,
    closeCalls: 2,
    usedVault: true,
    hp: 2,
    maxHp: 2,
    prevStreak: 2,
  });

  // Surplus = 75 -> +11; blackout 30% of 600 = 180; streak 3*15 = 45; closeCalls 2*12 = 24; boss = 250
  assert.equal(bossRewards.bossBounty, BOSS_WARDEN_BOUNTY);
  assert.equal(bossRewards.surplus, 75);
  assert.equal(bossRewards.surplusBonus, 11);
  assert.equal(bossRewards.contractBonus, 180);
  assert.equal(bossRewards.streakBonus, 45);
  assert.equal(bossRewards.closeCallBonus, 24);
  assert.equal(bossRewards.totalCash, 600 + 11 + 180 + 45 + 24 + 250);
  assert.equal(bossRewards.earnedStars, 3);
  assert.equal(bossRewards.coresEarned, 3); // base + vault + boss
});

test('silent protocol contract awards +$150 only with 0 stalker alerts and streak bonus caps at $120', () => {
  const clean = calculateExtractionRewards({
    baseBag: 300,
    sectorConfig: { sector: 2, quota: 295, isBossSector: false, contract: SHIFT_CONTRACTS.silent },
    stalkerAlerts: 0,
    prevStreak: 15,
  });
  assert.equal(clean.contractBonus, 150);
  assert.equal(clean.streakBonus, 120);

  const alerted = calculateExtractionRewards({
    baseBag: 300,
    sectorConfig: { sector: 2, quota: 295, isBossSector: false, contract: SHIFT_CONTRACTS.silent },
    stalkerAlerts: 1,
    prevStreak: 15,
  });
  assert.equal(alerted.contractBonus, 0);
});

test('upgrade, suit, bundle, and consumable transactions validate funds, caps, and refunds safely', () => {
  const save = sanitizeSave({ bankedCash: 500, relicCores: 12 });

  // Upgrade purchase success & rejection when insufficient funds
  const upOk = tryPurchaseUpgrade(save, 'boots');
  assert.equal(upOk.ok, true);
  assert.equal(save.upgrades.boots, 1);
  assert.equal(save.bankedCash, 220);

  const upFail = tryPurchaseUpgrade(save, 'boots'); // costs 620
  assert.equal(upFail.ok, false);
  assert.equal(upFail.reason, 'insufficient_funds');
  assert.equal(save.upgrades.boots, 1);
  assert.equal(save.bankedCash, 220);

  // Consumable buy + cap + sell
  const buyFlare1 = tryPurchaseConsumable(save, 'flare'); // starts at 1, costs 95
  assert.equal(buyFlare1.ok, true);
  assert.equal(save.inventory.flare, 2);
  assert.equal(save.bankedCash, 125);

  const buyFlare2 = tryPurchaseConsumable(save, 'flare');
  assert.equal(buyFlare2.ok, true);
  assert.equal(save.inventory.flare, 3);
  assert.equal(save.bankedCash, 30);

  const buyFull = tryPurchaseConsumable(save, 'flare');
  assert.equal(buyFull.ok, false);
  assert.equal(buyFull.reason, 'full');

  const sellFlare = trySellConsumable(save, 'flare');
  assert.equal(sellFlare.ok, true);
  assert.equal(save.inventory.flare, 2);
  assert.equal(save.bankedCash, 30 + Math.round(95 * 0.5));

  // Suit purchase via Relic Cores
  const suitFail = tryPurchaseSuit(save, 'ghost', 'cores'); // needs 15 cores
  assert.equal(suitFail.ok, false);
  assert.equal(suitFail.reason, 'insufficient_cores');

  const suitOk = tryPurchaseSuit(save, 'engineer', 'cores'); // costs 6 cores
  assert.equal(suitOk.ok, true);
  assert.equal(save.relicCores, 6);
  assert.equal(save.ownedSuits.engineer, true);
  assert.equal(save.equippedSuit, 'engineer');

  // Bundle purchase via Relic Cores
  const crateOk = tryPurchaseBundle(save, 'relic_supply_crate'); // costs 2 cores
  assert.equal(crateOk.ok, true);
  assert.equal(save.relicCores, 4);
  assert.equal(save.inventory.emp, 1);
  assert.equal(save.inventory.smoke, 1);
  assert.equal(save.inventory.flare, 3);
});

test('save migration backfills clearedSectors from legacy bestSector while preserving progression', () => {
  const legacyV1 = {
    bankedCash: 940,
    bestSector: 4,
    totalExtracts: 7,
    ownedSuits: { scavenger: true, medic: true, engineer: true },
    equippedSuit: 'engineer',
    upgrades: { lens: 2, boots: 1 },
    inventory: { flare: 2, emp: 1 },
    bestiary: { stalker: { seen: 12, deaths: 3 } },
  };
  const migrated = sanitizeSave(legacyV1, '2026-12-08');
  assert.equal(migrated.bankedCash, 940);
  assert.equal(migrated.bestSector, 4);
  assert.deepEqual(migrated.clearedSectors, { '1': true, '2': true, '3': true });
  assert.equal(migrated.equippedSuit, 'engineer');
  assert.equal(migrated.upgrades.lens, 2);
  assert.equal(migrated.inventory.emp, 1);
  assert.equal(migrated.bestiary.stalker.seen, 12);
});

test('corrupted saves and invalid mid-run snapshots recover cleanly without crashing', () => {
  assert.equal(sanitizeSave(null).equippedSuit, 'scavenger');
  assert.equal(sanitizeSave(['corrupt']).bankedCash, 40);

  const dirty = sanitizeSave({
    bankedCash: -500,
    relicCores: NaN,
    equippedSuit: 'specops', // unowned -> must fall back to scavenger
    ownedSuits: { specops: false },
    upgrades: { lens: 99, boots: -3 },
    inventory: { flare: -2, emp: 50 },
    settings: { graphics: 'ultra-broken', sfxVol: 9 },
  });
  assert.equal(dirty.bankedCash, 0);
  assert.equal(dirty.relicCores, 0);
  assert.equal(dirty.equippedSuit, 'scavenger');
  assert.equal(dirty.upgrades.lens, 3);
  assert.equal(dirty.upgrades.boots, 0);
  assert.equal(dirty.inventory.flare, 0);
  assert.equal(dirty.inventory.emp, 3);
  assert.equal(dirty.settings.graphics, 'high');
  assert.equal(dirty.settings.sfxVol, 1);

  assert.equal(sanitizeMidRun(null), null);
  assert.equal(sanitizeMidRun({ sector: 0, map: {} }), null);
  assert.equal(sanitizeMidRun({ sector: 2, map: { grid: [[1]] } }), null);

  // Mock corrupted localStorage in Node to verify loadSave / loadMidRun fault tolerance
  const store = new Map([
    ['blackout_shift_save_v2', '{bad json'],
    ['blackout_shift_midrun_v1', '{"sector": 2, "map": {}}'],
  ]);
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    const recovered = loadSave();
    assert.equal(recovered.bankedCash, 40);
    assert.equal(recovered.equippedSuit, 'scavenger');

    const badMid = loadMidRun();
    assert.equal(badMid, null);
    assert.equal(store.has('blackout_shift_midrun_v1'), false);
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('sanitizeSave migrates legacy saves with discoveredObjects safely', () => {
  const legacy = sanitizeSave({
    bankedCash: 350,
    totalExtracts: 2,
    stats: { vaultsOpened: 1, trapsDisarmed: 2, terminalsHacked: 0 },
  });
  assert.equal(legacy.bankedCash, 350);
  assert.equal(legacy.discoveredObjects.keycard_vault, true);
  assert.equal(legacy.discoveredObjects.shock_trap, true);
  assert.equal(legacy.discoveredObjects.cctv_terminal, true);
  assert.equal(legacy.discoveredObjects.steam_vent_glass, true);
});

test('sanitizeSave defaults touch controls ON with autoAimWalk and migrates legacy auto safely', () => {
  const fresh = sanitizeSave(null);
  assert.equal(fresh.settings.touchControls, 'on');
  assert.equal(fresh.settings.autoAimWalk, true);
  assert.equal(fresh.settings.mobileControlsV2, true);

  const legacyAuto = sanitizeSave({ settings: { touchControls: 'auto' } });
  assert.equal(legacyAuto.settings.touchControls, 'on');
  assert.equal(legacyAuto.settings.mobileControlsV2, true);

  const explicitAuto = sanitizeSave({ settings: { touchControls: 'auto', mobileControlsV2: true, autoAimWalk: false } });
  assert.equal(explicitAuto.settings.touchControls, 'auto');
  assert.equal(explicitAuto.settings.autoAimWalk, false);

  const explicitOff = sanitizeSave({ settings: { touchControls: 'off', mobileControlsV2: true } });
  assert.equal(explicitOff.settings.touchControls, 'off');
});
