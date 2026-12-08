// Pure Web Audio API synthesis parameter generators for BLACKOUT SHIFT.
// Decoupled from AudioContext so every acoustic profile can be unit-tested deterministically.

const BIOME_FOOTSTEP_PROFILES = {
  training: {
    heelStart: 122,
    heelEnd: 46,
    heelWave: 'sine',
    gritFreq: 680,
    gritQ: 1.4,
    ringEnabled: true,
    ringFreq: 420,
    ringWave: 'triangle',
    ringGain: 0.022,
    ringDur: 0.055,
    reverb: false,
  },
  bunker: {
    heelStart: 118,
    heelEnd: 40,
    heelWave: 'sine',
    gritFreq: 560,
    gritQ: 1.25,
    ringEnabled: true,
    ringFreq: 310,
    ringWave: 'triangle',
    ringGain: 0.032,
    ringDur: 0.07,
    reverb: true,
  },
  hospital: {
    heelStart: 148,
    heelEnd: 58,
    heelWave: 'triangle',
    gritFreq: 1380,
    gritQ: 1.9,
    ringEnabled: true,
    ringFreq: 960,
    ringWave: 'sine',
    ringGain: 0.026,
    ringDur: 0.038,
    reverb: true,
  },
  subway: {
    heelStart: 102,
    heelEnd: 34,
    heelWave: 'sine',
    gritFreq: 440,
    gritQ: 1.0,
    ringEnabled: false,
    ringFreq: 260,
    ringWave: 'sine',
    ringGain: 0.015,
    ringDur: 0.06,
    reverb: true,
  },
  reactor: {
    heelStart: 128,
    heelEnd: 44,
    heelWave: 'triangle',
    gritFreq: 920,
    gritQ: 1.75,
    ringEnabled: true,
    ringFreq: 590,
    ringWave: 'sawtooth',
    ringGain: 0.036,
    ringDur: 0.095,
    reverb: true,
  },
};

const MONSTER_STEP_PROFILES = {
  stalker: {
    wave: 'sine',
    startFreq: 96,
    endFreq: 29,
    filterFreq: 240,
    duration: 0.145,
    gain: 0.21,
    scrapeFreq: 1450,
    scrapeQ: 1.8,
    scrapeGain: 0.075,
    scrapeDur: 0.075,
    taps: [],
  },
  watcher: {
    wave: 'triangle',
    startFreq: 74,
    endFreq: 44,
    filterFreq: 190,
    duration: 0.2,
    gain: 0.16,
    scrapeFreq: 2200,
    scrapeQ: 2.6,
    scrapeGain: 0.045,
    scrapeDur: 0.11,
    taps: [],
  },
  husk: {
    wave: 'sawtooth',
    startFreq: 195,
    endFreq: 62,
    filterFreq: 460,
    duration: 0.175,
    gain: 0.16,
    scrapeFreq: 760,
    scrapeQ: 1.4,
    scrapeGain: 0.11,
    scrapeDur: 0.14,
    taps: [],
  },
  lurker: {
    wave: 'triangle',
    startFreq: 138,
    endFreq: 52,
    filterFreq: 360,
    duration: 0.075,
    gain: 0.12,
    scrapeFreq: 2850,
    scrapeQ: 3.1,
    scrapeGain: 0.085,
    scrapeDur: 0.055,
    taps: [
      { delay: 0.0, freq: 2450, dur: 0.024, gain: 0.075 },
      { delay: 0.034, freq: 3120, dur: 0.022, gain: 0.068 },
      { delay: 0.068, freq: 2740, dur: 0.02, gain: 0.052 },
    ],
  },
  warden: {
    wave: 'sawtooth',
    startFreq: 78,
    endFreq: 22,
    filterFreq: 185,
    duration: 0.28,
    gain: 0.3,
    scrapeFreq: 490,
    scrapeQ: 1.3,
    scrapeGain: 0.13,
    scrapeDur: 0.18,
    clankFreq: 245,
    clankGain: 0.095,
    clankDur: 0.14,
    taps: [],
  },
};

