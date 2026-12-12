import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHudStatChanges,
  getBatteryHudLevel,
  getCarryWeightTier,
  getQuotaHudState,
  getStaminaHudLevel,
} from './hudFeedback.js';

function makePlayer(overrides = {}) {
  return {
    bagValue: 0,
    decoys: 2,
    battery: 100,
    stamina: 100,
    maxStamina: 100,
    sneakExhausted: false,
    hp: 2,
    carryWeight: 0,
    beamMode: 'normal',
    inventory: { flare: 1, emp: 0, cell: 1, adrenaline: 0, sensor: 0, smoke: 0 },
    ...overrides,
  };
}

const cfg = { quota: 200 };

test('initial snapshot suppresses spurious pulses on first frame', () => {
  const { nextState, events } = computeHudStatChanges(null, makePlayer(), cfg);
  assert.equal(events.length, 0);
  assert.equal(nextState.bagValue, 0);
  assert.equal(nextState.batPct, 100);
});

test('emits up, down, and milestone pulses for bag value and quota threshold', () => {
  let state = computeHudStatChanges(null, makePlayer(), cfg).nextState;

  let res = computeHudStatChanges(state, makePlayer({ bagValue: 120 }), cfg);
  assert.deepEqual(res.events, [{ key: 'bag', dir: 'up' }]);
  state = res.nextState;

  res = computeHudStatChanges(state, makePlayer({ bagValue: 240 }), cfg);
  assert.deepEqual(res.events, [
    { key: 'bag', dir: 'up' },
    { key: 'quota', dir: 'milestone' },
  ]);
  state = res.nextState;

  res = computeHudStatChanges(state, makePlayer({ bagValue: 150 }), cfg);
  assert.deepEqual(res.events, [
    { key: 'bag', dir: 'down' },
    { key: 'quota', dir: 'down' },
  ]);
});

test('emits pulses for bolts, rig integrity, carry weight tier, and consumables', () => {
  let state = computeHudStatChanges(null, makePlayer(), cfg).nextState;

  let res = computeHudStatChanges(
    state,
    makePlayer({
      decoys: 1,
      hp: 1,
      carryWeight: 0.4,
      inventory: { flare: 0, emp: 1, cell: 1, adrenaline: 0, sensor: 0, smoke: 0 },
    }),
    cfg
  );
  assert.deepEqual(res.events, [
    { key: 'decoys', dir: 'down' },
    { key: 'weight', dir: 'down' },
    { key: 'rig', dir: 'down' },
    { key: 'consumable:flare', dir: 'down' },
    { key: 'consumable:emp', dir: 'up' },
  ]);
  state = res.nextState;

  res = computeHudStatChanges(state, makePlayer({ decoys: 2, hp: 2, carryWeight: 0.05 }), cfg);
  assert.deepEqual(
    res.events.filter((e) => !e.key.startsWith('consumable:')),
    [
      { key: 'decoys', dir: 'up' },
      { key: 'weight', dir: 'up' },
      { key: 'rig', dir: 'up' },
    ]
  );
});

test('debounces continuous battery/stamina trickle while pulsing meaningful drops, recharges, and low thresholds', () => {
  let state = computeHudStatChanges(null, makePlayer({ battery: 60, stamina: 60 }), cfg).nextState;

  // Small 1-2% trickle does not spam pulse events
  let res = computeHudStatChanges(state, makePlayer({ battery: 58, stamina: 56 }), cfg);
  assert.equal(res.events.length, 0);
  state = res.nextState;

  // Reaching threshold delta triggers smooth down pulse and resets anchor
  res = computeHudStatChanges(state, makePlayer({ battery: 53, stamina: 45 }), cfg);
  assert.deepEqual(res.events, [
    { key: 'battery', dir: 'down' },
    { key: 'stamina', dir: 'down' },
  ]);
  state = res.nextState;

  // Battery cell recharge and stamina recovery emit up pulses
  res = computeHudStatChanges(state, makePlayer({ battery: 95, stamina: 70 }), cfg);
  assert.deepEqual(res.events, [
    { key: 'battery', dir: 'up' },
    { key: 'stamina', dir: 'up' },
  ]);
  state = res.nextState;

  // Crossing into low band triggers down pulse immediately
  res = computeHudStatChanges(state, makePlayer({ battery: 24, stamina: 24 }), cfg);
  assert.deepEqual(res.events, [
    { key: 'battery', dir: 'down' },
    { key: 'stamina', dir: 'down' },
  ]);
});

test('carry weight tiers classify LIGHT, MEDIUM, and HEAVY cleanly', () => {
  assert.equal(getCarryWeightTier(0), 0);
  assert.equal(getCarryWeightTier(0.2), 1);
  assert.equal(getCarryWeightTier(0.36), 2);
});

