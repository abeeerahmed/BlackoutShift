import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySoundWave,
  computeWaveCrests,
  getItemSoundRippleSpec,
  getMonsterSoundRippleSpec,
} from './soundWaves.js';

test('classifySoundWave differentiates quiet, pulse, item, monster_step, sharp, ping, roar, and alarm actions', () => {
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

  const monsterPatrolStep = classifySoundWave({
    maxRadius: 96,
    source: 'monster',
    subKind: 'monster_step',
    color: '#ef4444',
  });
  assert.equal(monsterPatrolStep.waveform, 'monster_step');
  assert.equal(monsterPatrolStep.ringCount, 2);
  assert.equal(monsterPatrolStep.staggered, true);
  assert.ok(monsterPatrolStep.shockwaveFillAlpha > 0);

  const monsterChaseStep = classifySoundWave({
    maxRadius: 144,
    source: 'monster',
    subKind: 'monster_step',
    color: '#ef4444',
    ringCount: 3,
  });
  assert.equal(monsterChaseStep.waveform, 'monster_step');
  assert.equal(monsterChaseStep.ringCount, 3);
  assert.equal(monsterChaseStep.dash, null);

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
  assert.equal(roar.staggered, true);
  assert.equal(roar.showPropagationBound, true);
  assert.ok(roar.shockwaveFillAlpha > 0.15);
  assert.ok(roar.wobbleLobes >= 9 && roar.wobbleAmp > 0);

  const alarm = classifySoundWave({ maxRadius: 520, source: 'alarm' });
  assert.equal(alarm.waveform, 'alarm');
  assert.equal(alarm.ringCount, 3);
});

test('getMonsterSoundRippleSpec returns distinct archetype colors and scales between patrol, chase, and roar', () => {
  const types = ['warden', 'stalker', 'watcher', 'lurker', 'husk'];
  const colors = new Set();
  for (const t of types) {
    const patrolStep = getMonsterSoundRippleSpec(t, 'step', { chasing: false });
    const chaseStep = getMonsterSoundRippleSpec(t, 'step', { chasing: true });
    const alertWave = getMonsterSoundRippleSpec(t, 'alert');
    const roarWave = getMonsterSoundRippleSpec(t, 'roar', { overdrive: t === 'warden' });

    colors.add(patrolStep.color);
    assert.equal(patrolStep.subKind, 'monster_step');
    assert.equal(patrolStep.ringCount, 2);
    assert.equal(chaseStep.ringCount, 3);
    assert.ok(chaseStep.maxRadius > patrolStep.maxRadius);
    assert.ok(alertWave.maxRadius > chaseStep.maxRadius);
    assert.ok(roarWave.maxRadius >= alertWave.maxRadius);
    assert.ok(patrolStep.accentColor && patrolStep.accentColor !== patrolStep.color);
  }
  assert.equal(colors.size, 5, 'each monster archetype should have a distinct acoustic color');

  const rareStep = getMonsterSoundRippleSpec('stalker', 'step', {
    chasing: true,
    variantColor: '#4ade80',
  });
  assert.equal(rareStep.color, '#4ade80');
  assert.equal(rareStep.accentColor, '#bbf7d0');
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

test('computeWaveCrests computes monotonically decaying concentric crests, shockwaveFill, and multi-crest roar wobble', () => {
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

  const roarWave = {
    x: 200,
    y: 220,
    radius: 90,
    maxRadius: 325,
    ...classifySoundWave({
      maxRadius: 325,
      source: 'monster',
      subKind: 'warden_roar',
      color: '#f43f5e',
    }),
  };
  const roarView = computeWaveCrests(roarWave, 'high');
  assert.equal(roarView.crests.length, 3);
  assert.ok(roarView.shockwaveFill && roarView.shockwaveFill.alpha > 0);
  assert.ok(roarView.crests[0].wobble && roarView.crests[1].wobble);
  assert.equal(roarView.crests[0].wobble.phaseSign, 1);
  assert.equal(roarView.crests[1].wobble.phaseSign, -1);
  assert.ok(roarView.epicenter?.showBurst);
  assert.ok(roarView.propagationRing);

  const lowQ = computeWaveCrests(wave, 'low');
  assert.equal(lowQ.crests.length, 2);
  const sprintLowQ = computeWaveCrests(sprintWave, 'low');
  assert.equal(sprintLowQ.propagationRing, null);
  const roarLowQ = computeWaveCrests(roarWave, 'low');
  assert.equal(roarLowQ.shockwaveFill, null);
});
