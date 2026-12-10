import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOSS_WARDEN_BOUNTY,
  BIOMES,
  SHIFT_CONTRACTS,
  BASE_BELT_CAPACITY,
  getBiomeForSector,
  getBeltCapacity,
  getBeltUsed,
  getBeltRemaining,
  getBundleQuote,
  getOverQuotaTier,
  sanitizeSave,
  sanitizeMidRun,
  loadSave,
  loadMidRun,
  tryPurchaseUpgrade,
  tryPurchaseConsumable,
  trySellConsumable,
  tryPurchaseSuit,
  tryPurchaseBundle,
  tryPurchaseBlackMarketGear,
  tryPurchaseInsurance,
  tryAcceptBountyContract,
  tryRerollBlackMarket,
  advanceBlackMarketAfterShift,
  resolveDeathLoadoutStakes,
  calculateExtractionRewards,
} from './upgrades.js';
import {
  INSURANCE_COST,
  MARKET_REROLL_COST,
  getBlackMarketOffers,
  evaluateHighStakesContract,
} from './blackMarket.js';

test('sector biome mapping assigns S04 to subway vault and rewards include Warden bounty & sector-gated Cores', () => {
  assert.equal(getBiomeForSector(4), BIOMES.subway);
  assert.equal(getBiomeForSector(5), BIOMES.subway);
  assert.equal(getBiomeForSector(6), BIOMES.reactor);

  // First-ever S01 clear grants a one-time +1◆ First-Clear Core; repeat S01 clears yield 0◆ (Salvage Scrap instead)
  const firstS01 = calculateExtractionRewards({
    baseBag: 200,
    sectorConfig: { sector: 1, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
  });
  assert.equal(firstS01.coresEarned, 1);
  assert.equal(firstS01.firstClearCoreAwarded, true);
  assert.equal(firstS01.overQuotaTier, 1);

  const repeatS01 = calculateExtractionRewards({
    baseBag: 200,
    sectorConfig: { sector: 1, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    firstClearCores: { '1': true },
  });
  assert.equal(repeatS01.coresEarned, 0);
  assert.equal(repeatS01.firstClearCoreAwarded, false);
  assert.ok(repeatS01.scrapEarned >= 9);

  // Boss S04 with vault & lockdown broken earns Vault (+1) + Boss (+2) = 3 Cores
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
    bossLockdownBroken: true,
    hp: 2,
    maxHp: 2,
    prevStreak: 2,
  });

  // Surplus = 75 -> +11; blackout 30% of 600 = 180; streak 3*15 = 45; closeCalls 2*12 = 24; boss+lockdown = 350
  assert.equal(bossRewards.bossBounty, BOSS_WARDEN_BOUNTY + 100);
  assert.equal(bossRewards.surplus, 75);
  assert.equal(bossRewards.surplusBonus, 11);
  assert.equal(bossRewards.contractBonus, 180);
  assert.equal(bossRewards.streakBonus, 45);
  assert.equal(bossRewards.closeCallBonus, 24);
  assert.equal(bossRewards.totalCash, 600 + 11 + 180 + 45 + 24 + 350);
  assert.equal(bossRewards.earnedStars, 3);
  assert.equal(bossRewards.coresEarned, 3); // vault (+1) + boss lockdown (+2)
});