test('getBatteryHudLevel and getStaminaHudLevel classify normal, low, and <20% critical bands accurately', () => {
  assert.equal(getBatteryHudLevel(100), 'normal');
  assert.equal(getBatteryHudLevel(26), 'normal');
  assert.equal(getBatteryHudLevel(25), 'low');
  assert.equal(getBatteryHudLevel(20), 'low');
  assert.equal(getBatteryHudLevel(19), 'critical');
  assert.equal(getBatteryHudLevel(8), 'critical');
  assert.equal(getBatteryHudLevel(0), 'critical');

  assert.equal(getStaminaHudLevel(100), 'normal');
  assert.equal(getStaminaHudLevel(26), 'normal');
  assert.equal(getStaminaHudLevel(25), 'low');
  assert.equal(getStaminaHudLevel(20), 'low');
  assert.equal(getStaminaHudLevel(19), 'critical');
  assert.equal(getStaminaHudLevel(0), 'critical');
  assert.equal(getStaminaHudLevel(45, true), 'critical');
});

test('crossing below and above 20% critical battery and stamina thresholds emits immediate HUD pulse events', () => {
  let state = computeHudStatChanges(null, makePlayer({ battery: 21, stamina: 21 }), cfg).nextState;
  assert.equal(state.batLevel, 'low');
  assert.equal(state.batCritical, false);
  assert.equal(state.stamLevel, 'low');
  assert.equal(state.stamCritical, false);

  let res = computeHudStatChanges(state, makePlayer({ battery: 19, stamina: 19 }), cfg);
  assert.equal(res.nextState.batLevel, 'critical');
  assert.equal(res.nextState.batCritical, true);
  assert.equal(res.nextState.stamLevel, 'critical');
  assert.equal(res.nextState.stamCritical, true);
  assert.deepEqual(res.events, [
    { key: 'battery', dir: 'down' },
    { key: 'stamina', dir: 'down' },
  ]);
  state = res.nextState;

  res = computeHudStatChanges(state, makePlayer({ battery: 20, stamina: 20 }), cfg);
  assert.equal(res.nextState.batLevel, 'low');
  assert.equal(res.nextState.batCritical, false);
  assert.equal(res.nextState.stamLevel, 'low');
  assert.equal(res.nextState.stamCritical, false);
  assert.deepEqual(res.events, [
    { key: 'battery', dir: 'up' },
    { key: 'stamina', dir: 'up' },
  ]);
});

test('buildSectorEntryIntroPlan staggers quota pill and extraction banner delays and adapts copy per sector type', async () => {
  const { buildSectorEntryIntroPlan } = await import('./hudFeedback.js');

  const standard = buildSectorEntryIntroPlan({ sector: 1, quota: 180 });
  assert.equal(standard.stage, 'SECTOR_INTRO');
  assert.ok(standard.quotaDelayMs >= 650, 'fresh deploy should start sliding in right as the elevator shutter lifts');
  assert.ok(standard.bannerDelayMs > standard.quotaDelayMs);
  assert.equal(standard.bannerText, 'EXTRACTION STANDBY · COLLECT $180 TO CALL LIFT');

  const resumed = buildSectorEntryIntroPlan({ sector: 2, quota: 260 }, { isResume: true });
  assert.ok(resumed.quotaDelayMs < standard.quotaDelayMs, 'resumed run should animate in faster without shutter wait');
  assert.ok(resumed.bannerDelayMs > resumed.quotaDelayMs);

  const boss = buildSectorEntryIntroPlan({ sector: 4, quota: 440, isBossSector: true });
  assert.ok(boss.bannerText.includes('PYLON'));

  const tutorial = buildSectorEntryIntroPlan({ sector: 0, quota: 100 });
  assert.ok(tutorial.bannerText.includes('TRAINING BAY'));
});

test('buildQuotaMetBannerPlan adapts copy for standard vs boss lockdown floors', async () => {
  const { buildQuotaMetBannerPlan } = await import('./hudFeedback.js');

  const std = buildQuotaMetBannerPlan({ sector: 1, isBossSector: false });
  assert.equal(std.stage, 'QUOTA_READY');
  assert.ok(std.bannerText.includes('QUOTA MET'));
  assert.ok(std.bannerText.includes('EXTRACTION LIFT'));

  const boss = buildQuotaMetBannerPlan({ sector: 4, isBossSector: true }, { bossLockdown: true });
  assert.equal(boss.stage, 'QUOTA_READY');
  assert.ok(boss.bannerText.includes('PYLON'));
});

