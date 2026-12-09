import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePercentile,
  createPerformanceMonitor,
  readJsHeapMB,
} from './performanceMonitor.js';

test('computePercentile returns exact p50, p95, and p99 bounds on sorted samples', () => {
  assert.equal(computePercentile([], 95), 0);
  assert.equal(computePercentile([16.5], 99), 16.5);

  const arr = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(computePercentile(arr, 50), 50);
  assert.equal(computePercentile(arr, 95), 95);
  assert.equal(computePercentile(arr, 99), 99);
});

test('createPerformanceMonitor tracks FPS, separate sim/render timings, spikes, and ring-buffer rollover', () => {
  const mon = createPerformanceMonitor({ windowSize: 20, spikeThresholdMs: 25 });
  assert.equal(mon.getSummary().samples, 0);
  assert.equal(mon.getSummary().avgFps, 0);

  // Feed 25 frames (rolls over 20-sample window)
  for (let i = 0; i < 25; i++) {
    const isSpike = i === 24;
    mon.recordFrame({
      frameMs: isSpike ? 40 : 16,
      simMs: 1.5,
      renderMs: isSpike ? 28 : 6.5,
      hudMs: 0.4,
      meta: {
        quality: 'high',
        viewW: 844,
        viewH: 390,
        canvasWidth: 1266,
        canvasHeight: 585,
        darkWidth: 548,
        darkHeight: 253,
        dpr: 1.5,
        darkScale: 0.65,
        visibleMonsters: 3,
        gradientAllocs: 22,
        particles: 45,
      },
    });
  }

  const s = mon.getSummary();
  assert.equal(s.samples, 20);
  assert.equal(s.totalFrames, 25);
  assert.equal(s.windowSpikes, 1);
  assert.equal(s.totalSpikes, 1);
  assert.equal(s.spikeRatioPct, 5);
  assert.equal(s.frameMs.p50, 16);
  assert.equal(s.frameMs.p95, 16);
  assert.equal(s.frameMs.p99, 40);
  assert.equal(s.frameMs.max, 40);
  assert.equal(s.simMs.avg, 1.5);
  assert.ok(s.renderMs.avg > s.simMs.avg);
  assert.equal(s.canvasWidth, 1266);
  assert.equal(s.dpr, 1.5);
  assert.equal(s.visibleMonsters, 3);
  assert.equal(s.gradientAllocs, 22);

  mon.reset();
  assert.equal(mon.getSummary().samples, 0);
  assert.equal(mon.getSummary().totalFrames, 0);
});

test('readJsHeapMB handles missing and valid performance.memory safely', () => {
  assert.equal(readJsHeapMB(null), null);
  assert.equal(readJsHeapMB({}), null);
  assert.equal(readJsHeapMB({ memory: { usedJSHeapSize: 42 * 1024 * 1024 } }), 42);
});
