import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPECTRUM_BAND_COUNT,
  aggregateSpectrumBands,
  buildSpectrumBandCenters,
  classifyNoiseLevel,
  formatFrequencyHz,
  synthesizeAmbientSpectrum,
  updatePeakHold,
} from './audioSpectrum.js';

test('buildSpectrumBandCenters generates monotonic logarithmic frequency bands', () => {
  const centers = buildSpectrumBandCenters(28, 60, 12000);
  assert.equal(centers.length, 28);
  assert.equal(centers[0].hz, 60);
  assert.equal(centers[27].hz, 12000);
  for (let i = 1; i < centers.length; i++) {
    assert.ok(centers[i].hz > centers[i - 1].hz, 'frequencies must increase monotonically');
  }
  assert.equal(formatFrequencyHz(240), '240 Hz');
  assert.equal(formatFrequencyHz(2450), '2.45 kHz');
});

test('aggregateSpectrumBands maps FFT bins accurately and scales with sensitivity', () => {
  const bins = new Uint8Array(128);
  // Put strong energy around ~1 kHz (bin ~6 at 44.1kHz / 22.05kHz Nyquist)
  bins[5] = 200;
  bins[6] = 240;
  bins[7] = 180;

  const base = aggregateSpectrumBands(bins, { bandCount: SPECTRUM_BAND_COUNT, sampleRate: 44100, sensitivity: 1.0 });
  const boosted = aggregateSpectrumBands(bins, { bandCount: SPECTRUM_BAND_COUNT, sampleRate: 44100, sensitivity: 1.8 });

  assert.equal(base.bands.length, SPECTRUM_BAND_COUNT);
  assert.ok(base.peakLevel > 0.4, 'expected strong peak level near 1 kHz');
  assert.ok(base.peakHz >= 500 && base.peakHz <= 1800, `expected dominant freq near 1 kHz, got ${base.peakHz}`);
  assert.ok(boosted.rms >= base.rms, 'higher sensitivity should not reduce RMS level');
  assert.ok(boosted.peakLevel <= 1.0, 'normalized levels must clamp to <= 1.0');
});

test('updatePeakHold captures instantaneous spikes and decays smoothly over time', () => {
  const peaks1 = updatePeakHold([0.8, 0.2, 0.5], [0, 0, 0], 0.016, 0.5);
  assert.deepEqual(peaks1, [0.8, 0.2, 0.5]);

  const peaks2 = updatePeakHold([0.1, 0.2, 0.1], peaks1, 0.2, 0.5);
  assert.ok(Math.abs(peaks2[0] - 0.7) < 0.001, `expected peak decay from 0.8 to 0.7, got ${peaks2[0]}`);
  assert.equal(peaks2[1], 0.2);
  assert.ok(Math.abs(peaks2[2] - 0.4) < 0.001);
});

test('classifyNoiseLevel categorizes stealth noise thresholds accurately', () => {
  assert.equal(classifyNoiseLevel(-60).level, 'silent');
  assert.equal(classifyNoiseLevel(-40).level, 'quiet');
  assert.equal(classifyNoiseLevel(-24).level, 'moderate');
  assert.equal(classifyNoiseLevel(-12).level, 'loud');
  assert.equal(classifyNoiseLevel(-4).level, 'clipping');
});

test('synthesizeAmbientSpectrum responds to mixer volumes, mute state, and test ping pulse', () => {
  const muted = synthesizeAmbientSpectrum(1.2, { ambVol: 0.8, musicVol: 0.6, sfxVol: 0.9, muted: true });
  assert.equal(muted.rms, 0);
  assert.equal(muted.status.level, 'silent');

  const idle = synthesizeAmbientSpectrum(1.2, { ambVol: 0.8, musicVol: 0.6, sfxVol: 0.9, muted: false, pulseEnergy: 0 });
  const pinged = synthesizeAmbientSpectrum(1.2, { ambVol: 0.8, musicVol: 0.6, sfxVol: 0.9, muted: false, pulseEnergy: 1.0 });
  assert.ok(idle.rms > 0.05, 'unmuted ambient mix should have visible noise floor');
  assert.ok(pinged.peakLevel > idle.peakLevel, 'sonar test ping should spike spectrum peak');
});
