import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from './map.js';
import {
  LOW_BATTERY_GLITCH_THRESHOLD,
  computeElectromagneticInterference,
  computeFlashlightGlitchState,
} from './beamGlitch.js';

function makeBaseState(overrides = {}) {
  return {
    player: {
      x: 10 * TILE,
      y: 10 * TILE,
      flashlightOn: true,
      hidingLocker: false,
      battery: 85,
      ...(overrides.player || {}),
    },
    map: {
      hazards: [],
      bossPylons: [],
      breaker: null,
      ...(overrides.map || {}),
    },
    monsters: overrides.monsters || [],
    empRings: overrides.empRings || [],
    envEvent: overrides.envEvent || null,
    watcherFlicker: overrides.watcherFlicker || 0,
    envBeamFlicker: overrides.envBeamFlicker || 0,
  };
}

test('flashlight glitch stays inactive at healthy battery (>= 15%) with no nearby EM anomalies', () => {
  const healthy = makeBaseState({ player: { battery: LOW_BATTERY_GLITCH_THRESHOLD } });
  const res = computeFlashlightGlitchState(healthy, 2.5);
  assert.equal(res.active, false);
  assert.equal(res.cause, 'none');
  assert.equal(res.flickerGain, 1);
  assert.equal(res.staticGain, 0);

  // Off flashlight never glitches or plays static even at low battery
  const turnedOff = makeBaseState({ player: { battery: 5, flashlightOn: false } });
  const resOff = computeFlashlightGlitchState(turnedOff, 2.5);
  assert.equal(resOff.active, false);
  assert.equal(resOff.staticGain, 0);
});

test('flashlight glitch activates below 15% battery and scales stronger as battery approaches 0%', () => {
  const at14 = computeFlashlightGlitchState(makeBaseState({ player: { battery: 14 } }), 1.25);
  const at3 = computeFlashlightGlitchState(makeBaseState({ player: { battery: 3 } }), 1.25);

  assert.equal(at14.active, true);
  assert.equal(at14.cause, 'low_battery');
  assert.ok(at14.staticGain > 0);
  assert.ok(at14.chromaOffset > 0);
  assert.ok(at14.sliceCount >= 2);

  assert.equal(at3.active, true);
  assert.equal(at3.cause, 'low_battery');
  assert.ok(at3.intensity > at14.intensity);
  assert.ok(at3.staticGain > at14.staticGain);
});

test('electromagnetic anomalies (electric traps, EMP waves, armed pylons, anomaly entities, EM events) trigger beam glitch', () => {
  // Active electric shock trap nearby
  const nearTrap = makeBaseState({
    map: {
      hazards: [{ type: 'electric', disarmed: false, x: 11.5 * TILE, y: 10 * TILE }],
    },
  });
  const trapEm = computeElectromagneticInterference(nearTrap);
  assert.equal(trapEm.sourceKind, 'shock_trap');
  assert.ok(trapEm.emIntensity > 0.5);

  const trapGlitch = computeFlashlightGlitchState(nearTrap, 3.1);
  assert.equal(trapGlitch.active, true);
  assert.equal(trapGlitch.cause, 'em_anomaly');
  assert.ok(trapGlitch.staticGain > 0.25);

  // Disarmed electric trap produces zero interference
  const disarmedTrap = makeBaseState({
    map: {
      hazards: [{ type: 'electric', disarmed: true, x: 10.5 * TILE, y: 10 * TILE }],
    },
  });
  assert.equal(computeElectromagneticInterference(disarmedTrap).emIntensity, 0);

  // Active EMP wave + low battery reports cause === 'both'
  const bothState = makeBaseState({
    player: { battery: 8 },
    empRings: [{ x: 10 * TILE, y: 10 * TILE, radius: 60, maxRadius: 220, alpha: 0.9 }],
  });
  const bothGlitch = computeFlashlightGlitchState(bothState, 4.2);
  assert.equal(bothGlitch.active, true);
  assert.equal(bothGlitch.cause, 'both');
  assert.ok(bothGlitch.intensity >= 0.8);

  // Rare anomaly variant entity nearby triggers EM glitch
  const nearAnomaly = makeBaseState({
    monsters: [{ type: 'stalker', isRareVariant: true, x: 12 * TILE, y: 10 * TILE }],
  });
  const anomalyGlitch = computeFlashlightGlitchState(nearAnomaly, 2.0);
  assert.equal(anomalyGlitch.active, true);
  assert.equal(anomalyGlitch.cause, 'em_anomaly');
  assert.equal(anomalyGlitch.sourceKind, 'rare_anomaly');

  // Deck-wide breaker interference event triggers EM glitch
  const emEventState = makeBaseState({
    envEvent: { kind: 'breaker_interference', remaining: 5 },
  });
  const evGlitch = computeFlashlightGlitchState(emEventState, 1.8);
  assert.equal(evGlitch.active, true);
  assert.equal(evGlitch.cause, 'em_anomaly');
});