test('getExtractBannerTransition classifies enter, stage shift, arrival, steady, and smooth exit states', async () => {
  const { getExtractBannerTransition } = await import('./hudFeedback.js');

  assert.deepEqual(getExtractBannerTransition('IDLE', 'IDLE', false), {
    action: 'none',
    stageChanged: false,
    isArrival: false,
  });
  assert.deepEqual(getExtractBannerTransition('IDLE', 'CALLING', true), {
    action: 'enter',
    stageChanged: true,
    isArrival: false,
  });
  assert.deepEqual(getExtractBannerTransition('CALLING', 'CALLING', true), {
    action: 'steady',
    stageChanged: false,
    isArrival: false,
  });
  assert.deepEqual(getExtractBannerTransition('CALLING', 'APPROACHING', true), {
    action: 'shift',
    stageChanged: true,
    isArrival: false,
  });
  assert.deepEqual(getExtractBannerTransition('FINAL_HOLD', 'OPEN', true), {
    action: 'arrive',
    stageChanged: true,
    isArrival: true,
  });
  assert.deepEqual(getExtractBannerTransition('OPEN', 'IDLE', false), {
    action: 'exit',
    stageChanged: true,
    isArrival: false,
  });
});

test('getQuotaHudState classifies normal, almost-full (>=80%), and met states and emits almost-full event', () => {
  assert.equal(getQuotaHudState(0, 200), 'normal');
  assert.equal(getQuotaHudState(159, 200), 'normal');
  assert.equal(getQuotaHudState(160, 200), 'almost');
  assert.equal(getQuotaHudState(199, 200), 'almost');
  assert.equal(getQuotaHudState(200, 200), 'met');
  assert.equal(getQuotaHudState(260, 200), 'met');

  let state = computeHudStatChanges(null, makePlayer({ bagValue: 100 }), cfg).nextState;
  assert.equal(state.quotaState, 'normal');

  let res = computeHudStatChanges(state, makePlayer({ bagValue: 165 }), cfg);
  assert.equal(res.nextState.quotaState, 'almost');
  assert.deepEqual(res.events, [
    { key: 'bag', dir: 'up' },
    { key: 'quota', dir: 'almost' },
  ]);
  state = res.nextState;

  res = computeHudStatChanges(state, makePlayer({ bagValue: 205 }), cfg);
  assert.equal(res.nextState.quotaState, 'met');
  assert.deepEqual(res.events, [
    { key: 'bag', dir: 'up' },
    { key: 'quota', dir: 'milestone' },
  ]);
});

