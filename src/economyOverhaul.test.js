import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeSave,
  getBeltUsed,
  tryBuyToStash,
  tryPackFromStash,
  tryUnpackToStash,
  tryUnpackAllToStash,
  tryDismantleFromStash,
  getSmartRestockPlan,
  trySmartRestockBelt,
  tryPurchaseInsurance,
  tryPurchaseBlackMarketScrap,
  tryCraftBlueprint,
  trySelectOperatorTalent,
  tryRespecOperatorTalents,
  tryAttuneRelic,
  tryToggleEquipRelic,
  tryAscendThreatTier,
  setSelectedThreatTier,
  toggleHazardDirective,
  resolveDeathLoadoutStakes,
  calculateExtractionRewards,
  getPlayerStats,
  getSectorConfig,
  SHIFT_CONTRACTS,
} from './upgrades.js';
import { computeRigInsuranceCost, getNextRerollCost } from './blackMarket.js';
import {
  TALENT_RESPEC_SCRAP_COST,
  getDeepShiftMultiplier,
  getDeepShiftBonusCores,
  computeDeepShiftFloorPreview,
  getMaxEquippedRelics,
} from './progressionSystems.js';
import {
  WEEKLY_OP_BY_ID,
  getIsoWeekKey,
  createWeeklyOpsState,
  recordWeeklyOpsProgress,
  tryClaimWeeklyOp,
  tryClaimWeeklySweep,
  recordMasteryProgress,
  tryClaimMasteryStage,
  getMasteryPassiveBonuses,
} from './weeklyMastery.js';
import { createRng } from './rng.js';
import { generateMap, validateGeneratedMap } from './map.js';
import { createRunState, useConsumable } from './entities.js';
import { encodeSaveBackup, decodeSaveBackup } from './saveBackup.js';

