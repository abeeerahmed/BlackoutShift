// Pure frequency-spectrum DSP helpers for the Audio Settings D3 visualizer

export const SPECTRUM_BAND_COUNT = 28;
export const SPECTRUM_MIN_HZ = 60;
export const SPECTRUM_MAX_HZ = 12000;

export function buildSpectrumBandCenters(
  bandCount = SPECTRUM_BAND_COUNT,
  minHz = SPECTRUM_MIN_HZ,
  maxHz = SPECTRUM_MAX_HZ
) {
  const count = Math.max(4, Math.min(64, Math.floor(Number(bandCount) || SPECTRUM_BAND_COUNT)));
  const lo = Math.max(20, Number(minHz) || SPECTRUM_MIN_HZ);
  const hi = Math.max(lo + 100, Number(maxHz) || SPECTRUM_MAX_HZ);
  const ratio = hi / lo;
  const centers = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const hz = Math.round(lo * Math.pow(ratio, t));
    centers.push({
      index: i,
      hz,
      label: hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)}k` : `${hz}`,
    });
  }
  return centers;
}

export function formatFrequencyHz(hz) {
  const safe = Math.max(0, Math.round(Number(hz) || 0));
  if (safe >= 1000) return `${(safe / 1000).toFixed(safe >= 10000 ? 1 : 2)} kHz`;
  return `${safe} Hz`;
}

export function normalizedToDb(norm) {
  const clamped = Math.max(0.0005, Math.min(1, Number(norm) || 0));
  return Math.max(-64, Math.min(0, 20 * Math.log10(clamped)));
}

export function classifyNoiseLevel(dbValue) {
  const db = Number.isFinite(dbValue) ? dbValue : -60;
  if (db >= -8) {
    return { level: 'clipping', label: 'ALERT PEAK', color: '#ef4444', risk: 'HIGH' };
  }
  if (db >= -18) {
    return { level: 'loud', label: 'LOUD', color: '#f97316', risk: 'ELEVATED' };
  }
  if (db >= -32) {
    return { level: 'moderate', label: 'MODERATE', color: '#f59e0b', risk: 'CAUTION' };
  }
  if (db >= -48) {
    return { level: 'quiet', label: 'QUIET', color: '#38bdf8', risk: 'LOW' };
  }
  return { level: 'silent', label: 'SILENT', color: '#4ade80', risk: 'STEALTH' };
}

export function aggregateSpectrumBands(
  rawBins,
  {
    bandCount = SPECTRUM_BAND_COUNT,
    sampleRate = 44100,
    sensitivity = 1.0,
    minHz = SPECTRUM_MIN_HZ,
    maxHz = SPECTRUM_MAX_HZ,
  } = {}
) {
  const centers = buildSpectrumBandCenters(bandCount, minHz, maxHz);
  const gain = Math.max(0.25, Math.min(3.0, Number(sensitivity) || 1.0));
  const binCount = rawBins && rawBins.length ? rawBins.length : 0;
  const nyquist = Math.max(4000, (Number(sampleRate) || 44100) * 0.5);

  const bands = [];
  let sumSq = 0;
  let peakLevel = 0;
  let peakHz = centers[0].hz;

  for (let i = 0; i < centers.length; i++) {
    const center = centers[i];
    const prevHz = i === 0 ? minHz * 0.85 : Math.sqrt(centers[i - 1].hz * center.hz);
    const nextHz = i === centers.length - 1 ? maxHz : Math.sqrt(center.hz * centers[i + 1].hz);

    let level = 0;
    if (binCount > 0) {
      const startBin = Math.max(0, Math.min(binCount - 1, Math.floor((prevHz / nyquist) * binCount)));
      const endBin = Math.max(startBin, Math.min(binCount - 1, Math.ceil((nextHz / nyquist) * binCount)));
      let acc = 0;
      let count = 0;
      for (let b = startBin; b <= endBin; b++) {
        acc += (rawBins[b] || 0) / 255;
        count++;
      }
      const avg = count > 0 ? acc / count : 0;
      const frac = centers.length > 1 ? i / (centers.length - 1) : 0.5;
      const tilt = 0.76 + frac * 0.38;
      const shaped = avg > 0 ? Math.pow(avg, 1.12) * tilt : 0;
      level = Math.max(0, Math.min(1, shaped * gain));
    }

    const db = normalizedToDb(level);
    sumSq += level * level;
    if (level > peakLevel) {
      peakLevel = level;
      peakHz = center.hz;
    }

    bands.push({
      index: i,
      hz: center.hz,
      label: center.label,
      level,
      db,
    });
  }

  const rms = bands.length > 0 ? Math.sqrt(sumSq / bands.length) : 0;
  const rmsDb = normalizedToDb(rms);
  const peakDb = normalizedToDb(peakLevel);
  const status = classifyNoiseLevel(Math.max(rmsDb, peakDb - 6));

  return {
    bands,
    rms,
    rmsDb,
    peakLevel,
    peakDb,
    peakHz,
    status,
  };
}

export function updatePeakHold(levels, prevPeaks, dt = 0.016, decayPerSec = 0.52) {
  const safeDt = Math.max(0, Math.min(0.25, Number(dt) || 0.016));
  const decay = Math.max(0.05, Number(decayPerSec) || 0.52) * safeDt;
  const out = new Array(levels.length);
  for (let i = 0; i < levels.length; i++) {
    const cur = Math.max(0, Math.min(1, Number(levels[i]) || 0));
    const prev = Array.isArray(prevPeaks) && Number.isFinite(prevPeaks[i]) ? prevPeaks[i] : 0;
    const decayed = Math.max(0, prev - decay);
    out[i] = Math.max(cur, decayed);
  }
  return out;
}

export function synthesizeAmbientSpectrum(
  timeSec,
  {
    sfxVol = 0.9,
    ambVol = 0.7,
    musicVol = 0.55,
    muted = false,
    bandCount = SPECTRUM_BAND_COUNT,
    sensitivity = 1.0,
    pulseEnergy = 0,
  } = {}
) {
  const centers = buildSpectrumBandCenters(bandCount);
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const gain = Math.max(0.25, Math.min(3.0, Number(sensitivity) || 1.0));
  const effectiveAmb = muted ? 0 : Math.max(0, Math.min(1, Number(ambVol) || 0));
  const effectiveMusic = muted ? 0 : Math.max(0, Math.min(1, Number(musicVol) || 0));
  const effectiveSfx = muted ? 0 : Math.max(0, Math.min(1, Number(sfxVol) || 0));
  const pulse = Math.max(0, Math.min(1, Number(pulseEnergy) || 0));

  const rawLike = new Uint8Array(512);
  for (let b = 0; b < rawLike.length; b++) {
    const hz = (b / rawLike.length) * 22050;
    const logPos = Math.max(0, Math.min(1, Math.log(Math.max(40, hz) / 40) / Math.log(14000 / 40)));
    // Layered bunker HVAC rumble (ambVol), dark synth harmonics (musicVol), and sonar ping transient (sfxVol * pulse)
    const bassHum =
      Math.exp(-Math.pow((logPos - 0.14) / 0.19, 2)) *
      effectiveAmb *
      (0.46 + 0.14 * Math.sin(t * 2.1 + b * 0.28));
    const midScore =
      Math.exp(-Math.pow((logPos - 0.44) / 0.22, 2)) *
      effectiveMusic *
      (0.36 + 0.16 * Math.sin(t * 3.1 - logPos * 8.5) * Math.cos(t * 1.4 + logPos * 5.2));
    const sonarPing =
      Math.exp(-Math.pow((logPos - 0.64) / 0.12, 2)) *
      effectiveSfx *
      pulse *
      (0.92 + 0.12 * Math.sin(t * 16 + b * 0.4));
    const hiss =
      (0.05 + 0.05 * Math.exp(-Math.pow((logPos - 0.82) / 0.2, 2))) *
      effectiveAmb *
      (0.55 + 0.45 * Math.sin(t * 9.3 + b * 1.7));
    const val = Math.max(0, Math.min(1, bassHum + midScore + sonarPing + hiss));
    rawLike[b] = Math.round(val * 255);
  }

  return aggregateSpectrumBands(rawLike, {
    bandCount: centers.length,
    sampleRate: 44100,
    sensitivity: gain,
  });
}