const MONSTER_GROWL_PROFILES = {
  stalker: {
    carrierWave: 'sawtooth',
    subWave: 'triangle',
    baseFreq: 108,
    peakRatio: 1.18,
    endRatio: 0.62,
    subRatio: 0.5,
    detuneCents: 14,
    fmRatio: 1.47,
    fmDepth: 34,
    amRate: 19,
    amDepth: 0.34,
    formant1: 350,
    formant2: 1040,
    formantQ: 3.2,
    drive: 3.4,
    breathFreq: 1280,
    breathQ: 1.6,
    breathGain: 0.12,
    duration: 0.62,
    gain: 0.24,
    chitterCount: 0,
  },
  watcher: {
    carrierWave: 'sawtooth',
    subWave: 'sine',
    baseFreq: 146,
    peakRatio: 1.28,
    endRatio: 0.86,
    subRatio: 0.504,
    detuneCents: 22,
    fmRatio: 2.31,
    fmDepth: 48,
    amRate: 11,
    amDepth: 0.28,
    formant1: 470,
    formant2: 1520,
    formantQ: 4.5,
    drive: 2.2,
    breathFreq: 2150,
    breathQ: 2.4,
    breathGain: 0.09,
    duration: 0.78,
    gain: 0.21,
    chitterCount: 0,
  },
  husk: {
    carrierWave: 'sawtooth',
    subWave: 'triangle',
    baseFreq: 86,
    peakRatio: 1.04,
    endRatio: 0.56,
    subRatio: 0.5,
    detuneCents: 9,
    fmRatio: 1.19,
    fmDepth: 22,
    amRate: 7.5,
    amDepth: 0.22,
    formant1: 270,
    formant2: 740,
    formantQ: 3.8,
    drive: 2.8,
    breathFreq: 680,
    breathQ: 1.8,
    breathGain: 0.14,
    duration: 0.74,
    gain: 0.23,
    chitterCount: 0,
  },
  lurker: {
    carrierWave: 'sawtooth',
    subWave: 'square',
    baseFreq: 124,
    peakRatio: 1.32,
    endRatio: 0.52,
    subRatio: 0.75,
    detuneCents: 18,
    fmRatio: 2.08,
    fmDepth: 42,
    amRate: 31,
    amDepth: 0.44,
    formant1: 430,
    formant2: 1340,
    formantQ: 3.4,
    drive: 3.8,
    breathFreq: 1920,
    breathQ: 2.1,
    breathGain: 0.14,
    duration: 0.52,
    gain: 0.24,
    chitterCount: 4,
  },
  warden: {
    carrierWave: 'sawtooth',
    subWave: 'sawtooth',
    baseFreq: 60,
    peakRatio: 1.14,
    endRatio: 0.54,
    subRatio: 0.5,
    detuneCents: 16,
    fmRatio: 1.5,
    fmDepth: 28,
    amRate: 14,
    amDepth: 0.3,
    formant1: 220,
    formant2: 640,
    formantQ: 2.8,
    drive: 4.5,
    breathFreq: 760,
    breathQ: 1.3,
    breathGain: 0.17,
    duration: 0.96,
    gain: 0.3,
    chitterCount: 0,
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function createSoftClipCurve(drive = 2.8, samples = 256) {
  const n = Math.max(32, Math.floor(samples));
  const curve = new Float32Array(n);
  const k = Math.max(0.5, Number(drive) || 2.8);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = clamp(Math.tanh(x * k) / norm, -1, 1);
  }
  return curve;
}

export function getFootstepSynthParams({
  biomeId = 'bunker',
  intensity = 0.5,
  stance = 'walk',
  stepIndex = 0,
  wet = false,
  random = Math.random,
} = {}) {
  const profile = BIOME_FOOTSTEP_PROFILES[biomeId] || BIOME_FOOTSTEP_PROFILES.bunker;
  const clampedIntensity = clamp(Number.isFinite(intensity) ? intensity : 0.5, 0.1, 1);
  const stanceScale = stance === 'sprint' ? 1.24 : stance === 'crouch' ? 0.56 : 1.0;
  const jitter = 0.94 + clamp(random(), 0, 1) * 0.13;
  const footSign = stepIndex % 2 === 0 ? -1 : 1;
  const footPitchBias = footSign < 0 ? 0.97 : 1.03;
  const pitch = jitter * footPitchBias;

  const heelGain = clamp((0.036 + clampedIntensity * 0.088) * stanceScale, 0.015, 0.19);
  const gritGain = clamp((0.028 + clampedIntensity * 0.092) * stanceScale, 0.012, 0.18);
  const ringGain = profile.ringEnabled
    ? clamp(profile.ringGain * (0.45 + clampedIntensity * 0.95) * stanceScale, 0.004, 0.085)
    : 0;

  return {
    biomeId: BIOME_FOOTSTEP_PROFILES[biomeId] ? biomeId : 'bunker',
    stance,
    pan: clamp(footSign * (stance === 'crouch' ? 0.045 : 0.085), -0.25, 0.25),
    reverbSend: profile.reverb && (stance !== 'crouch' || clampedIntensity > 0.45),
    heel: {
      wave: profile.heelWave,
      startFreq: profile.heelStart * pitch * (0.9 + clampedIntensity * 0.22),
      endFreq: Math.max(24, profile.heelEnd * pitch),
      duration: stance === 'sprint' ? 0.068 : stance === 'crouch' ? 0.052 : 0.064,
      gain: heelGain,
    },
    grit: {
      freq: (wet ? Math.max(profile.gritFreq, 1180) : profile.gritFreq) * pitch * (0.85 + clampedIntensity * 0.4),
      q: wet ? 1.15 : profile.gritQ,
      duration: wet ? 0.095 : stance === 'crouch' ? 0.058 : 0.076,
      gain: wet ? clamp(gritGain * 1.18, 0.02, 0.21) : gritGain,
    },
    ring: {
      enabled: profile.ringEnabled && ringGain > 0.005,
      wave: profile.ringWave,
      freq: profile.ringFreq * pitch,
      endFreq: profile.ringFreq * pitch * 0.84,
      duration: profile.ringDur,
      gain: ringGain,
    },
    toe: {
      enabled: stance !== 'crouch',
      delay: stance === 'sprint' ? 0.024 : 0.036,
      freq: (profile.gritFreq * 1.45) * pitch,
      q: 1.7,
      duration: 0.042,
      gain: clamp(gritGain * 0.52, 0.008, 0.095),
    },
  };
}

export function getMonsterStepSynthParams(
  monsterType = 'stalker',
  { stepIndex = 0, chasing = false, random = Math.random } = {}
) {
  const key = MONSTER_STEP_PROFILES[monsterType] ? monsterType : 'stalker';
  const p = MONSTER_STEP_PROFILES[key];
  const jitter = 0.93 + clamp(random(), 0, 1) * 0.14;
  const footBias = stepIndex % 2 === 0 ? 0.97 : 1.03;
  const energy = chasing ? 1.16 : 1.0;

  return {
    monsterType: key,
    thud: {
      wave: p.wave,
      startFreq: p.startFreq * jitter * footBias * (chasing ? 1.08 : 1),
      endFreq: Math.max(20, p.endFreq * jitter),
      filterFreq: p.filterFreq * (chasing ? 1.2 : 1),
      duration: p.duration,
      gain: clamp(p.gain * energy, 0.04, 0.36),
    },
    scrape: {
      freq: p.scrapeFreq * jitter,
      q: p.scrapeQ,
      duration: p.scrapeDur,
      gain: clamp(p.scrapeGain * energy, 0.015, 0.2),
    },
    clank: p.clankFreq
      ? {
          enabled: true,
          freq: p.clankFreq * jitter,
          endFreq: p.clankFreq * jitter * 0.62,
          duration: p.clankDur,
          gain: clamp(p.clankGain * energy, 0.02, 0.16),
        }
      : { enabled: false, freq: 220, endFreq: 140, duration: 0.08, gain: 0 },
    taps: p.taps.map((tap, idx) => ({
      delay: tap.delay * (chasing ? 0.8 : 1),
      freq: tap.freq * jitter * (idx % 2 === 0 ? 1 : 1.04),
      duration: tap.dur,
      gain: clamp(tap.gain * energy, 0.01, 0.14),
    })),
  };
}

export function getMonsterGrowlSynthParams({
  monsterType = 'stalker',
  mood = 'ambient',
  random = Math.random,
} = {}) {
  const key = MONSTER_GROWL_PROFILES[monsterType] ? monsterType : 'stalker';
  const p = MONSTER_GROWL_PROFILES[key];
  const jitter = 0.92 + clamp(random(), 0, 1) * 0.16;

  const moodConfig =
    mood === 'roar'
      ? { gainMult: 1.28, durMult: 1.24, pitchMult: 0.95, peakBoost: 1.18, fmMult: 1.35 }
      : mood === 'alert'
        ? { gainMult: 1.18, durMult: 0.92, pitchMult: 1.14, peakBoost: 1.35, fmMult: 1.3 }
        : mood === 'ambush'
          ? { gainMult: 1.22, durMult: 0.85, pitchMult: 1.1, peakBoost: 1.28, fmMult: 1.4 }
          : mood === 'chase'
            ? { gainMult: 1.12, durMult: 1.0, pitchMult: 1.06, peakBoost: 1.12, fmMult: 1.18 }
            : { gainMult: 0.78, durMult: 0.95, pitchMult: 0.96, peakBoost: 1.0, fmMult: 0.9 };

  const baseFreq = Math.max(36, p.baseFreq * jitter * moodConfig.pitchMult);
  const peakFreq = baseFreq * p.peakRatio * moodConfig.peakBoost;
  const endFreq = Math.max(24, baseFreq * p.endRatio);
  const duration = clamp(p.duration * moodConfig.durMult, 0.28, 1.35);

  return {
    monsterType: key,
    mood,
    duration,
    attack: mood === 'alert' || mood === 'ambush' ? 0.03 : 0.075,
    peakTime: duration * (mood === 'alert' ? 0.24 : 0.34),
    gain: clamp(p.gain * moodConfig.gainMult, 0.08, 0.38),
    drive: clamp(p.drive * (mood === 'ambient' ? 0.85 : 1.12), 1.4, 5.2),
    carrier: {
      wave: p.carrierWave,
      startFreq: baseFreq,
      peakFreq,
      endFreq,
      detuneCents: p.detuneCents,
    },
    sub: {
      wave: p.subWave,
      startFreq: Math.max(22, baseFreq * p.subRatio),
      endFreq: Math.max(20, endFreq * p.subRatio),
      gain: key === 'warden' ? 0.65 : 0.45,
    },
    fm: {
      freq: baseFreq * p.fmRatio,
      depth: p.fmDepth * moodConfig.fmMult,
    },
    am: {
      rate: p.amRate * (mood === 'chase' || mood === 'ambush' ? 1.18 : 1.0),
      depth: clamp(p.amDepth, 0.1, 0.55),
    },
    formants: [
      { freq: p.formant1 * jitter, endFreq: p.formant1 * jitter * 0.76, q: p.formantQ, gain: 0.85 },
      { freq: p.formant2 * jitter, endFreq: p.formant2 * jitter * 0.72, q: p.formantQ * 1.15, gain: 0.55 },
    ],
    breath: {
      freq: p.breathFreq * jitter,
      q: p.breathQ,
      gain: clamp(p.breathGain * moodConfig.gainMult, 0.04, 0.24),
    },
    chitterCount: mood === 'ambient' ? Math.min(2, p.chitterCount) : p.chitterCount,
  };
}

export function getItemPickupSynthParams({ kind = 'gear', combo = 0 } = {}) {
  const normalized = typeof kind === 'string' ? kind.toLowerCase() : 'gear';
  const comboSteps = clamp(Math.floor(Number(combo) || 0), 0, 4);
  const pitchMult = Math.pow(2, comboSteps / 12);

  if (normalized === 'battery' || normalized === 'cell') {
    return {
      kind: 'battery',
      reverb: true,
      latch: {
        kind: 'inductive',
        startFreq: 190,
        endFreq: 420,
        duration: 0.13,
        gain: 0.12,
        noiseFreq: 2400,
        noiseQ: 2.2,
        noiseDur: 0.032,
        noiseGain: 0.055,
      },
      tones: [
        { wave: 'triangle', freq: 523.25 * pitchMult, endFreq: 587.33 * pitchMult, delay: 0.01, duration: 0.13, gain: 0.11, pan: -0.14 },
        { wave: 'sine', freq: 783.99 * pitchMult, endFreq: null, delay: 0.065, duration: 0.16, gain: 0.115, pan: 0.14 },
        { wave: 'sine', freq: 1174.66 * pitchMult, endFreq: null, delay: 0.12, duration: 0.2, gain: 0.08, pan: 0 },
      ],
    };
  }

  if (normalized === 'keycard') {
    return {
      kind: 'keycard',
      reverb: true,
      latch: {
        kind: 'swipe',
        startFreq: 1850,
        endFreq: 2800,
        duration: 0.055,
        gain: 0.05,
        noiseFreq: 3400,
        noiseQ: 2.6,
        noiseDur: 0.045,
        noiseGain: 0.06,
      },
      tones: [
        { wave: 'sine', freq: 987.77 * pitchMult, endFreq: null, delay: 0.015, duration: 0.11, gain: 0.11, pan: -0.16 },
        { wave: 'triangle', freq: 1318.51 * pitchMult, endFreq: null, delay: 0.065, duration: 0.13, gain: 0.115, pan: 0.16 },
        { wave: 'sine', freq: 1975.53 * pitchMult, endFreq: null, delay: 0.115, duration: 0.22, gain: 0.075, pan: 0 },
      ],
    };
  }

  if (normalized === 'adrenaline') {
    return {
      kind: 'adrenaline',
      reverb: true,
      latch: {
        kind: 'hiss',
        startFreq: 320,
        endFreq: 960,
        duration: 0.15,
        gain: 0.09,
        noiseFreq: 2900,
        noiseQ: 1.5,
        noiseDur: 0.14,
        noiseGain: 0.1,
      },
      tones: [
        { wave: 'sawtooth', freq: 440 * pitchMult, endFreq: 880 * pitchMult, delay: 0.0, duration: 0.18, gain: 0.075, pan: -0.18, filterFreq: 1650 },
        { wave: 'triangle', freq: 659.25 * pitchMult, endFreq: 1318.51 * pitchMult, delay: 0.05, duration: 0.22, gain: 0.105, pan: 0.18 },
        { wave: 'sine', freq: 1760 * pitchMult, endFreq: null, delay: 0.12, duration: 0.22, gain: 0.065, pan: 0 },
      ],
    };
  }

  if (normalized === 'tutorial') {
    return {
      kind: 'tutorial',
      reverb: true,
      latch: {
        kind: 'click',
        startFreq: 380,
        endFreq: 520,
        duration: 0.06,
        gain: 0.05,
        noiseFreq: 2600,
        noiseQ: 2.0,
        noiseDur: 0.025,
        noiseGain: 0.035,
      },
      tones: [
        { wave: 'sine', freq: 587.33, endFreq: null, delay: 0, duration: 0.14, gain: 0.1, pan: -0.1 },
        { wave: 'triangle', freq: 880, endFreq: null, delay: 0.06, duration: 0.2, gain: 0.105, pan: 0.1 },
      ],
    };
  }

  // Default tactical gear / consumable / bolt pickup
  return {
    kind: 'gear',
    reverb: true,
    latch: {
      kind: 'click',
      startFreq: 260,
      endFreq: 170,
      duration: 0.05,
      gain: 0.075,
      noiseFreq: 2700,
      noiseQ: 2.1,
      noiseDur: 0.038,
      noiseGain: 0.068,
    },
    tones: [
      { wave: 'triangle', freq: 523.25 * pitchMult, endFreq: null, delay: 0.008, duration: 0.11, gain: 0.105, pan: -0.12 },
      { wave: 'triangle', freq: 659.25 * pitchMult, endFreq: null, delay: 0.052, duration: 0.14, gain: 0.105, pan: 0.12 },
      { wave: 'sine', freq: 987.77 * pitchMult, endFreq: null, delay: 0.098, duration: 0.19, gain: 0.095, pan: 0 },
    ],
  };
}