test('Over-Quota Push-Your-Luck tiers award +35%/+1◆ at 150% and +75%/+2◆ at 200% on S03+ (and bonus Scrap on S01-S02 T1)', () => {
  const t150 = getOverQuotaTier(270, 180);
  assert.equal(t150.tier, 2);
  assert.equal(t150.bonusCores, 1);
  assert.equal(t150.threatSpeedMult, 1.1);

  const t200 = getOverQuotaTier(360, 180);
  assert.equal(t200.tier, 3);
  assert.equal(t200.bonusCores, 2);
  assert.equal(t200.threatSpeedMult, 1.18);

  // Sector 03+ grants repeatable Over-Quota Relic Cores
  const rew150 = calculateExtractionRewards({
    baseBag: 270,
    sectorConfig: { sector: 3, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
  });
  assert.equal(rew150.overQuotaTier, 2);
  assert.equal(rew150.surplusBonus, Math.round(270 * 0.35));
  assert.equal(rew150.coresEarned, 1);

  const rew200 = calculateExtractionRewards({
    baseBag: 360,
    sectorConfig: { sector: 3, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
  });
  assert.equal(rew200.overQuotaTier, 3);
  assert.equal(rew200.surplusBonus, Math.round(360 * 0.75));
  assert.equal(rew200.coresEarned, 2);

  // Repeat Sector 01 Threat I converts over-quota Core slots into Salvage Scrap instead of Core farming
  const rew200S01Repeat = calculateExtractionRewards({
    baseBag: 360,
    sectorConfig: { sector: 1, quota: 180, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    firstClearCores: { '1': true },
  });
  assert.equal(rew200S01Repeat.coresEarned, 0);
  assert.ok(rew200S01Repeat.scrapEarned >= 22);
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

test('5-tier Sector & Threat-gated upgrades enforce Credits, Salvage Scrap, and Relic Cores across Tiers 1-5', () => {
  const save = sanitizeSave({ bankedCash: 15000, salvageScrap: 500, relicCores: 20, clearedSectors: {} });

  // Tier 1 requires Credits; Tier 2 requires Credits + Salvage Scrap
  assert.equal(tryPurchaseUpgrade(save, 'boots').ok, true);
  assert.equal(tryPurchaseUpgrade(save, 'boots').ok, true);
  assert.equal(save.upgrades.boots, 2);

  // Tier 3 requires Sector 02 clear
  const t3Locked = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t3Locked.ok, false);
  assert.equal(t3Locked.reason, 'sector_locked');
  assert.equal(t3Locked.reqClearedSector, 2);

  save.clearedSectors['2'] = true;
  assert.equal(tryPurchaseUpgrade(save, 'boots').ok, true);
  assert.equal(save.upgrades.boots, 3);

  // Tier 4 Masterwork blocked until Sector 04 cleared
  const t4Locked = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t4Locked.ok, false);
  assert.equal(t4Locked.reason, 'sector_locked');
  assert.equal(t4Locked.reqClearedSector, 4);

  // Unlock S04 -> Tier 4 consumes Credits, Scrap, AND Cores
  save.clearedSectors['4'] = true;
  const coresBeforeT4 = save.relicCores;
  const t4Ok = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t4Ok.ok, true);
  assert.equal(save.upgrades.boots, 4);
  assert.equal(save.relicCores, coresBeforeT4 - 3);

  // Tier 5 Apex blocked until Sector 06 cleared AND Threat Tier II unlocked
  const t5Locked = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t5Locked.ok, false);
  assert.equal(t5Locked.reason, 'sector_locked');

  save.clearedSectors['6'] = true;
  const t5ThreatLocked = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t5ThreatLocked.ok, false);
  assert.equal(t5ThreatLocked.reason, 'threat_locked');

  save.threatTierUnlocked = 2;
  const t5Ok = tryPurchaseUpgrade(save, 'boots');
  assert.equal(t5Ok.ok, true);
  assert.equal(save.upgrades.boots, 5);
  assert.equal(tryPurchaseUpgrade(save, 'boots').reason, 'maxed');
});

test('Operator recruitment enforces Sector Clearance + Credits, Salvage Scrap, and Relic Cores', () => {
  const save = sanitizeSave({ bankedCash: 5000, salvageScrap: 200, relicCores: 30, clearedSectors: {} });

  // Engineer requires Sector 01 clear
  const locked = tryPurchaseSuit(save, 'engineer');
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'sector_locked');

  save.clearedSectors['1'] = true;
  const lowScrap = sanitizeSave({ bankedCash: 2000, salvageScrap: 0, relicCores: 10, clearedSectors: { '1': true } });
  assert.equal(tryPurchaseSuit(lowScrap, 'engineer').reason, 'insufficient_scrap');

  const lowCores = sanitizeSave({ bankedCash: 2000, salvageScrap: 100, relicCores: 1, clearedSectors: { '1': true } });
  assert.equal(tryPurchaseSuit(lowCores, 'engineer').reason, 'insufficient_cores');

  const ok = tryPurchaseSuit(save, 'engineer');
  assert.equal(ok.ok, true);
  assert.equal(save.ownedSuits.engineer, true);
  assert.equal(save.equippedSuit, 'engineer');
  assert.equal(save.bankedCash, 5000 - 1150);
  assert.equal(save.relicCores, 30 - 4);
});

