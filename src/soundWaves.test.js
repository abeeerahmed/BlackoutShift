import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySoundWave, computeWaveCrests } from './soundWaves.js';

test('classifySoundWave differentiates quiet, pulse, sharp, ping, roar, and alarm actions', () => {
  const quiet = classifySoundWave({ maxRadius: 44, source: 'player', subKind: 'crouch' });
  assert.equal(quiet.waveform, 'quiet');
  assert.equal(quiet.ringCount, 1);

  const sprint = classifySoundWave({ maxRadius: 225, source: 'player', subKind: 'sprint' });
  assert.equal(sprint.waveform, 'pulse');
  assert.equal(sprint.ringCount, 3);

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

test('computeWaveCrests computes monotonically decaying concentric crests and early epicenter pulse', () => {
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

  const lowQ = computeWaveCrests(wave, 'low');
  assert.equal(lowQ.crests.length, 2);
});