test('sector-gated Core drops block S01-S02 farming while rewarding S03+, Threat II+, and Deep Shift Floor 3+', () => {
  const s01First = calculateExtractionRewards({
    baseBag: 220,
    sectorConfig: { sector: 1, quota: 180, threatTier: 1, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    firstClearCores: {},
    usedVault: true,
    objectiveCompleted: true,
  });
  assert.equal(s01First.firstClearCoreAwarded, true);
  assert.equal(s01First.coresEarned, 1);

  const s01Repeat = calculateExtractionRewards({
    baseBag: 380,
    sectorConfig: { sector: 1, quota: 180, threatTier: 1, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    firstClearCores: { '1': true },
    usedVault: true,
    objectiveCompleted: true,
  });
  assert.equal(s01Repeat.coresEarned, 0);
  assert.ok(s01Repeat.scrapEarned >= 25);

  const s01Threat2 = calculateExtractionRewards({
    baseBag: 320,
    sectorConfig: { sector: 1, quota: 180, threatTier: 2, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    firstClearCores: { '1': true },
    usedVault: true,
    objectiveCompleted: true,
  });
  assert.ok(s01Threat2.coresEarned >= 2);

  // Deep Shift Floor 3+ yields bonus chain Core
  assert.equal(getDeepShiftMultiplier(1), 1.0);
  assert.equal(getDeepShiftMultiplier(2), 1.35);
  assert.equal(getDeepShiftMultiplier(3), 1.75);
  assert.equal(getDeepShiftBonusCores(3, 3, 1), 1);
  assert.equal(getDeepShiftBonusCores(5, 5, 1), 1);
});

test('diminishing Credit returns apply 0.65x penalty when farming low sectors on Threat I, but not on Threat II+ or Deep Shift', () => {
  const farmed = calculateExtractionRewards({
    baseBag: 200,
    sectorConfig: { sector: 1, quota: 180, threatTier: 1, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    bestSector: 4,
    firstClearCores: { '1': true },
  });
  assert.equal(farmed.farmingPenaltyApplied, true);
  assert.equal(farmed.totalCash, Math.round((farmed.baseBag + farmed.surplusBonus + farmed.streakBonus) * 0.65));

  const threat2Clear = calculateExtractionRewards({
    baseBag: 200,
    sectorConfig: { sector: 1, quota: 180, threatTier: 2, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    bestSector: 4,
    firstClearCores: { '1': true },
  });
  assert.equal(threat2Clear.farmingPenaltyApplied, false);

  const deepFloor = calculateExtractionRewards({
    baseBag: 200,
    sectorConfig: { sector: 1, quota: 180, threatTier: 1, isBossSector: false, contract: SHIFT_CONTRACTS.standard },
    bestSector: 4,
    deepFloor: 2,
    firstClearCores: { '1': true },
  });
  assert.equal(deepFloor.farmingPenaltyApplied, false);
});

test('Safe Room Stash vs Active Belt isolation, Smart 1-Tap Restock, Dismantle, and Proportional Insurance', () => {
  const save = sanitizeSave({
    bankedCash: 1500,
    salvageScrap: 0,
    inventory: { flare: 0, cell: 0, emp: 0, adrenaline: 0, sensor: 0, smoke: 0 },
    stash: { flare: 0, cell: 0, emp: 0, adrenaline: 0, sensor: 0, smoke: 0 },
  });

  // Empty belt cannot purchase Rig Insurance
  const emptyQuote = computeRigInsuranceCost(save.inventory);
  assert.equal(emptyQuote.itemCount, 0);
  assert.equal(emptyQuote.cost, 0);
  assert.equal(tryPurchaseInsurance(save).reason, 'belt_empty');

  // Buy to Stash, pack to Belt, unpack back to Stash, dismantle for Salvage Scrap
  assert.equal(tryBuyToStash(save, 'flare').ok, true);
  assert.equal(tryBuyToStash(save, 'emp').ok, true);
  assert.equal(save.stash.flare, 1);
  assert.equal(save.stash.emp, 1);

  assert.equal(tryPackFromStash(save, 'flare').ok, true);
  assert.equal(save.inventory.flare, 1);
  assert.equal(save.stash.flare, 0);

  // Proportional insurance now enabled (30% of $95 = $29 -> min $40)
  const ins = tryPurchaseInsurance(save);
  assert.equal(ins.ok, true);
  assert.equal(ins.cost, 40);

  // Dismantle EMP from Stash -> Salvage Scrap
  const dis = tryDismantleFromStash(save, 'emp');
  assert.equal(dis.ok, true);
  assert.ok(dis.scrapYield >= 4);
  assert.equal(save.salvageScrap, dis.scrapYield);
  assert.equal(save.stash.emp, 0);

  // Smart 1-Tap Restock pulls from Stash at $0 first, then buys missing at 20% off
  save.stash.cell = 1;
  save.rigInsured = false;
  const plan = getSmartRestockPlan(save, ['flare', 'cell', 'emp']);
  assert.equal(plan.fromStash.some((x) => x.id === 'cell'), true);
  assert.equal(plan.toBuy.some((x) => x.id === 'emp'), true);
  const cashBefore = save.bankedCash;
  const restock = trySmartRestockBelt(save, ['flare', 'cell', 'emp']);
  assert.equal(restock.ok, true);
  assert.equal(save.inventory.cell, 1);
  assert.equal(save.inventory.emp, 1);
  assert.equal(save.stash.cell, 0);
  assert.equal(save.bankedCash, cashBefore - plan.totalCost);

  // Unpack all moves Belt safely into Stash
  assert.equal(tryUnpackToStash(save, 'flare').ok, true);
  assert.equal(save.inventory.flare, 0);
  assert.equal(save.stash.flare, 1);
  const unpackedAll = tryUnpackAllToStash(save);
  assert.equal(unpackedAll.ok, true);
  assert.equal(getBeltUsed(save), 0);
  assert.equal(save.stash.cell, 1);
  assert.equal(save.stash.emp, 1);

  // Black Market Scrap Catalyst converts Credits -> Salvage Scrap
  const scrapBefore = save.salvageScrap;
  const cat = tryPurchaseBlackMarketScrap(save);
  assert.equal(cat.ok, true);
  assert.ok(save.salvageScrap > scrapBefore);
  assert.equal(tryPurchaseBlackMarketScrap(save).reason, 'sold_out');
  assert.equal(getNextRerollCost(0), 45);
  assert.equal(getNextRerollCost(1), 90);
  assert.equal(getNextRerollCost(2), 150);
  assert.equal(getNextRerollCost(3), null);
});

test('Free Operator bonus gadget is consumed BEFORE paid Belt stock (anti-consumption bug fix)', () => {
  // Scavenger starts with +1 free Flare bonus; give 1 paid Flare on Belt too -> total 2 charges
  const save = sanitizeSave({
    ownedSuits: { scavenger: true },
    equippedSuit: 'scavenger',
    inventory: { flare: 1, cell: 0, emp: 0, adrenaline: 0, sensor: 0, smoke: 0 },
  });
  const rng = createRng(101);
  const cfg = getSectorConfig(1, false, rng);
  const map = generateMap(cfg, rng);
  const stats = getPlayerStats(save);
  const state = createRunState(map, cfg, stats, save.inventory, rng);

  assert.equal(state.player.shiftBonus.flare, 1);
  assert.equal(state.player.inventory.flare, 2);

  // First use spends shiftBonus -> NO consume_item event emitted for paid save.inventory!
  state.events.length = 0;
  assert.equal(useConsumable(state, 'flare'), true);
  assert.equal(state.events.some((e) => e.type === 'consume_item'), false);
  assert.equal(state.player.shiftBonus.flare, 0);
  assert.equal(state.player.inventory.flare, 1);

  // Second use spends paid Belt stock -> emits consume_item!
  state.events.length = 0;
  assert.equal(useConsumable(state, 'flare'), true);
  assert.equal(state.events.some((e) => e.type === 'consume_item' && e.id === 'flare'), true);
  assert.equal(state.player.inventory.flare, 0);
});

test('Dynamic map scaling generates valid 28x22 (T1), 32x26 (T2), and 36x28 (T4) layouts', () => {
  const rng1 = createRng(5001);
  const cfgT1 = getSectorConfig(2, false, rng1, { threatTier: 1 });
  const mapT1 = generateMap(cfgT1, rng1);
  assert.equal(mapT1.gridW, 28);
  assert.equal(mapT1.gridH, 22);
  assert.equal(validateGeneratedMap(mapT1).valid, true);

  const rng2 = createRng(5002);
  const cfgT2 = getSectorConfig(2, false, rng2, { threatTier: 2 });
  const mapT2 = generateMap(cfgT2, rng2);
  assert.equal(mapT2.gridW, 32);
  assert.equal(mapT2.gridH, 26);
  assert.equal(validateGeneratedMap(mapT2).valid, true);

  const rng4 = createRng(5004);
  const cfgT4 = getSectorConfig(3, false, rng4, { threatTier: 4 });
  const mapT4 = generateMap(cfgT4, rng4);
  assert.equal(mapT4.gridW, 36);
  assert.equal(mapT4.gridH, 28);
  assert.equal(validateGeneratedMap(mapT4).valid, true);
});

test('Operator Talent Trees, Mk.II Blueprints, Relic Augments, Threat Ascension, and Hazard Directives', () => {
  const save = sanitizeSave({
    bankedCash: 10000,
    salvageScrap: 500,
    relicCores: 50,
    clearedSectors: { '1': true, '2': true, '3': true, '4': true, '5': true, '6': true },
    operatorXp: { scavenger: 3000 }, // Lv.6+ -> Tiers 1 (Lv.2) and 2 (Lv.5) unlocked
    recoveredRelics: { omega_blackbox: 1, null_prism: 1, cryo_resonator: 1 },
  });

  // Talent selection & respec
  const baseStats = getPlayerStats(save);
  assert.equal(trySelectOperatorTalent(save, 'scavenger', 1, 'a').ok, true);
  assert.equal(trySelectOperatorTalent(save, 'scavenger', 2, 'b').ok, true);
  const boostedStats = getPlayerStats(save);
  assert.ok(boostedStats.walkSpeed > baseStats.walkSpeed);
  assert.ok(boostedStats.sprintSpeed > baseStats.sprintSpeed);

  const scrapBeforeRespec = save.salvageScrap;
  const respec = tryRespecOperatorTalents(save, 'scavenger');
  assert.equal(respec.ok, true);
  assert.equal(save.salvageScrap, scrapBeforeRespec - TALENT_RESPEC_SCRAP_COST);
  assert.deepEqual(save.operatorTalents.scavenger, {});

  // Mk.II Blueprint crafting
  const bp = tryCraftBlueprint(save, 'flare');
  assert.equal(bp.ok, true);
  assert.equal(save.gadgetBlueprints.flare, true);
  assert.equal(tryCraftBlueprint(save, 'flare').reason, 'already_crafted');

  // Threat Ascension Tier I -> II expands Relic slots from 1 to 2
  assert.equal(getMaxEquippedRelics(save.threatTierUnlocked), 1);
  const att1 = tryAttuneRelic(save, 'omega_blackbox');
  assert.equal(att1.ok, true);
  assert.equal(att1.autoEquipped, true); // Auto-equips into slot 1
  const att2 = tryAttuneRelic(save, 'null_prism');
  assert.equal(att2.ok, true);
  assert.equal(att2.autoEquipped, false); // Slot 1 already full
  assert.equal(tryToggleEquipRelic(save, 'null_prism').reason, 'slots_full');

  const asc = tryAscendThreatTier(save);
  assert.equal(asc.ok, true);
  assert.equal(save.threatTierUnlocked, 2);
  assert.equal(getMaxEquippedRelics(save.threatTierUnlocked), 2);
  assert.equal(tryToggleEquipRelic(save, 'null_prism').ok, true);
  assert.equal(save.equippedRelics.length, 2);

  // Select Threat Tier & toggle stackable Directives
  assert.equal(setSelectedThreatTier(save, 2).ok, true);
  assert.equal(toggleHazardDirective(save, 'radar_jam').active, true);
  assert.equal(toggleHazardDirective(save, 'apex_hunts').active, true);
  const baseCfg = getSectorConfig(2, false, createRng(77), { threatTier: save.selectedThreatTier });
  const cfg = getSectorConfig(2, false, createRng(77), {
    threatTier: save.selectedThreatTier,
    directives: save.activeDirectives,
  });
  assert.equal(cfg.directives.includes('radar_jam'), true);
  assert.ok(cfg.stalkers > baseCfg.stalkers);
  const dirMap = generateMap(cfg, createRng(77));
  const dirState = createRunState(dirMap, cfg, getPlayerStats(save), save.inventory, createRng(77));
  assert.equal(dirState.radarJammed, true);
});

test('Weekly Operations, Multi-Stage Mastery Contracts, and Deep Shift preview work end-to-end', () => {
  const weekKey = getIsoWeekKey(new Date('2026-12-10T12:00:00Z'));
  assert.match(weekKey, /^\d{4}-W\d{2}$/);

  const save = sanitizeSave({ bankedCash: 100, salvageScrap: 10, relicCores: 0 });
  save.weeklyOps = createWeeklyOpsState(weekKey);

  // Complete and claim all 3 Weekly Ops -> unlock Weekly Sweep jackpot
  for (const opId of save.weeklyOps.opIds) {
    const def = WEEKLY_OP_BY_ID[opId];
    recordWeeklyOpsProgress(save.weeklyOps, def.metric, 10000);
    const claim = tryClaimWeeklyOp(save, opId);
    assert.equal(claim.ok, true);
  }
  const sweep = tryClaimWeeklySweep(save);
  assert.equal(sweep.ok, true);
  assert.ok(save.relicCores >= 3);

  // Advance Mastery Contract through all 4 stages -> unlocks permanent Stage IV passive
  recordMasteryProgress(save.masteryContracts, 'ghost_extracts', 100);
  for (let s = 1; s <= 4; s++) {
    const res = tryClaimMasteryStage(save, 'mastery_ghost');
    assert.equal(res.ok, true);
    assert.equal(res.stageDef.stage, s);
  }
  const passives = getMasteryPassiveBonuses(save.masteryContracts);
  assert.ok(passives.noiseScaleMult < 1);

  // Deep Shift floor preview computes escalating risk/reward cleanly
  const preview = computeDeepShiftFloorPreview({
    currentFloorIndex: 2,
    currentSector: 3,
    threatTier: 1,
    unbankedCash: 650,
    unbankedScrap: 32,
    unbankedCores: 1,
  });
  assert.equal(preview.nextFloorIndex, 3);
  assert.equal(preview.nextSector, 4);
  assert.equal(preview.nextMult, 1.75);
  assert.equal(preview.bonusCoreNext, 1);
});

test('Legacy save migration grants retroactive Scrap and round-trips through Save Backup codes', () => {
  const legacy = {
    bankedCash: 600,
    relicCores: 5,
    bestSector: 4,
    totalExtracts: 5,
    upgrades: { lens: 2, boots: 1 },
    inventory: { flare: 2, emp: 1 },
  };
  const migrated = sanitizeSave(legacy);
  assert.ok(migrated.salvageScrap >= 60);
  assert.equal(migrated.firstClearCores['1'], true);
  assert.equal(migrated.firstClearCores['2'], true);
  assert.equal(migrated.threatTierUnlocked, 1);

  // Abandonment stakes wipe uninsured belt when abandoned mid-run
  const ab = resolveDeathLoadoutStakes(migrated, false, { abandoned: true });
  assert.equal(ab.abandoned, true);
  assert.equal(getBeltUsed(migrated), 0);

  // Round-trip save backup preserves new economy fields
  migrated.salvageScrap = 175;
  migrated.stash.smoke = 4;
  migrated.gadgetBlueprints.emp = true;
  const code = encodeSaveBackup(migrated);
  const decoded = decodeSaveBackup(code);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.save.salvageScrap, 175);
  assert.equal(decoded.save.stash.smoke, 4);
  assert.equal(decoded.save.gadgetBlueprints.emp, true);
});

test('Threat Tiers I-V scale map dimensions, enemy AI aggression, Warden roar cadence, and loot multipliers', () => {
  const save = sanitizeSave({
    bankedCash: 500,
    salvageScrap: 20,
    relicCores: 2,
    clearedSectors: { '1': true, '2': true, '3': true, '4': true },
  });
  const stats = getPlayerStats(save);

  const buildForTier = (tier) => {
    const rng = createRng(9000 + tier);
    // Use Sector 4 (boss sector) so Warden, Stalker, and Watcher are present
    const cfg = getSectorConfig(4, false, rng, { threatTier: tier });
    const map = generateMap(cfg, rng);
    const state = createRunState(map, cfg, stats, save.inventory, rng);
    const stalker = state.monsters.find((m) => m.type === 'stalker');
    const warden = state.monsters.find((m) => m.type === 'warden');
    const rewards = calculateExtractionRewards({
      baseBag: 600,
      sectorConfig: cfg,
      firstClearCores: { '4': true },
      usedVault: true,
      objectiveCompleted: true,
    });
    return { cfg, map, state, stalker, warden, rewards };
  };

  const t1 = buildForTier(1);
  const t3 = buildForTier(3);
  const t5 = buildForTier(5);

  // Map dimensions escalate from Tier I -> III -> V
  assert.equal(t1.map.gridW, 28);
  assert.equal(t1.map.gridH, 22);
  assert.equal(t3.map.gridW, 32);
  assert.equal(t3.map.gridH, 26);
  assert.equal(t5.map.gridW, 36);
  assert.equal(t5.map.gridH, 28);
  assert.equal(validateGeneratedMap(t5.map).valid, true);

  // AI aggression parameters escalate monotonically
  assert.ok(t1.stalker && t3.stalker && t5.stalker);
  assert.ok(t3.stalker.chaseSpeed > t1.stalker.chaseSpeed);
  assert.ok(t5.stalker.chaseSpeed > t3.stalker.chaseSpeed);
  assert.ok(t3.stalker.hearingMult > t1.stalker.hearingMult);
  assert.ok(t5.stalker.hearingMult > t3.stalker.hearingMult);
  assert.ok(t3.stalker.searchDurationBase > t1.stalker.searchDurationBase);
  assert.ok(t5.stalker.searchDurationBase > t3.stalker.searchDurationBase);
  assert.ok(t3.stalker.searchMaxPoints > t1.stalker.searchMaxPoints);
  assert.ok(t3.stalker.doorBashMult > t1.stalker.doorBashMult);
  assert.ok(t5.stalker.doorBashMult > t3.stalker.doorBashMult);
  assert.ok(t3.stalker.gazeRange > t1.stalker.gazeRange);
  assert.ok(t5.stalker.gazeRange > t3.stalker.gazeRange);
  assert.ok(t3.stalker.gazeHalfAngle > t1.stalker.gazeHalfAngle);
  assert.ok(t5.stalker.gazeHalfAngle > t3.stalker.gazeHalfAngle);

  // Boss Warden roar cooldown tightens under higher Threat Tiers
  assert.ok(t1.warden && t3.warden && t5.warden);
  assert.ok(t3.warden.roarCooldown < t1.warden.roarCooldown);
  assert.ok(t5.warden.roarCooldown < t3.warden.roarCooldown);

  // Loot multipliers (Credits, Scrap, Cores) escalate across Tiers I -> III -> V
  assert.ok(t3.rewards.totalCash > t1.rewards.totalCash);
  assert.ok(t5.rewards.totalCash > t3.rewards.totalCash);
  assert.ok(t3.rewards.scrapEarned > t1.rewards.scrapEarned);
  assert.ok(t5.rewards.scrapEarned > t3.rewards.scrapEarned);
  assert.ok(t3.rewards.coresEarned > t1.rewards.coresEarned);
  assert.ok(t5.rewards.coresEarned > t3.rewards.coresEarned);
});

test('Armory icon registry and painted equipment assets cover every operator, talent, rig, gadget, relic, and market item', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    hasIcon,
    RIG_ART_MAP,
    GADGET_ART_MAP,
    RELIC_ART_MAP,
    MARKET_ART_MAP,
    OPERATOR_THEME_META,
    CONSUMABLE_CATEGORY_META,
  } = await import('./armoryIcons.js');
  const { OPERATOR_TALENT_TREES, GADGET_BLUEPRINT_DEFS } = await import('./progressionSystems.js');
  const { RARE_RELIC_CATALOG } = await import('./secretsEncounters.js');
  const { SUIT_DEFS, UPGRADE_DEFS, CONSUMABLE_DEFS } = await import('./upgrades.js');

  for (const suit of SUIT_DEFS) {
    assert.ok(OPERATOR_THEME_META[suit.id], `Missing OPERATOR_THEME_META for ${suit.id}`);
    assert.equal(hasIcon(`op_${suit.id}`), true, `Missing crest icon op_${suit.id}`);
    const tree = OPERATOR_TALENT_TREES[suit.id];
    assert.ok(tree && tree.length === 3, `Expected 3 talent tiers for ${suit.id}`);
    for (const tier of tree) {
      assert.equal(hasIcon(tier.a.id), true, `Missing talent icon ${tier.a.id}`);
      assert.equal(hasIcon(tier.b.id), true, `Missing talent icon ${tier.b.id}`);
    }
  }

  for (const upg of UPGRADE_DEFS) {
    const artPath = RIG_ART_MAP[upg.id];
    assert.ok(artPath, `Missing RIG_ART_MAP entry for ${upg.id}`);
    const diskPath = path.resolve(process.cwd(), artPath.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Rig art file missing on disk: ${artPath}`);
  }

  for (const bp of GADGET_BLUEPRINT_DEFS) {
    const artPath = GADGET_ART_MAP[bp.id];
    assert.ok(artPath, `Missing GADGET_ART_MAP entry for ${bp.id}`);
    const diskPath = path.resolve(process.cwd(), artPath.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Gadget art file missing on disk: ${artPath}`);
  }

  for (const relic of RARE_RELIC_CATALOG) {
    const artPath = RELIC_ART_MAP[relic.id];
    assert.ok(artPath, `Missing RELIC_ART_MAP entry for ${relic.id}`);
    const diskPath = path.resolve(process.cwd(), artPath.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Relic art file missing on disk: ${artPath}`);
  }

  for (const marketKey of ['scrap_lot', 'insurance', 'bounty']) {
    const artPath = MARKET_ART_MAP[marketKey];
    assert.ok(artPath, `Missing MARKET_ART_MAP entry for ${marketKey}`);
    const diskPath = path.resolve(process.cwd(), artPath.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Market art file missing on disk: ${artPath}`);
  }

  for (const navKey of ['nav_vault', 'nav_intel', 'nav_specimens', 'nav_customize']) {
    assert.equal(hasIcon(navKey), true, `Missing Safe Room nav icon ${navKey}`);
  }

  for (const item of CONSUMABLE_DEFS) {
    assert.ok(CONSUMABLE_CATEGORY_META[item.id], `Missing category metadata for ${item.id}`);
  }
});