test('Tactical Rig Belt enforces loadout capacity, pro-rates belt crates, and supports Stash delivery', () => {
  // Fresh save starts with 1 flare + 1 cell = 2 used out of BASE_BELT_CAPACITY (3)
  const save = sanitizeSave({ bankedCash: 2000, salvageScrap: 100 });
  assert.equal(getBeltCapacity(save), BASE_BELT_CAPACITY);
  assert.equal(getBeltUsed(save), 2);
  assert.equal(getBeltRemaining(save), 1);

  // Buying 1 flare fills the 3rd slot; buying another direct-to-belt is blocked by belt_full
  assert.equal(tryPurchaseConsumable(save, 'flare').ok, true);
  assert.equal(getBeltUsed(save), 3);
  assert.equal(tryPurchaseConsumable(save, 'emp').reason, 'belt_full');

  // Selling 1 flare frees 1 slot + refunds 50%
  const cashBeforeSell = save.bankedCash;
  const sold = trySellConsumable(save, 'flare');
  assert.equal(sold.ok, true);
  assert.equal(save.bankedCash, cashBeforeSell + Math.round(95 * 0.5));
  assert.equal(getBeltRemaining(save), 1);

  // Explicit belt-targeted Supply Crate with 1 belt slot open pro-rates to 1 item at 20% off
  const quote = getBundleQuote(save, 'tactical_crate', { target: 'belt' });
  assert.equal(quote.reason, 'ok');
  assert.equal(quote.isPartial, true);
  assert.equal(quote.totalCount, 1);
  assert.equal(quote.cost, Math.round(quote.retailTotal * 0.8));

  const boughtCrate = tryPurchaseBundle(save, 'tactical_crate', { target: 'belt' });
  assert.equal(boughtCrate.ok, true);
  assert.equal(getBeltUsed(save), 3);

  // Default Supply Crate delivers to Safe Room Stash (works even when Belt is full!)
  const stashCrate = tryPurchaseBundle(save, 'tactical_crate');
  assert.equal(stashCrate.ok, true);
  assert.equal(stashCrate.target, 'stash');

  // Upgrading Tactical Rig Belt expands capacity to 4
  assert.equal(tryPurchaseUpgrade(save, 'belt').ok, true);
  assert.equal(getBeltCapacity(save), 4);
  assert.equal(getBeltRemaining(save), 1);
});

