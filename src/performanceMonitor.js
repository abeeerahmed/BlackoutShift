// Graphics & Simulation Performance Baseline Monitor (Phase 0)
// Fixed-size ring buffers avoid per-frame allocations during profiling.

export function computePercentile(sortedValues, percentile) {
  if (!sortedValues || sortedValues.length === 0) return 0;
  const clamped = Math.max(0, Math.min(100, Number(percentile) || 0));
  if (sortedValues.length === 1) return sortedValues[0];
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((clamped / 100) * sortedValues.length) - 1)
  );
  return sortedValues[idx];
}

export function readJsHeapMB(perfObj = typeof performance !== 'undefined' ? performance : null) {
  const mem = perfObj && perfObj.memory;
  if (!mem || !Number.isFinite(mem.usedJSHeapSize)) return null;
  return Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(1));
}

export function createPerformanceMonitor({ windowSize = 120, spikeThresholdMs = 25 } = {}) {
  const cap = Math.max(16, Math.min(600, Math.floor(windowSize)));
  const frameBuf = new Float64Array(cap);
  const simBuf = new Float64Array(cap);
  const renderBuf = new Float64Array(cap);
  const hudBuf = new Float64Array(cap);
  const sortScratch = new Float64Array(cap);

  let writeIdx = 0;
  let sampleCount = 0;
  let totalFrames = 0;
  let totalSpikes = 0;

  const latestMeta = {
    quality: 'high',
    viewW: 0,
    viewH: 0,
    canvasWidth: 0,
    canvasHeight: 0,
    darkWidth: 0,
    darkHeight: 0,
    dpr: 1,
    darkScale: 0.5,
    visibleMonsters: 0,
    ySortCount: 0,
    gradientAllocs: 0,
    activeLights: 0,
    particles: 0,
    flares: 0,
    smokes: 0,
    ripples: 0,
  };

  function reset() {
    writeIdx = 0;
    sampleCount = 0;
    totalFrames = 0;
    totalSpikes = 0;
  }

  function recordFrame({ frameMs = 0, simMs = 0, renderMs = 0, hudMs = 0, meta = null } = {}) {
    const f = Number.isFinite(frameMs) && frameMs > 0 ? frameMs : 0;
    const s = Number.isFinite(simMs) && simMs >= 0 ? simMs : 0;
    const r = Number.isFinite(renderMs) && renderMs >= 0 ? renderMs : 0;
    const h = Number.isFinite(hudMs) && hudMs >= 0 ? hudMs : 0;

    frameBuf[writeIdx] = f;
    simBuf[writeIdx] = s;
    renderBuf[writeIdx] = r;
    hudBuf[writeIdx] = h;

    writeIdx = (writeIdx + 1) % cap;
    if (sampleCount < cap) sampleCount++;
    totalFrames++;
    if (f > spikeThresholdMs) totalSpikes++;

    if (meta && typeof meta === 'object') {
      for (const key of Object.keys(latestMeta)) {
        if (meta[key] !== undefined) latestMeta[key] = meta[key];
      }
    }
  }

  function _summarizeBuffer(buf) {
    if (sampleCount === 0) {
      return { avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
    }
    let sum = 0;
    let max = 0;
    for (let i = 0; i < sampleCount; i++) {
      const v = buf[i];
      sum += v;
      if (v > max) max = v;
      sortScratch[i] = v;
    }
    const view = sortScratch.subarray(0, sampleCount);
    view.sort();
    return {
      avg: Number((sum / sampleCount).toFixed(2)),
      p50: Number(computePercentile(view, 50).toFixed(2)),
      p95: Number(computePercentile(view, 95).toFixed(2)),
      p99: Number(computePercentile(view, 99).toFixed(2)),
      max: Number(max.toFixed(2)),
    };
  }

  function getSummary() {
    const frame = _summarizeBuffer(frameBuf);
    const sim = _summarizeBuffer(simBuf);
    const render = _summarizeBuffer(renderBuf);
    const hud = _summarizeBuffer(hudBuf);
    const avgFps = frame.avg > 0 ? Number((1000 / frame.avg).toFixed(1)) : 0;

    let windowSpikes = 0;
    for (let i = 0; i < sampleCount; i++) {
      if (frameBuf[i] > spikeThresholdMs) windowSpikes++;
    }

    return {
      samples: sampleCount,
      totalFrames,
      avgFps,
      frameMs: frame,
      simMs: sim,
      renderMs: render,
      hudMs: hud,
      windowSpikes,
      totalSpikes,
      spikeRatioPct: sampleCount > 0 ? Number(((windowSpikes / sampleCount) * 100).toFixed(1)) : 0,
      memoryMB: readJsHeapMB(),
      ...latestMeta,
    };
  }

  return {
    recordFrame,
    getSummary,
    reset,
  };
}
