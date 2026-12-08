import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSoftClipCurve,
  getFootstepSynthParams,
  getMonsterStepSynthParams,
  getMonsterGrowlSynthParams,
  getItemPickupSynthParams,
} from './audioSynth.js';

const fixedRng = () => 0.5;

test('createSoftClipCurve returns bounded symmetric saturation samples', () => {
  const curve = createSoftClipCurve(3.2, 128);
  assert.equal(curve.length, 128);
  assert.ok(curve[0] <= -0.99 && curve[0] >= -1);
  assert.ok(curve[curve.length - 1] >= 0.99 && curve[curve.length - 1] <= 1);
  for (let i = 0; i < curve.length; i++) {
    assert.ok(Number.isFinite(curve[i]));
    assert.ok(curve[i] >= -1 && curve[i] <= 1);
  }
});

test('getFootstepSynthParams differentiates biomes, stances, wetness, and alternating stride pan', () => {
  const bunkerWalkL = getFootstepSynthParams({ biomeId: 'bunker', intensity: 0.5, stance: 'walk', stepIndex: 0, random: fixedRng });
  const bunkerWalkR = getFootstepSynthParams({ biomeId: 'bunker', intensity: 0.5, stance: 'walk', stepIndex: 1, random: fixedRng });
  const hospitalWalk = getFootstepSynthParams({ biomeId: 'hospital', intensity: 0.5, stance: 'walk', stepIndex: 0, random: fixedRng });
  const reactorSprint = getFootstepSynthParams({ biomeId: 'reactor', intensity: 0.9, stance: 'sprint', stepIndex: 0, random: fixedRng });
  const crouchStep = getFootstepSynthParams({ biomeId: 'bunker', intensity: 0.2, stance: 'crouch', stepIndex: 0, random: fixedRng });
  const wetStep = getFootstepSynthParams({ biomeId: 'subway', intensity: 0.5, stance: 'walk', stepIndex: 0, wet: true, random: fixedRng });

  // Alternating left/right stride stereo micro-pan
  assert.ok(bunkerWalkL.pan < 0);
  assert.ok(bunkerWalkR.pan > 0);
  assert.ok(bunkerWalkR.heel.startFreq > bunkerWalkL.heel.startFreq);

  // Biome surface differentiation: hospital linoleum brighter than bunker concrete
  assert.ok(hospitalWalk.grit.freq > bunkerWalkL.grit.freq);
  assert.ok(reactorSprint.ring.enabled && reactorSprint.ring.gain > bunkerWalkL.ring.gain);

  // Stance dynamics: crouch is quieter and suppresses toe scuff; sprint is louder
  assert.ok(crouchStep.heel.gain < bunkerWalkL.heel.gain);
  assert.equal(crouchStep.toe.enabled, false);
  assert.ok(reactorSprint.heel.gain > bunkerWalkL.heel.gain);

  // Wet boots brighten grit noise
  assert.ok(wetStep.grit.freq > 1000);
});

test('getMonsterStepSynthParams produces distinct signatures for every monster type', () => {
  const stalker = getMonsterStepSynthParams('stalker', { random: fixedRng });
  const watcher = getMonsterStepSynthParams('watcher', { random: fixedRng });
  const husk = getMonsterStepSynthParams('husk', { random: fixedRng });
  const lurker = getMonsterStepSynthParams('lurker', { random: fixedRng });
  const warden = getMonsterStepSynthParams('warden', { random: fixedRng, chasing: true });

  assert.equal(lurker.taps.length, 3);
  assert.equal(warden.clank.enabled, true);
  assert.ok(warden.thud.gain > stalker.thud.gain);
  assert.ok(warden.thud.endFreq < husk.thud.endFreq);
  assert.ok(husk.scrape.gain > watcher.scrape.gain);
});

test('getMonsterGrowlSynthParams creates valid formant, FM, and AM parameters across all monsters and moods', () => {
  const monsters = ['stalker', 'watcher', 'husk', 'lurker', 'warden'];
  const moods = ['ambient', 'alert', 'chase', 'ambush', 'roar'];

  for (const monsterType of monsters) {
    for (const mood of moods) {
      const g = getMonsterGrowlSynthParams({ monsterType, mood, random: fixedRng });
      assert.equal(g.monsterType, monsterType);
      assert.ok(g.duration > 0.25 && g.duration <= 1.35);
      assert.ok(g.gain > 0.05 && g.gain <= 0.4);
      assert.ok(g.carrier.startFreq >= 36);
      assert.ok(g.sub.startFreq >= 22);
      assert.equal(g.formants.length, 2);
      assert.ok(g.formants[0].freq < g.formants[1].freq);
      assert.ok(g.fm.depth > 0 && g.am.rate > 0);
    }
  }

  const wardenRoar = getMonsterGrowlSynthParams({ monsterType: 'warden', mood: 'roar', random: fixedRng });
  const lurkerAmbush = getMonsterGrowlSynthParams({ monsterType: 'lurker', mood: 'ambush', random: fixedRng });
  const stalkerAmbient = getMonsterGrowlSynthParams({ monsterType: 'stalker', mood: 'ambient', random: fixedRng });

  assert.ok(wardenRoar.carrier.startFreq < stalkerAmbient.carrier.startFreq);
  assert.ok(wardenRoar.gain > stalkerAmbient.gain);
  assert.ok(lurkerAmbush.chitterCount >= 3);
  assert.ok(lurkerAmbush.am.rate > stalkerAmbient.am.rate);
});

test('getItemPickupSynthParams returns distinct multi-layered synth recipes per item kind', () => {
  const battery = getItemPickupSynthParams({ kind: 'battery' });
  const keycard = getItemPickupSynthParams({ kind: 'keycard' });
  const adrenaline = getItemPickupSynthParams({ kind: 'adrenaline' });
  const gear = getItemPickupSynthParams({ kind: 'gear' });
  const gearCombo = getItemPickupSynthParams({ kind: 'gear', combo: 3 });

  assert.equal(battery.latch.kind, 'inductive');
  assert.equal(keycard.latch.kind, 'swipe');
  assert.equal(adrenaline.latch.kind, 'hiss');
  assert.ok(battery.tones.length >= 3);
  assert.ok(keycard.tones[0].freq > gear.tones[0].freq);
  assert.ok(gearCombo.tones[0].freq > gear.tones[0].freq);
});