test('Black Market contraband, proportional Insurance, Bounty Wagers, escalating Rerolls, and KIA stakes work deterministically', () => {
  const save = sanitizeSave({
    bankedCash: 1200,
    inventory: { flare: 2, cell: 1, emp: 0, adrenaline: 0, sensor: 0, smoke: 0 },
  });
  const initialOffers = getBlackMarketOffers(save.blackMarket, save.inventory);
  assert.ok(initialOffers.contraband.cost < initialOffers.contraband.originalCost);

  // Contraband buy succeeds once (delivered to Safe Room Stash) then marks sold_out
  const buyDeal = tryPurchaseBlackMarketGear(save);
  assert.equal(buyDeal.ok, true);
  assert.equal(tryPurchaseBlackMarketGear(save).reason, 'sold_out');

  // Escalating Rerolls ($45 -> $90 -> $150 -> maxed)
  const r1 = tryRerollBlackMarket(save);
  assert.equal(r1.ok, true);
  assert.equal(r1.cost, 45);
  assert.equal(save.blackMarket.rerollCount, 1);
  const r2 = tryRerollBlackMarket(save);
  assert.equal(r2.ok, true);
  assert.equal(r2.cost, 90);
  const r3 = tryRerollBlackMarket(save);
  assert.equal(r3.ok, true);
  assert.equal(r3.cost, 150);
  assert.equal(tryRerollBlackMarket(save).reason, 'already_rerolled');
  assert.equal(MARKET_REROLL_COST, 45);

  // Proportional Insurance buy (30% of Belt retail, min $40) + KIA recovery
  const ins = tryPurchaseInsurance(save);
  assert.equal(ins.ok, true);
  assert.ok(ins.cost >= 40);
  assert.equal(save.rigInsured, true);

  // Accept Bounty Wager
  const wager = tryAcceptBountyContract(save);
  assert.equal(wager.ok, true);
  assert.ok(save.activeBountyContract);

  // Evaluate wager success helper across all 5 contract rules (S03+ Core eligibility)
  assert.equal(evaluateHighStakesContract('bounty_ghost', { extracted: true, stalkerAlerts: 0, sector: 3 }).won, true);
  assert.equal(evaluateHighStakesContract('bounty_ghost', { extracted: true, stalkerAlerts: 1, sector: 3 }).won, false);
  assert.equal(evaluateHighStakesContract('bounty_overquota', { extracted: true, overQuotaTier: 2, sector: 3 }).won, true);
  assert.equal(evaluateHighStakesContract('bounty_untouched', { extracted: true, hp: 2, maxHp: 2, sector: 3 }).won, true);
  assert.equal(evaluateHighStakesContract('bounty_vault', { extracted: true, usedVault: true, sector: 3 }).won, true);
  assert.equal(evaluateHighStakesContract('bounty_objective', { extracted: true, objectiveCompleted: true, sector: 3 }).won, true);

  // KIA with Insurance: belt items preserved, policy consumed, wager forfeited
  const usedBeforeKia = getBeltUsed(save);
  assert.ok(usedBeforeKia >= 2);
  const kiaInsured = resolveDeathLoadoutStakes(save, false);
  assert.equal(kiaInsured.insuredSaved, true);
  assert.equal(kiaInsured.preservedCount, usedBeforeKia);
  assert.ok(kiaInsured.wagerForfeited);
  assert.equal(save.rigInsured, false);
  assert.equal(save.activeBountyContract, null);
  assert.equal(getBeltUsed(save), usedBeforeKia);

  // KIA without Insurance: belt wiped, Stash untouched, small pity Scrap granted!
  const stashBeforeKia = Object.values(save.stash).reduce((a, b) => a + b, 0);
  assert.ok(stashBeforeKia >= 1);
  const kiaUninsured = resolveDeathLoadoutStakes(save, false);
  assert.equal(kiaUninsured.insuredSaved, false);
  assert.equal(kiaUninsured.lostCount, usedBeforeKia);
  assert.equal(getBeltUsed(save), 0);
  assert.equal(Object.values(save.stash).reduce((a, b) => a + b, 0), stashBeforeKia);
  assert.ok(kiaUninsured.pityScrap >= 3);

  // Shift advance rotates Black Market and resets rerollCount
  const prevRotation = save.blackMarket.rotation;
  advanceBlackMarketAfterShift(save);
  assert.equal(save.blackMarket.rotation, prevRotation + 1);
  assert.equal(save.blackMarket.rerollCount, 0);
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
  assert.equal(migrated.upgrades.belt, 0);
  assert.equal(migrated.rigInsured, false);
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
    upgrades: { lens: 99, boots: -3, belt: 99 },
    inventory: { flare: -2, emp: 50 },
    settings: { graphics: 'ultra-broken', sfxVol: 9 },
  });
  assert.equal(dirty.bankedCash, 0);
  assert.equal(dirty.relicCores, 0);
  assert.equal(dirty.equippedSuit, 'scavenger');
  assert.equal(dirty.upgrades.lens, 5);
  assert.equal(dirty.upgrades.belt, 5);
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
