// Interactive D3.js Frequency Spectrum Visualizer for the Audio Settings Pane
import {
  SPECTRUM_BAND_COUNT,
  aggregateSpectrumBands,
  buildSpectrumBandCenters,
  formatFrequencyHz,
  synthesizeAmbientSpectrum,
  updatePeakHold,
} from './audioSpectrum.js';

const CHART_W = 460;
const CHART_H = 128;
const MARGIN = { top: 10, right: 18, bottom: 22, left: 18 };
const INNER_W = CHART_W - MARGIN.left - MARGIN.right;
const INNER_H = CHART_H - MARGIN.top - MARGIN.bottom;

export function createAudioSpectrumVisualizer({
  container,
  btnAmbient,
  btnMic,
  btnMode,
  btnPing,
  gainSlider,
  gainReadout,
  dbReadout,
  peakReadout,
  statusBadge,
  sourceNote,
  audio,
  getMixerState,
}) {
  let active = false;
  let rafId = null;
  let lastTs = 0;
  let sourceMode = 'ambient'; // 'ambient' | 'mic'
  let displayMode = 'bars'; // 'bars' | 'wave'
  let sensitivity = 1.0;
  let pulseEnergy = 0;
  let hoveredBandIdx = null;
  let fftScratch = null;
  let peaks = new Array(SPECTRUM_BAND_COUNT).fill(0);
  let lastData = null;

  const bandMeta = buildSpectrumBandCenters(SPECTRUM_BAND_COUNT);
  let svg = null;
  let barsGroup = null;
  let peaksGroup = null;
  let waveAreaPath = null;
  let waveLinePath = null;
  let hoverGuide = null;
  let xScale = null;
  let yScale = null;
  let areaGen = null;
  let lineGen = null;

  function getD3() {
    return typeof window !== 'undefined' ? window.d3 : null;
  }

  function barFillForLevel(level) {
    if (level >= 0.82) return '#ef4444';
    if (level >= 0.56) return '#f59e0b';
    return '#38bdf8';
  }

  function syncToolbarState() {
    if (btnAmbient) {
      const on = sourceMode === 'ambient';
      btnAmbient.classList.toggle('active', on);
      btnAmbient.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (btnMic) {
      const on = sourceMode === 'mic';
      btnMic.classList.toggle('active', on);
      btnMic.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (btnMode) {
      btnMode.textContent = displayMode === 'bars' ? 'WAVE' : 'BARS';
      btnMode.setAttribute(
        'aria-label',
        displayMode === 'bars' ? 'Switch spectrum display to waveform' : 'Switch spectrum display to bars'
      );
    }
    if (gainSlider) {
      const pct = Math.round(((sensitivity - 0.5) / 2.0) * 100);
      gainSlider.value = String(Math.round(sensitivity * 100));
      gainSlider.style.setProperty('--val', `${Math.max(0, Math.min(100, pct))}%`);
    }
    if (gainReadout) {
      gainReadout.textContent = `${sensitivity.toFixed(1)}×`;
    }
  }

  function setNote(text, isWarn = false) {
    if (!sourceNote) return;
    sourceNote.textContent = text;
    sourceNote.classList.toggle('is-warn', Boolean(isWarn));
  }

  function ensureChartMounted() {
    if (svg || !container) return Boolean(svg);
    const d3 = getD3();
    if (!d3) return false;

    container.replaceChildren();
    svg = d3
      .select(container)
      .append('svg')
      .attr('class', 'spectrum-svg')
      .attr('viewBox', `0 0 ${CHART_W} ${CHART_H}`)
      .attr('preserveAspectRatio', 'none')
      .attr('role', 'img')
      .attr('aria-label', 'Real-time D3 frequency spectrum analyzer');

    const defs = svg.append('defs');
    const waveGrad = defs
      .append('linearGradient')
      .attr('id', 'specWaveGrad')
      .attr('x1', '0%')
      .attr('y1', '0%')
      .attr('x2', '0%')
      .attr('y2', '100%');
    waveGrad.append('stop').attr('offset', '0%').attr('stop-color', '#f59e0b').attr('stop-opacity', 0.55);
    waveGrad.append('stop').attr('offset', '55%').attr('stop-color', '#38bdf8').attr('stop-opacity', 0.32);
    waveGrad.append('stop').attr('offset', '100%').attr('stop-color', '#38bdf8').attr('stop-opacity', 0.03);

    const plot = svg
      .append('g')
      .attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);

    xScale = d3
      .scaleBand()
      .domain(bandMeta.map((b) => b.index))
      .range([0, INNER_W])
      .paddingInner(0.24)
      .paddingOuter(0.06);

    yScale = d3.scaleLinear().domain([0, 1]).range([INNER_H, 0]);

    // Horizontal dB reference gridlines (-48dB, -24dB, -12dB)
    const gridTicks = [0.25, 0.5, 0.75];
    plot
      .append('g')
      .attr('class', 'spectrum-grid')
      .selectAll('line')
      .data(gridTicks)
      .join('line')
      .attr('x1', 0)
      .attr('x2', INNER_W)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', 'rgba(148, 163, 184, 0.12)')
      .attr('stroke-dasharray', '2,3');

    // Bottom frequency axis ticks (60Hz, 250Hz, 1kHz, 4kHz, 12kHz)
    const tickIndices = [0, 7, 14, 21, 27];
    const axisBottom = d3
      .axisBottom(xScale)
      .tickValues(tickIndices)
      .tickFormat((idx) => (bandMeta[idx] ? `${bandMeta[idx].label}Hz` : ''))
      .tickSize(3);

    plot
      .append('g')
      .attr('class', 'spectrum-axis')
      .attr('transform', `translate(0,${INNER_H})`)
      .call(axisBottom);

    // Wave mode paths
    areaGen = d3
      .area()
      .x((d) => (xScale(d.index) || 0) + xScale.bandwidth() * 0.5)
      .y0(INNER_H)
      .y1((d) => yScale(d.level))
      .curve(d3.curveMonotoneX);

    lineGen = d3
      .line()
      .x((d) => (xScale(d.index) || 0) + xScale.bandwidth() * 0.5)
      .y((d) => yScale(d.level))
      .curve(d3.curveMonotoneX);

    waveAreaPath = plot
      .append('path')
      .attr('class', 'spectrum-wave-area')
      .attr('fill', 'url(#specWaveGrad)')
      .style('display', 'none');

    waveLinePath = plot
      .append('path')
      .attr('class', 'spectrum-wave-line')
      .attr('fill', 'none')
      .attr('stroke', '#38bdf8')
      .attr('stroke-width', 2)
      .style('display', 'none');

    // Bars + peak hold groups
    barsGroup = plot.append('g').attr('class', 'spectrum-bars');
    peaksGroup = plot.append('g').attr('class', 'spectrum-peaks');

    barsGroup
      .selectAll('rect')
      .data(bandMeta)
      .join('rect')
      .attr('class', 'spec-bar')
      .attr('x', (d) => xScale(d.index))
      .attr('width', xScale.bandwidth())
      .attr('y', INNER_H)
      .attr('height', 0)
      .attr('rx', 1.5);

    peaksGroup
      .selectAll('rect')
      .data(bandMeta)
      .join('rect')
      .attr('class', 'spec-peak')
      .attr('x', (d) => xScale(d.index))
      .attr('width', xScale.bandwidth())
      .attr('y', INNER_H)
      .attr('height', 2)
      .attr('fill', '#fde68a');

    hoverGuide = plot
      .append('line')
      .attr('class', 'spectrum-hover-guide')
      .attr('y1', 0)
      .attr('y2', INNER_H)
      .attr('stroke', 'rgba(251, 191, 36, 0.55)')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2,2')
      .style('opacity', 0);

    // Interactive invisible hit bands for smooth hover/tap inspection
    plot
      .append('g')
      .attr('class', 'spectrum-hit-layer')
      .selectAll('rect')
      .data(bandMeta)
      .join('rect')
      .attr('x', (d) => xScale(d.index))
      .attr('y', 0)
      .attr('width', Math.max(8, xScale.step()))
      .attr('height', INNER_H)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('pointerenter pointermove', (_event, d) => {
        hoveredBandIdx = d.index;
        const cx = (xScale(d.index) || 0) + xScale.bandwidth() * 0.5;
        hoverGuide.attr('x1', cx).attr('x2', cx).style('opacity', 1);
        updateReadouts(lastData);
      })
      .on('click', (_event, d) => {
        hoveredBandIdx = hoveredBandIdx === d.index ? null : d.index;
        if (hoveredBandIdx === null) {
          hoverGuide.style('opacity', 0);
        } else {
          const cx = (xScale(d.index) || 0) + xScale.bandwidth() * 0.5;
          hoverGuide.attr('x1', cx).attr('x2', cx).style('opacity', 1);
        }
        updateReadouts(lastData);
      });

    svg.on('pointerleave', () => {
      hoveredBandIdx = null;
      hoverGuide.style('opacity', 0);
      updateReadouts(lastData);
    });

    return true;
  }

  function sampleSpectrum(nowSec) {
    const mixer = typeof getMixerState === 'function' ? getMixerState() : {};
    const sampleRate = audio?.getSampleRate?.() || 44100;

    if (sourceMode === 'mic' && audio?.isMicrophoneActive?.()) {
      const micBins = audio.getMicFrequencyData(fftScratch);
      if (micBins) {
        fftScratch = micBins;
        return aggregateSpectrumBands(micBins, {
          bandCount: SPECTRUM_BAND_COUNT,
          sampleRate,
          sensitivity,
        });
      }
    }

    const liveBins = audio?.getOutputFrequencyData?.(fftScratch);
    if (liveBins) {
      fftScratch = liveBins;
      let maxBin = 0;
      for (let i = 0; i < liveBins.length; i++) {
        if (liveBins[i] > maxBin) maxBin = liveBins[i];
      }
      if (maxBin > 4) {
        return aggregateSpectrumBands(liveBins, {
          bandCount: SPECTRUM_BAND_COUNT,
          sampleRate,
          sensitivity,
        });
      }
    }

    return synthesizeAmbientSpectrum(nowSec, {
      sfxVol: mixer.sfxVol ?? 0.9,
      ambVol: mixer.ambVol ?? 0.7,
      musicVol: mixer.musicVol ?? 0.55,
      muted: Boolean(mixer.muted),
      bandCount: SPECTRUM_BAND_COUNT,
      sensitivity,
      pulseEnergy,
    });
  }

  function updateReadouts(data) {
    if (!data) return;
    const inspected =
      hoveredBandIdx !== null && data.bands[hoveredBandIdx] ? data.bands[hoveredBandIdx] : null;
    if (dbReadout) {
      dbReadout.textContent = inspected
        ? `${formatFrequencyHz(inspected.hz)} · ${inspected.db.toFixed(1)} dB`
        : `${data.rmsDb.toFixed(1)} dB RMS`;
    }
    if (peakReadout) {
      peakReadout.textContent = inspected
        ? `BAND #${inspected.index + 1}`
        : `PEAK ${formatFrequencyHz(data.peakHz)}`;
    }
    if (statusBadge) {
      statusBadge.textContent = data.status.label;
      statusBadge.style.color = data.status.color;
      statusBadge.style.borderColor = `${data.status.color}66`;
    }
  }

  function renderFrame(ts) {
    if (!active) return;
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    pulseEnergy = Math.max(0, pulseEnergy - dt * 1.45);

    if (ensureChartMounted()) {
      const data = sampleSpectrum(ts / 1000);
      lastData = data;
      peaks = updatePeakHold(
        data.bands.map((b) => b.level),
        peaks,
        dt,
        0.55
      );

      const showBars = displayMode === 'bars';
      barsGroup.style('display', showBars ? null : 'none');
      peaksGroup.style('display', showBars ? null : 'none');
      waveAreaPath.style('display', showBars ? 'none' : null);
      waveLinePath.style('display', showBars ? 'none' : null);

      if (showBars) {
        barsGroup
          .selectAll('rect.spec-bar')
          .data(data.bands)
          .attr('y', (d) => yScale(d.level))
          .attr('height', (d) => Math.max(1.5, INNER_H - yScale(d.level)))
          .attr('fill', (d) =>
            hoveredBandIdx === d.index ? '#fde047' : barFillForLevel(d.level)
          )
          .attr('opacity', (d) => (hoveredBandIdx === null || hoveredBandIdx === d.index ? 0.94 : 0.48));

        peaksGroup
          .selectAll('rect.spec-peak')
          .data(peaks)
          .attr('y', (p) => Math.max(0, yScale(p) - 2))
          .attr('opacity', (p) => (p > 0.04 ? 0.92 : 0.15));
      } else {
        waveAreaPath.datum(data.bands).attr('d', areaGen);
        waveLinePath
          .datum(data.bands)
          .attr('d', lineGen)
          .attr('stroke', data.status.color);
      }

      updateReadouts(data);
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  async function selectSource(nextMode) {
    if (nextMode === 'mic') {
      setNote('Requesting microphone permission…', false);
      const res = await audio.startMicrophoneMonitor();
      if (res && res.ok) {
        sourceMode = 'mic';
        setNote('LIVE MIC INPUT — Real-time room noise monitor (no speaker loopback).', false);
      } else {
        sourceMode = 'ambient';
        setNote(res?.error || 'Mic unavailable — monitoring ambient mix.', true);
      }
    } else {
      audio.stopMicrophoneMonitor();
      sourceMode = 'ambient';
      setNote('AMBIENT MIX — Live Web Audio FFT + facility hum floor. Hover bands to inspect.', false);
    }
    syncToolbarState();
  }

  if (btnAmbient) {
    btnAmbient.addEventListener('click', () => selectSource('ambient'));
  }
  if (btnMic) {
    btnMic.addEventListener('click', () => selectSource('mic'));
  }
  if (btnMode) {
    btnMode.addEventListener('click', () => {
      displayMode = displayMode === 'bars' ? 'wave' : 'bars';
      syncToolbarState();
    });
  }
  if (btnPing) {
    btnPing.addEventListener('click', () => {
      audio.unlock({ fromGesture: true });
      if (typeof audio.playSonar === 'function') audio.playSonar();
      else if (typeof audio.playUiTap === 'function') audio.playUiTap(true);
      pulseEnergy = 1.0;
    });
  }
  if (gainSlider) {
    gainSlider.addEventListener('input', () => {
      sensitivity = Math.max(0.5, Math.min(2.5, Number(gainSlider.value) / 100));
      syncToolbarState();
    });
  }

  function start() {
    if (active) return;
    active = true;
    lastTs = 0;
    ensureChartMounted();
    syncToolbarState();
    if (sourceMode === 'ambient') {
      setNote('AMBIENT MIX — Live Web Audio FFT + facility hum floor. Hover bands to inspect.', false);
    }
    rafId = requestAnimationFrame(renderFrame);
  }

  function stop() {
    active = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sourceMode === 'mic') {
      audio.stopMicrophoneMonitor();
      sourceMode = 'ambient';
      syncToolbarState();
    }
  }

  syncToolbarState();

  return {
    start,
    stop,
    selectSource,
    triggerTestPulse: () => {
      pulseEnergy = 1.0;
    },
    getState: () => ({ active, sourceMode, displayMode, sensitivity, hoveredBandIdx }),
  };
}