test('computeOperatorPerkStatus reflects all 6 operators in real-time across standby, ready, and active states', async () => {
  const { computeOperatorPerkStatus, OPERATOR_PERK_SPECS } = await import('./hudFeedback.js');

  assert.equal(Object.keys(OPERATOR_PERK_SPECS).length, 6);

  // 1. VEX (scavenger): free flare ready -> carrying heavy haul active -> spent standby
  let perk = computeOperatorPerkStatus({
    suitId: 'scavenger',
    player: { carryWeight: 0, shiftBonus: { flare: 1 } },
  });
  assert.equal(perk.key, 'VEX');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '+1 FLARE');

  perk = computeOperatorPerkStatus({
    suitId: 'scavenger',
    player: { carryWeight: 0.25, shiftBonus: { flare: 0 } },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '-12% HAUL');
  assert.equal(perk.status, 'ACTIVE');

  perk = computeOperatorPerkStatus({
    suitId: 'scavenger',
    player: { carryWeight: 0, shiftBonus: { flare: 0 } },
  });
  assert.equal(perk.state, 'standby');

  // 2. DR. KIRA (medic): RIG 3/3 shield -> regenerating stamina -> crit
  perk = computeOperatorPerkStatus({
    suitId: 'medic',
    player: { hp: 3, maxHp: 3, stamina: 115, maxStamina: 115 },
  });
  assert.equal(perk.key, 'KIRA');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.status, 'SHIELD');

  perk = computeOperatorPerkStatus({
    suitId: 'medic',
    player: { hp: 2, maxHp: 3, stamina: 60, maxStamina: 115, sprinting: false, crouching: false },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '+25% REGEN');

  perk = computeOperatorPerkStatus({
    suitId: 'medic',
    player: { hp: 1, maxHp: 3, stamina: 115, maxStamina: 115 },
  });
  assert.equal(perk.state, 'standby');
  assert.equal(perk.status, 'CRIT');

  // 3. JAX (engineer): sensor ready -> prompt in range -> channeling hack
  perk = computeOperatorPerkStatus({
    suitId: 'engineer',
    player: { shiftBonus: { sensor: 1 } },
  });
  assert.equal(perk.key, 'JAX');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '2× + SNSR');

  perk = computeOperatorPerkStatus({
    suitId: 'engineer',
    prompt: { kind: 'terminal' },
    player: { shiftBonus: { sensor: 0 } },
  });
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '2× SPEED');

  perk = computeOperatorPerkStatus({
    suitId: 'engineer',
    player: { channel: { kind: 'terminal' }, shiftBonus: { sensor: 0 } },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '2× HACK');

  // 4. DR. SATO (hazmat): flashlight off + cell ready -> beam on (+25% beam) -> electric hazard immune/recharge
  perk = computeOperatorPerkStatus({
    suitId: 'hazmat',
    player: { flashlightOn: false, shiftBonus: { cell: 1 } },
  });
  assert.equal(perk.key, 'SATO');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '+1 CELL');

  perk = computeOperatorPerkStatus({
    suitId: 'hazmat',
    player: { flashlightOn: true, shiftBonus: { cell: 0 } },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '+25% BEAM');

  perk = computeOperatorPerkStatus({
    suitId: 'hazmat',
    stats: { shockRecharge: false },
    map: { hazards: [{ type: 'electric', x: 100, y: 100, r: 28 }] },
    player: { x: 104, y: 102, radius: 13, flashlightOn: false },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.status, 'IMMUNE');

  perk = computeOperatorPerkStatus({
    suitId: 'hazmat',
    stats: { shockRecharge: true },
    map: { hazards: [{ type: 'electric', x: 100, y: 100, r: 28 }] },
    player: { x: 104, y: 102, radius: 13, flashlightOn: false },
  });
  assert.equal(perk.status, 'RECHARGE');

  // 5. NYX (ghost): idle + smoke -> walking (-28% noise) -> crouching (-30% sneak)
  perk = computeOperatorPerkStatus({
    suitId: 'ghost',
    player: { vx: 0, vy: 0, crouching: false, shiftBonus: { smoke: 1 } },
  });
  assert.equal(perk.key, 'NYX');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '-28% + SMK');

  perk = computeOperatorPerkStatus({
    suitId: 'ghost',
    player: { vx: 80, vy: 0, crouching: false },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '-28% NOISE');

  perk = computeOperatorPerkStatus({
    suitId: 'ghost',
    player: { vx: 0, vy: 0, crouching: true },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '-30% SNEAK');

  // 6. CMDR. KANE (specops): EMP ready -> bolts ready -> sprinting active
  perk = computeOperatorPerkStatus({
    suitId: 'specops',
    player: { vx: 0, vy: 0, sprinting: false, decoys: 4, shiftBonus: { emp: 1 } },
  });
  assert.equal(perk.key, 'KANE');
  assert.equal(perk.state, 'ready');
  assert.equal(perk.effect, '+1 EMP');

  perk = computeOperatorPerkStatus({
    suitId: 'specops',
    player: { vx: 0, vy: 0, sprinting: false, decoys: 4, shiftBonus: { emp: 0 } },
  });
  assert.equal(perk.state, 'ready');
  assert.equal(perk.status, '4 BOLTS');

  perk = computeOperatorPerkStatus({
    suitId: 'specops',
    player: { vx: 260, vy: 0, sprinting: true, decoys: 4 },
  });
  assert.equal(perk.state, 'active');
  assert.equal(perk.effect, '+10% SPRNT');
});

test('computeHudStatChanges emits perk transition pulse only when operator perk status changes', async () => {
  const { computeOperatorPerkStatus } = await import('./hudFeedback.js');
  const basePlayer = makePlayer({ carryWeight: 0, shiftBonus: { flare: 1 } });
  const readyPerk = computeOperatorPerkStatus({ suitId: 'scavenger', player: basePlayer });

  let state = computeHudStatChanges(null, basePlayer, cfg, { perk: readyPerk }).nextState;

  // Same perk state on next tick -> no spurious perk pulse
  let res = computeHudStatChanges(state, basePlayer, cfg, { perk: readyPerk });
  assert.equal(res.events.some((e) => e.key === 'perk'), false);
  state = res.nextState;

  // Transition into active haul mitigation -> emits perk up event
  const heavyPlayer = makePlayer({ carryWeight: 0.28, shiftBonus: { flare: 1 } });
  const activePerk = computeOperatorPerkStatus({ suitId: 'scavenger', player: heavyPlayer });
  res = computeHudStatChanges(state, heavyPlayer, cfg, { perk: activePerk });
  assert.ok(res.events.some((e) => e.key === 'perk' && e.dir === 'up'));
});



