import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySoundWave,
  computeWaveCrests,
  getItemSoundRippleSpec,
} from './soundWaves.js';

test('classifySoundWave differentiates quiet, pulse, item, sharp, ping, roar, and alarm actions', () => {
  const quiet = classifySoundWave({ maxRadius: 44, source: 'player', subKind: 'crouch' });
  assert.equal(quiet.waveform, 'quiet');
  assert.equal(quiet.ringCount, 1);

  const sprint = classifySoundWave({ maxRadius: 225, source: 'player', subKind: 'sprint' });
  assert.equal(sprint.waveform, 'pulse');
  assert.equal(sprint.ringCount, 3);
  assert.equal(sprint.staggered, true);
  assert.equal(sprint.showPropagationBound, true);

  const itemFlare = classifySoundWave({ maxRadius: 155, source: 'player', subKind: 'item_flare' });
  assert.equal(itemFlare.waveform, 'item');
  assert.equal(itemFlare.ringCount, 3);
  assert.equal(itemFlare.staggered, true);
  assert.equal(itemFlare.showPropagationBound, true);

  const itemEmp = classifySoundWave({ maxRadius: 245, source: 'player', subKind: 'item_emp' });
  assert.equal(itemEmp.waveform, 'item');
  assert.equal(itemEmp.ringCount, 4);

  const glass = classifySoundWave({ maxRadius: 265, source: 'hazard', subKind: 'glass' });
  assert.equal(glass.waveform, 'sharp');
  assert.equal(glass.ringCount, 3);
  assert.ok(Array.isArray(glass.dash));

  const decoy = classifySoundWave({ maxRadius: 350, source: 'decoy', subKind: 'decoy_impact' });
  assert.equal(decoy.waveform, 'ping');
  assert.equal(decoy.ringCount, 3);

  const roar = classifySoundWave({ maxRadius: 310, source: 'monster', subKind: 'warden_roar' });
  assert.equal(roar.waveform, 'roar');
  assert.equal(roar.ringCount, 3);
  assert.ok(roar.wobbleLobes >= 9 && roar.wobbleAmp > 0);

  const alarm = classifySoundWave({ maxRadius: 520, source: 'alarm' });
  assert.equal(alarm.waveform, 'alarm');
  assert.equal(alarm.ringCount, 3);
});

test('getItemSoundRippleSpec returns distinct sound propagation radii for all consumables', () => {
  const ids = ['flare', 'emp', 'cell', 'adrenaline', 'sensor', 'smoke'];
  for (const id of ids) {
    const spec = getItemSoundRippleSpec(id, 1);
    assert.ok(spec, `missing spec for ${id}`);
    assert.ok(spec.maxRadius >= 100);
    assert.ok(spec.ringCount >= 3);
    assert.equal(spec.subKind, `item_${id}`);
  }
  const stealthScaled = getItemSoundRippleSpec('flare', 0.7);
  const fullScaled = getItemSoundRippleSpec('flare', 1.0);
  assert.ok(stealthScaled.maxRadius < fullScaled.maxRadius);
  assert.equal(getItemSoundRippleSpec('unknown_item'), null);
});

test('computeWaveCrests computes monotonically decaying concentric crests, propagation boundary, and epicenter pulse', () => {
  const wave = {
    x: 100,
    y: 120,
    radius: 50,
    maxRadius: 250,
    ...classifySoundWave({ maxRadius: 250, source: 'decoy' }),
  };

  const early = computeWaveCrests(wave, 'high');
  assert.equal(early.crests.length, 3);
  assert.ok(early.crests[0].radius > early.crests[1].radius);
  assert.ok(early.crests[1].radius > early.crests[2].radius);
  assert.ok(early.crests[0].alpha > early.crests[1].alpha);
  assert.ok(early.epicenter);
  assert.equal(early.epicenter.showCrosshair, true);

  const late = computeWaveCrests({ ...wave, radius: 220 }, 'high');
  assert.equal(late.epicenter, null);
  assert.ok(late.crests[0].alpha < early.crests[0].alpha);

  const sprintWave = {
    x: 80,
    y: 90,
    radius: 75,
    maxRadius: 225,
    ...classifySoundWave({ maxRadius: 225, source: 'player', subKind: 'sprint', color: '#fbbf24' }),
  };
  const sprintView = computeWaveCrests(sprintWave, 'high');
  assert.equal(sprintView.crests.length, 3);
  assert.ok(sprintView.crests[0].glowAlpha > 0);
  assert.ok(sprintView.propagationRing);
  assert.equal(sprintView.propagationRing.radius, 225);

  const lowQ = computeWaveCrests(wave, 'low');
  assert.equal(lowQ.crests.length, 2);
  const sprintLowQ = computeWaveCrests(sprintWave, 'low');
  assert.equal(sprintLowQ.propagationRing, null);
});
