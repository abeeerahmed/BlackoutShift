import test from 'node:test';
import assert from 'node:assert/strict';
import { computeExtractBannerFxState, createArrivalSparkBurst } from './extractBannerFx.js';
import { createRng } from './rng.js';

test('computeExtractBannerFxState escalates chromatic pulse speed and offset across countdown stages', () => {
  const idle = computeExtractBannerFxState({ active: false, timer: 0, stage: 'IDLE' }, 10);
  assert.equal(idle.active, false);
  assert.equal(idle.chromaOffsetPx, 0);

  const calling = computeExtractBannerFxState({ active: true, timer: 9.0, stage: 'CALLING' }, 10);
  const approaching = computeExtractBannerFxState({ active: true, timer: 4.8, stage: 'APPROACHING' }, 10);
  const finalHold = computeExtractBannerFxState({ active: true, timer: 2.1, stage: 'FINAL_HOLD' }, 10);
  const arrived = computeExtractBannerFxState({ active: true, timer: 0, stage: 'OPEN' }, 10);

  assert.equal(calling.isArrived, false);
  assert.ok(approaching.chromaOffsetPx > calling.chromaOffsetPx);
  assert.ok(finalHold.chromaOffsetPx > approaching.chromaOffsetPx);
  assert.ok(finalHold.pulsePeriodSec < approaching.pulsePeriodSec);
  assert.ok(approaching.pulsePeriodSec < calling.pulsePeriodSec);

  assert.equal(arrived.isArrived, true);
  assert.equal(arrived.stage, 'OPEN');
  assert.ok(arrived.chromaOffsetPx > 0);
});

test('createArrivalSparkBurst produces bounded perimeter spark vectors using custom extraction colors', () => {
  const rng = createRng('spark-burst-seed');
  const sparks = createArrivalSparkBurst(24, rng, '#38bdf8', '#bae6fd');
  assert.equal(sparks.length, 24);

  const colors = new Set();
  for (const s of sparks) {
    assert.ok(s.xPct >= 0 && s.xPct <= 100);
    assert.ok(s.yPct >= 0 && s.yPct <= 100);
    assert.ok(s.length >= 8 && s.length <= 18.5);
    assert.ok(s.durationMs >= 620 && s.durationMs <= 1120);
    assert.ok(Math.hypot(s.dx, s.dy) > 20, 'Sparks must project outward from the banner');
    colors.add(s.color);
  }
  assert.ok(colors.size >= 3, 'Spark burst should mix hot white/gold and extraction accent colors');
});
