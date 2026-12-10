import {
  createSoftClipCurve,
  getFootstepSynthParams,
  getMonsterStepSynthParams,
  getMonsterGrowlSynthParams,
  getItemPickupSynthParams,
} from './audioSynth.js';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxVol = 0.92;
    this.ambVol = 0.72;
    this.musicVol = 0.55;
    this.ambientRunning = false;
    this.ambientGain = null;
    this.ambientNodes = null;
    this.tensionGain = null;
    this.tensionOsc = null;
    this.tensionLfo = null;
    this.noiseBuffer = null;
    this.reverbInput = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.masterComp = null;
    this.creakTimer = 10;
    this.musicStep = 0;
    this.musicTimer = 0.25;
    this.studioBuffers = {};
    this.studioPromises = new Map();
    this.studioLoading = false;
    this.runAudioLoaded = false;
    this.lobbyMusicActive = false;
    this.musicLoops = null;
    this.voSource = null;
    this.footstepCounter = 0;
    this.monsterStepCounter = 0;
    this.distortionCurves = new Map();
    this.gestureUnlocked = false;
    this._pendingRunAudioPack = false;
    this.beamStaticGain = null;
    this.beamStaticFilter = null;
    this.beamStaticHumGain = null;
    this.beamStaticNodes = null;
    this.beamCrackleCooldown = 0;
    this.flashlightStaticLevel = 0;
    this.masterAnalyser = null;
    this.micStream = null;
    this.micSource = null;
    this.micAnalyser = null;
    this.micError = '';
    this.audioDiagnostics = {
      failed: [],
      loadedKeys: [],
    };
  }

  _hasUserActivation(fromGesture = false) {
    if (fromGesture || this.gestureUnlocked) return true;
    const ua = typeof navigator !== 'undefined' ? navigator.userActivation : null;
    if (ua && typeof ua.hasBeenActive === 'boolean') return ua.hasBeenActive;
    return false;
  }

  _onContextRunning() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.ambientRunning && !this.ambientNodes) {
      this.setAmbient(true);
    }
    if (this.lobbyMusicActive) {
      this.ensureMusicTrack('music_lobby');
    }
    if (this._pendingRunAudioPack) {
      this._pendingRunAudioPack = false;
      this.ensureRunAudioPack();
    }
    this._ensureStudioMusicLoops();
  }

  _getDistortionCurve(drive = 2.8) {
    const key = Math.round((Number(drive) || 2.8) * 10);
    if (!this.distortionCurves.has(key)) {
      this.distortionCurves.set(key, createSoftClipCurve(key / 10, 256));
    }
    return this.distortionCurves.get(key);
  }

  static STUDIO_FILES = {
    vo_deploy: './assets/audio/vo_deploy.ogg',
    vo_lift: './assets/audio/vo_lift.ogg',
    vo_shield: './assets/audio/vo_shield.ogg',
    vo_vault: './assets/audio/vo_vault.ogg',
    vo_boss: './assets/audio/vo_boss.ogg',
    vo_extract: './assets/audio/vo_extract.ogg',
    music_lobby: './assets/audio/music_lobby.ogg',
    music_stealth: './assets/audio/music_stealth.ogg',
    music_chase: './assets/audio/music_chase.ogg',
    sfx_jumpscare: './assets/audio/sfx_jumpscare.ogg',
    sfx_extract_fanfare: './assets/audio/sfx_extract_fanfare.ogg',
  };

  async ensureAudioBuffer(key) {
    if (!this.ctx) return null;
    if (this.studioBuffers[key]) return this.studioBuffers[key];
    if (this.studioPromises.has(key)) return this.studioPromises.get(key);
    const url = SoundEngine.STUDIO_FILES[key];
    if (!url) return null;

    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.audioDiagnostics.failed.push({ key, url, status: res.status });
          return null;
        }
        const arr = await res.arrayBuffer();
        const buf = await this.ctx.decodeAudioData(arr);
        this.studioBuffers[key] = buf;
        if (!this.audioDiagnostics.loadedKeys.includes(key)) {
          this.audioDiagnostics.loadedKeys.push(key);
        }
        if (key === 'music_lobby' || key === 'music_stealth' || key === 'music_chase') {
          this._attachMusicLoop(key);
        }
        return buf;
      } catch (err) {
        this.audioDiagnostics.failed.push({ key, url, reason: String(err?.message || 'decode_error') });
        return null;
      } finally {
        this.studioPromises.delete(key);
      }
    })();

    this.studioPromises.set(key, p);
    return p;
  }

  async ensureMusicTrack(key) {
    return this.ensureAudioBuffer(key);
  }

  async ensureRunAudioPack() {
    if (!this.ctx) {
      this._pendingRunAudioPack = true;
      return;
    }
    if (this.runAudioLoaded) return;
    this.runAudioLoaded = true;
    const runKeys = [
      'music_stealth',
      'music_chase',
      'sfx_jumpscare',
      'sfx_extract_fanfare',
      'vo_deploy',
      'vo_lift',
      'vo_shield',
      'vo_vault',
      'vo_boss',
      'vo_extract',
    ];
    await Promise.all(runKeys.map((k) => this.ensureAudioBuffer(k)));
  }

  async loadStudioPack() {
    if (!this.ctx || this.studioLoading) return;
    this.studioLoading = true;
    await Promise.all([
      this.ensureAudioBuffer('music_lobby'),
      this.ensureRunAudioPack(),
    ]);
  }

  _attachMusicLoop(key) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.musicBus) return;
    const buf = this.studioBuffers[key];
    if (!buf) return;
    if (!this.musicLoops) this.musicLoops = {};
    if (this.musicLoops[key]) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = key === 'music_lobby' && this.lobbyMusicActive && !this.muted ? 0.42 : 0;
    src.connect(g);
    g.connect(this.musicBus);
    src.start();
    this.musicLoops[key] = { src, gain: g };
  }

  _ensureStudioMusicLoops() {
    for (const key of ['music_lobby', 'music_stealth', 'music_chase']) {
      this._attachMusicLoop(key);
    }
  }

  playVoiceover(key) {
    if (!this._canPlay()) return;
    const buf = this.studioBuffers[key];
    if (!buf) {
      this.ensureAudioBuffer(key);
      this.playRadioChirp();
      return;
    }
    try {
      if (this.voSource) this.voSource.stop();
    } catch {
      // Ignore already stopped
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = 0.88;
    src.connect(g);
    g.connect(this.sfxBus);
    src.start();
    this.voSource = src;
  }

  setLobbyMusic(active) {
    this.lobbyMusicActive = Boolean(active);
    if (!this.ctx) return;
    if (active && !this.studioBuffers.music_lobby) {
      this.ensureMusicTrack('music_lobby');
    }
    if (!this.musicLoops) return;
    const now = this.ctx.currentTime;
    const lobby = this.musicLoops.music_lobby;
    if (lobby) {
      lobby.gain.gain.setTargetAtTime(active && !this.muted ? 0.42 : 0, now, 0.35);
    }
    if (active) {
      if (this.musicLoops.music_stealth) this.musicLoops.music_stealth.gain.gain.setTargetAtTime(0, now, 0.3);
      if (this.musicLoops.music_chase) this.musicLoops.music_chase.gain.gain.setTargetAtTime(0, now, 0.3);
    }
  }

  unlock(opts = {}) {
    const fromGesture = opts === true || Boolean(opts && opts.fromGesture);
    if (fromGesture) this.gestureUnlocked = true;
    if (!this._hasUserActivation(fromGesture)) return;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(2.0);

      // Master Dynamics Compressor + Limiter for punchy, zero-clipping mobile audio
      this.masterComp = this.ctx.createDynamicsCompressor();
      this.masterComp.threshold.value = -14;
      this.masterComp.knee.value = 18;
      this.masterComp.ratio.value = 5;
      this.masterComp.attack.value = 0.004;
      this.masterComp.release.value = 0.18;
      this.masterComp.connect(this.ctx.destination);

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 1024;
      this.masterAnalyser.minDecibels = -84;
      this.masterAnalyser.maxDecibels = -10;
      this.masterAnalyser.smoothingTimeConstant = 0.78;
      this.masterComp.connect(this.masterAnalyser);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.muted ? 0 : this.sfxVol;
      this.sfxBus.connect(this.masterComp);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.muted ? 0 : this.musicVol;
      this.musicBus.connect(this.masterComp);

      this._createReverbBus();
      this.ensureMusicTrack('music_lobby');
    }
    if (this.ctx.state === 'suspended') {
      this.ctx
        .resume()
        .then(() => this._onContextRunning())
        .catch(() => {});
    } else if (this.ctx.state === 'running') {
      this._onContextRunning();
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended' && this._hasUserActivation(false)) {
      this.ctx
        .resume()
        .then(() => this._onContextRunning())
        .catch(() => {});
    }
  }

  getOutputFrequencyData(target) {
    if (!this.masterAnalyser || !this.ctx || this.ctx.state !== 'running') return null;
    const len = this.masterAnalyser.frequencyBinCount;
    const buf = target && target.length === len ? target : new Uint8Array(len);
    this.masterAnalyser.getByteFrequencyData(buf);
    return buf;
  }

  getSampleRate() {
    return this.ctx && Number.isFinite(this.ctx.sampleRate) ? this.ctx.sampleRate : 44100;
  }

  isMicrophoneActive() {
    return Boolean(this.micStream && this.micAnalyser);
  }

  async startMicrophoneMonitor() {
    this.micError = '';
    if (this.micStream && this.micAnalyser) {
      return { ok: true };
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.micError = 'Microphone API unavailable in this browser.';
      return { ok: false, error: this.micError };
    }
    this.unlock({ fromGesture: true });
    if (!this.ctx) {
      this.micError = 'Audio engine unavailable.';
      return { ok: false, error: this.micError };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const source = this.ctx.createMediaStreamSource(stream);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -12;
      analyser.smoothingTimeConstant = 0.72;
      // Intentionally NOT connected to destination to prevent acoustic feedback
      source.connect(analyser);
      this.micStream = stream;
      this.micSource = source;
      this.micAnalyser = analyser;
      return { ok: true };
    } catch (err) {
      const name = err && err.name ? err.name : '';
      this.micError =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Mic permission denied — showing ambient mix.'
          : 'No microphone detected — showing ambient mix.';
      this.stopMicrophoneMonitor();
      return { ok: false, error: this.micError };
    }
  }

  stopMicrophoneMonitor() {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.micSource = null;
    }
    if (this.micStream) {
      try {
        for (const track of this.micStream.getTracks()) track.stop();
      } catch {
        // Ignore stop errors
      }
      this.micStream = null;
    }
    this.micAnalyser = null;
  }

  getMicFrequencyData(target) {
    if (!this.micAnalyser || !this.micStream) return null;
    const len = this.micAnalyser.frequencyBinCount;
    const buf = target && target.length === len ? target : new Uint8Array(len);
    this.micAnalyser.getByteFrequencyData(buf);
    return buf;
  }

  // Real stereo procedural Impulse Response Convolver Reverb (dark concrete bunker acoustics)
  _createReverbBus() {
    if (!this.ctx || this.reverbInput) return;
    const input = this.ctx.createGain();
    const sr = this.ctx.sampleRate;
    const dur = 1.45;
    const len = Math.floor(sr * dur);
    const ir = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.75);
        const early = i < sr * 0.045 && i % Math.floor(sr * 0.011 + ch * 47) < 8 ? 0.55 : 0;
        const raw = (Math.random() * 2 - 1) * env + early * env;
        lp = lp * 0.58 + raw * 0.42;
        data[i] = lp;
      }
    }
    const conv = this.ctx.createConvolver();
    conv.buffer = ir;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 130;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.38;

    input.connect(conv);
    conv.connect(hp);
    hp.connect(lp);
    lp.connect(wet);
    wet.connect(this.sfxBus);
    this.reverbInput = input;
  }

  setVolumes(sfxVol, ambVol, musicVol = this.musicVol) {
    this.sfxVol = Math.max(0, Math.min(1, Number(sfxVol)));
    this.ambVol = Math.max(0, Math.min(1, Number(ambVol)));
    this.musicVol = Math.max(0, Math.min(1, Number(musicVol)));
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.sfxVol, this.ctx.currentTime, 0.04);
    }
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.muted ? 0 : this.musicVol, this.ctx.currentTime, 0.06);
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(
        this.muted || !this.ambientRunning ? 0 : 0.075 * this.ambVol,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.sfxVol, this.ctx.currentTime, 0.04);
    }
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.muted ? 0 : this.musicVol, this.ctx.currentTime, 0.05);
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(
        this.muted || !this.ambientRunning ? 0 : 0.075 * this.ambVol,
        this.ctx.currentTime,
        0.08
      );
    }
    if (this.tensionGain && this.ctx && this.muted) {
      this.tensionGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
  }

  _createNoiseBuffer(seconds) {
    if (!this._noiseBufCache) this._noiseBufCache = new Map();
    const key = Math.round(Math.max(0.02, seconds) * 100);
    const cached = this._noiseBufCache.get(key);
    if (cached) return cached;
    const sr = this.ctx.sampleRate;
    const len = Math.max(64, Math.floor(sr * (key / 100)));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    if (this._noiseBufCache.size < 24) {
      this._noiseBufCache.set(key, buf);
    }
    return buf;
  }

  _createPanGain(pan = 0, distFactor = 1, sendReverb = false, occluded = false) {
    const dest = this.sfxBus || this.ctx.destination;
    const gain = this.ctx.createGain();
    const clampedDist = Math.max(0.05, Math.min(1, distFactor)) * (occluded ? 0.58 : 1);
    gain.gain.value = clampedDist;

    let head = gain;
    if (occluded) {
      const muffle = this.ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 380;
      head.connect(muffle);
      head = muffle;
    }

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.95, Math.min(0.95, pan));
      head.connect(panner);
      panner.connect(dest);
      if (sendReverb && this.reverbInput) panner.connect(this.reverbInput);
    } else {
      head.connect(dest);
      if (sendReverb && this.reverbInput) head.connect(this.reverbInput);
    }
    return gain;
  }

  updateTension(closeness = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.ambientRunning) return;
    if (!this.tensionOsc) {
      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.value = 46;
      sub.type = 'sine';
      sub.frequency.value = 34.5;
      lfo.type = 'sine';
      lfo.frequency.value = 2.4;
      lfoGain.gain.value = 0.032;

      lp.type = 'lowpass';
      lp.frequency.value = 185;
      gain.gain.value = 0;

      osc.connect(lp);
      sub.connect(lp);
      lp.connect(gain);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      gain.connect(this.masterComp || this.ctx.destination);

      osc.start();
      sub.start();
      lfo.start();
      this.tensionOsc = [osc, sub];
      this.tensionLfo = lfo;
      this.tensionGain = gain;
    }
    const c = Math.max(0, Math.min(1, closeness));
    if (this.tensionLfo) {
      this.tensionLfo.frequency.setTargetAtTime(1.6 + c * 3.8, this.ctx.currentTime, 0.2);
    }
    const target = this.muted ? 0 : c * 0.085 * this.ambVol;
    this.tensionGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.22);
  }

  setAmbient(active) {
    this.ambientRunning = active;
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (active && !this.ambientNodes) {
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const osc3 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      // Deep layered industrial dark-ambient drone (sub fifth + detuned low saw)
      osc1.type = 'sawtooth';
      osc1.frequency.value = 48;
      osc2.type = 'sine';
      osc2.frequency.value = 72;
      osc3.type = 'triangle';
      osc3.frequency.value = 96.4;

      filter.type = 'lowpass';
      filter.frequency.value = 155;
      filter.Q.value = 2.2;
      gain.gain.value = this.muted ? 0 : 0.075 * this.ambVol;

      osc1.connect(filter);
      osc2.connect(filter);
      osc3.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterComp || this.ctx.destination);

      osc1.start();
      osc2.start();
      osc3.start();

      // Atmospheric subterranean airflow hiss
      let airSrc = null;
      if (this.noiseBuffer) {
        airSrc = this.ctx.createBufferSource();
        airSrc.buffer = this.noiseBuffer;
        airSrc.loop = true;
        const airBp = this.ctx.createBiquadFilter();
        airBp.type = 'bandpass';
        airBp.frequency.value = 390;
        airBp.Q.value = 1.4;
        const airGain = this.ctx.createGain();
        airGain.gain.value = 0.14;
        airSrc.connect(airBp);
        airBp.connect(airGain);
        airGain.connect(gain);
        airSrc.start();
      }

      this.ambientNodes = [osc1, osc2, osc3, airSrc].filter(Boolean);
      this.ambientGain = gain;
    } else if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        active && !this.muted ? 0.075 * this.ambVol : 0,
        this.ctx.currentTime,
        0.12
      );
      if (!active && this.tensionGain) {
        this.tensionGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
      }
      if (!active) {
        this.flashlightStaticLevel = 0;
        if (this.beamStaticGain) {
          this.beamStaticGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
        }
        if (this.beamStaticHumGain) {
          this.beamStaticHumGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
        }
      }
    }
  }

  maybePlayAmbientCreak(dt) {
    if (!this._canPlay() || !this.ambientRunning) return;
    this.creakTimer -= dt;
    if (this.creakTimer > 0) return;
    this.creakTimer = 9 + Math.random() * 11;

    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.75;
    const out = this._createPanGain(pan, 0.42, true);
    const kind = Math.random();

    if (kind < 0.55) {
      // Distant echoing metal girder groan
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const base = 85 + Math.random() * 75;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.linearRampToValueAtTime(base * (0.68 + Math.random() * 0.45), t + 1.25);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 290;
      filt.Q.value = 6;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.32);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.35);
      osc.connect(filt);
      filt.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 1.4);
    } else {
      // Distant eerie water drip / pipe clank in reverb hall
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const f = 920 + Math.random() * 580;
      osc.frequency.setValueAtTime(f * 0.72, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.065);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }

  _canPlay() {
    return Boolean(this.ctx && !this.muted && this.ctx.state === 'running');
  }

  // === TACTILE UI & CONTROLLER FEEDBACK SFX ===
  playUiTap(accent = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 680 : 520, t);
    osc.frequency.exponentialRampToValueAtTime(accent ? 1040 : 340, t + 0.042);
    gain.gain.setValueAtTime(accent ? 0.12 : 0.085, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playToggle(on = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(on ? 440 : 620, t);
    osc.frequency.exponentialRampToValueAtTime(on ? 780 : 350, t + 0.06);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  playPurchase() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.048);
      gain.gain.setValueAtTime(0.12, t + i * 0.048);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.048 + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + i * 0.048);
      osc.stop(t + i * 0.048 + 0.24);
    });
  }

  playClick(on = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    // Mechanical tactile flashlight switch (click + tiny metallic housing thock)
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1480 : 880, t);
    osc.frequency.exponentialRampToValueAtTime(on ? 2200 : 460, t + 0.03);
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.04);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = on ? 3200 : 2100;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.08, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.sfxBus);
      src.start(t, Math.random() * 0.4, 0.03);
    }
  }

  playFootstep(intensity = 0.5, opts = {}) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const inferredStance =
      opts.stance || (intensity >= 0.72 ? 'sprint' : intensity <= 0.32 ? 'crouch' : 'walk');
    const p = getFootstepSynthParams({
      biomeId: opts.biomeId || 'bunker',
      intensity,
      stance: inferredStance,
      stepIndex: this.footstepCounter++,
      wet: Boolean(opts.wet),
    });
    const out = this._createPanGain(p.pan, 1, p.reverbSend);

    // 1. Heel impact sub-thud
    const thud = this.ctx.createOscillator();
    const thudG = this.ctx.createGain();
    thud.type = p.heel.wave;
    thud.frequency.setValueAtTime(p.heel.startFreq, t);
    thud.frequency.exponentialRampToValueAtTime(p.heel.endFreq, t + p.heel.duration);
    thudG.gain.setValueAtTime(0.001, t);
    thudG.gain.linearRampToValueAtTime(p.heel.gain, t + 0.006);
    thudG.gain.exponentialRampToValueAtTime(0.001, t + p.heel.duration + 0.014);
    thud.connect(thudG);
    thudG.connect(out);
    thud.start(t);
    thud.stop(t + p.heel.duration + 0.025);

    // 2. Surface grit / boot scuff noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(p.grit.freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, p.grit.freq * 0.62), t + p.grit.duration);
    filter.Q.value = p.grit.q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(p.grit.gain, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + p.grit.duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, Math.random() * 0.8, p.grit.duration + 0.02);

    // 3. Biome floor resonance (steel grating ping, clinical tile tap, bunker plate)
    if (p.ring.enabled) {
      const ring = this.ctx.createOscillator();
      const ringBp = this.ctx.createBiquadFilter();
      const ringG = this.ctx.createGain();
      ring.type = p.ring.wave;
      ring.frequency.setValueAtTime(p.ring.freq, t);
      ring.frequency.exponentialRampToValueAtTime(Math.max(80, p.ring.endFreq), t + p.ring.duration);
      ringBp.type = 'bandpass';
      ringBp.frequency.value = p.ring.freq * 1.15;
      ringBp.Q.value = 3.6;
      ringG.gain.setValueAtTime(0.001, t);
      ringG.gain.linearRampToValueAtTime(p.ring.gain, t + 0.005);
      ringG.gain.exponentialRampToValueAtTime(0.001, t + p.ring.duration);
      ring.connect(ringBp);
      ringBp.connect(ringG);
      ringG.connect(out);
      ring.start(t);
      ring.stop(t + p.ring.duration + 0.02);
    }

    // 4. Delayed toe-off scuff for natural stride articulation
    if (p.toe.enabled) {
      const toeT = t + p.toe.delay;
      const toeSrc = this.ctx.createBufferSource();
      toeSrc.buffer = this.noiseBuffer;
      const toeBp = this.ctx.createBiquadFilter();
      toeBp.type = 'bandpass';
      toeBp.frequency.value = p.toe.freq;
      toeBp.Q.value = p.toe.q;
      const toeG = this.ctx.createGain();
      toeG.gain.setValueAtTime(0.001, toeT);
      toeG.gain.linearRampToValueAtTime(p.toe.gain, toeT + 0.006);
      toeG.gain.exponentialRampToValueAtTime(0.001, toeT + p.toe.duration);
      toeSrc.connect(toeBp);
      toeBp.connect(toeG);
      toeG.connect(out);
      toeSrc.start(toeT, Math.random() * 0.8, p.toe.duration + 0.02);
    }
  }

  playMonsterStep(type = 'stalker', pan = 0, distFactor = 0.7, occluded = false, chasing = false) {
    if (!this._canPlay() || distFactor <= 0.05) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const p = getMonsterStepSynthParams(type, {
      stepIndex: this.monsterStepCounter++,
      chasing,
    });

    // 1. Primary monster footfall weight thud
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = p.thud.wave;
    osc.frequency.setValueAtTime(p.thud.startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(p.thud.endFreq, t + p.thud.duration);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(p.thud.filterFreq, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(85, p.thud.filterFreq * 0.45), t + p.thud.duration);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(p.thud.gain, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + p.thud.duration + 0.02);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + p.thud.duration + 0.03);

    // 2. Claw / stone / hydraulic drag noise
    if (this.noiseBuffer && p.scrape.gain > 0.01) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(p.scrape.freq, t);
      bp.Q.value = p.scrape.q;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(p.scrape.gain, t + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.001, t + p.scrape.duration);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      src.start(t, Math.random() * 0.7, p.scrape.duration + 0.02);
    }

    // 3. Warden hydraulic servo clank
    if (p.clank.enabled) {
      const clank = this.ctx.createOscillator();
      const clankBp = this.ctx.createBiquadFilter();
      const clankG = this.ctx.createGain();
      clank.type = 'square';
      clank.frequency.setValueAtTime(p.clank.freq, t + 0.012);
      clank.frequency.exponentialRampToValueAtTime(p.clank.endFreq, t + 0.012 + p.clank.duration);
      clankBp.type = 'bandpass';
      clankBp.frequency.value = p.clank.freq * 2.1;
      clankBp.Q.value = 3.2;
      clankG.gain.setValueAtTime(0.001, t + 0.012);
      clankG.gain.linearRampToValueAtTime(p.clank.gain, t + 0.018);
      clankG.gain.exponentialRampToValueAtTime(0.001, t + 0.012 + p.clank.duration);
      clank.connect(clankBp);
      clankBp.connect(clankG);
      clankG.connect(out);
      clank.start(t + 0.012);
      clank.stop(t + 0.03 + p.clank.duration);
    }

    // 4. Lurker multi-tap arachnid chitin clicks
    for (const tap of p.taps) {
      const tapT = t + tap.delay;
      const tapOsc = this.ctx.createOscillator();
      const tapG = this.ctx.createGain();
      tapOsc.type = 'triangle';
      tapOsc.frequency.setValueAtTime(tap.freq, tapT);
      tapOsc.frequency.exponentialRampToValueAtTime(tap.freq * 0.42, tapT + tap.duration);
      tapG.gain.setValueAtTime(0.001, tapT);
      tapG.gain.linearRampToValueAtTime(tap.gain, tapT + 0.003);
      tapG.gain.exponentialRampToValueAtTime(0.001, tapT + tap.duration);
      tapOsc.connect(tapG);
      tapG.connect(out);
      tapOsc.start(tapT);
      tapOsc.stop(tapT + tap.duration + 0.01);
    }
  }

  playGlassCrunch(pan = 0, distFactor = 1) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    [0, 0.032, 0.072].forEach((offset, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 2600 + i * 650;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(i === 0 ? 0.22 : 0.12, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(t + offset, Math.random() * 0.5, 0.14);
    });
  }

  playSplash(pan = 0, distFactor = 1) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + 0.26);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, Math.random() * 0.5, 0.3);
  }

  playDoor(open = true, slam = false, pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    // Heavy pneumatic bulkhead slide + latch clunk
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = slam ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(open ? 125 : 185, t);
    osc.frequency.exponentialRampToValueAtTime(slam ? 36 : open ? 240 : 76, t + (slam ? 0.22 : 0.16));
    gain.gain.setValueAtTime(slam ? 0.28 : 0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (slam ? 0.25 : 0.18));
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.26);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = slam ? 520 : 1100;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(slam ? 0.2 : 0.06, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      src.start(t, Math.random() * 0.4, 0.18);
    }
  }

  playDoorBang(pan = 0, distFactor = 1, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.26);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    gain.gain.setValueAtTime(0.32, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  playBreaker() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [180, 360, 540, 720].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t + idx * 0.065);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      gain.gain.setValueAtTime(0.13, t + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.065 + 0.22);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);
      osc.start(t + idx * 0.065);
      osc.stop(t + idx * 0.065 + 0.24);
    });
  }

  playEmp() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    // Deep sub-bass implosion + high-voltage discharge sweep
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(180, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.62);
    subG.gain.setValueAtTime(0.34, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    sub.connect(subG);
    subG.connect(out);
    sub.start(t);
    sub.stop(t + 0.68);

    const zap = this.ctx.createOscillator();
    const zapG = this.ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(2200, t);
    zap.frequency.exponentialRampToValueAtTime(95, t + 0.45);
    zapG.gain.setValueAtTime(0.15, t);
    zapG.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    zap.connect(zapG);
    zapG.connect(out);
    zap.start(t);
    zap.stop(t + 0.5);
  }

  playFlare() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2600, t);
    filter.frequency.exponentialRampToValueAtTime(1400, t + 0.45);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, 0, 0.5);
  }

  playWatcherStatic(intensity = 0.4) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    filter.Q.value = 2.5;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.065 * intensity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(t, Math.random() * 0.5, 0.17);
  }

  playHuskScrape(pan = 0, distFactor = 0.8) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.linearRampToValueAtTime(165, t + 0.22);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 4;
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  playLiftRumble(intensity = 0.5) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(44, t);
    osc.frequency.linearRampToValueAtTime(68 + intensity * 32, t + 0.28);
    gain.gain.setValueAtTime(0.11 + intensity * 0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.34);
  }

  playLockerBreath() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 360;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.058, t + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(t, 0, 0.5);
  }

  playHeartbeat(intensity = 0.5) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 68 : 54, t + offset);
      osc.frequency.exponentialRampToValueAtTime(26, t + offset + 0.13);
      const peak = (idx === 0 ? 0.22 : 0.14) * Math.max(0.28, intensity);
      gain.gain.setValueAtTime(0.001, t + offset);
      gain.gain.linearRampToValueAtTime(peak, t + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.15);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t + offset);
      osc.stop(t + offset + 0.16);
    });
  }

  playPickup(isBatteryOrKind = false, extra = {}) {
    if (!this._canPlay()) return;
    const kind =
      typeof isBatteryOrKind === 'string'
        ? isBatteryOrKind
        : isBatteryOrKind
          ? 'battery'
          : 'gear';
    const p = getItemPickupSynthParams({ kind, combo: extra.combo || 0 });
    const t = this.ctx.currentTime;
    const outC = this._createPanGain(0, 1, p.reverb);

    // 1. Tactile mechanical / inductive latch transient
    const latchOsc = this.ctx.createOscillator();
    const latchG = this.ctx.createGain();
    latchOsc.type = p.latch.kind === 'inductive' ? 'sine' : 'triangle';
    latchOsc.frequency.setValueAtTime(p.latch.startFreq, t);
    latchOsc.frequency.exponentialRampToValueAtTime(Math.max(40, p.latch.endFreq), t + p.latch.duration);
    latchG.gain.setValueAtTime(0.001, t);
    latchG.gain.linearRampToValueAtTime(p.latch.gain, t + 0.008);
    latchG.gain.exponentialRampToValueAtTime(0.001, t + p.latch.duration + 0.015);
    latchOsc.connect(latchG);
    latchG.connect(outC);
    latchOsc.start(t);
    latchOsc.stop(t + p.latch.duration + 0.025);

    if (this.noiseBuffer && p.latch.noiseGain > 0) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(p.latch.noiseFreq, t);
      bp.Q.value = p.latch.noiseQ;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(p.latch.noiseGain, t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.001, t + p.latch.noiseDur);
      nSrc.connect(bp);
      bp.connect(ng);
      ng.connect(outC);
      nSrc.start(t, Math.random() * 0.5, p.latch.noiseDur + 0.02);
    }

    // 2. Stereo micro-panned melodic synth confirmation tones
    for (const tone of p.tones) {
      const startT = t + tone.delay;
      const out = tone.pan ? this._createPanGain(tone.pan, 1, p.reverb) : outC;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = tone.wave;
      osc.frequency.setValueAtTime(tone.freq, startT);
      if (tone.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, tone.endFreq), startT + tone.duration);
      }
      gain.gain.setValueAtTime(0.001, startT);
      gain.gain.linearRampToValueAtTime(tone.gain, startT + Math.min(0.012, tone.duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.001, startT + tone.duration);
      if (tone.filterFreq) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(tone.filterFreq, startT);
        lp.frequency.exponentialRampToValueAtTime(Math.max(260, tone.filterFreq * 0.45), startT + tone.duration);
        osc.connect(lp);
        lp.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(out);
      osc.start(startT);
      osc.stop(startT + tone.duration + 0.025);
    }
  }

  // Dynamic Rarity-Based Loot Collection Audio Layer
  // Distinct acoustic signatures for common, uncommon, rare, epic, and legendary salvage,
  // with subtle combo pitch escalation and a harmonic confirmation tail when quota is met.
  playLootPickup({ rarity = 'common', combo = 0, quotaMet = false } = {}) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const tier =
      rarity === 'legendary' ||
      rarity === 'epic' ||
      rarity === 'rare' ||
      rarity === 'uncommon'
        ? rarity
        : 'common';
    // Subtle combo lift (+1 semitone per rapid pickup, capped at +4 semitones)
    const comboSteps = Math.max(0, Math.min(4, Math.floor(Number(combo) || 0)));
    const pitchMult = Math.pow(2, comboSteps / 12);

    const playTone = (out, type, freq, startOff, dur, peak, endFreq = null, filterFreq = null) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t + startOff);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + startOff + dur);
      }
      gain.gain.setValueAtTime(0.001, t + startOff);
      gain.gain.linearRampToValueAtTime(peak, t + startOff + Math.min(0.014, dur * 0.22));
      gain.gain.exponentialRampToValueAtTime(0.001, t + startOff + dur);
      if (filterFreq !== null) {
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(filterFreq, t + startOff);
        filt.frequency.exponentialRampToValueAtTime(Math.max(220, filterFreq * 0.45), t + startOff + dur);
        osc.connect(filt);
        filt.connect(gain);
      } else {
        osc.connect(gain);
      }
      gain.connect(out);
      osc.start(t + startOff);
      osc.stop(t + startOff + dur + 0.03);
    };

    const playNoiseBurst = (out, startOff, dur, bpFreq, qVal, peak) => {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(bpFreq, t + startOff);
      bp.Q.value = qVal;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(peak, t + startOff);
      ng.gain.exponentialRampToValueAtTime(0.001, t + startOff + dur);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      src.start(t + startOff, Math.random() * 0.5, dur + 0.02);
    };

    if (tier === 'common') {
      // Data Drive: crisp dry micro-latch click + brisk dual digital blip (C5 -> G5)
      const out = this._createPanGain(0, 0.88, false);
      playNoiseBurst(out, 0, 0.032, 2900, 2.0, 0.075);
      playTone(out, 'triangle', 523.25 * pitchMult, 0, 0.095, 0.11);
      playTone(out, 'sine', 783.99 * pitchMult, 0.045, 0.12, 0.095);
    } else if (tier === 'uncommon') {
      // Fusion Cell: warm inductive coil thump + clean 3-note rising triad (D5 -> F#5 -> A5)
      const out = this._createPanGain(0, 0.94, true);
      playTone(out, 'sine', 165, 0, 0.11, 0.11, 240);
      playNoiseBurst(out, 0, 0.04, 2200, 1.8, 0.065);
      [587.33, 739.99, 880].forEach((f, i) => {
        playTone(out, i === 2 ? 'sine' : 'triangle', f * pitchMult, i * 0.048, 0.19, 0.115);
      });
    } else if (tier === 'rare') {
      // Reactor Core: heavy magnetic unclamp sub-thump + pressurized hiss + 4-note stereo shimmer chord
      const outL = this._createPanGain(-0.28, 0.98, true);
      const outR = this._createPanGain(0.28, 0.98, true);
      const outC = this._createPanGain(0, 1, true);
      playTone(outC, 'sine', 112, 0, 0.2, 0.21, 46);
      playNoiseBurst(outC, 0, 0.09, 1750, 1.6, 0.095);
      const notes = [659.25, 830.61, 987.77, 1318.51]; // E5, G#5, B5, E6
      notes.forEach((f, i) => {
        const targetOut = i % 2 === 0 ? outL : outR;
        playTone(targetOut, 'triangle', f * pitchMult, 0.02 + i * 0.052, 0.29, 0.115);
        playTone(i % 2 === 0 ? outR : outL, 'sine', f * pitchMult * 1.004, 0.02 + i * 0.052, 0.31, 0.055);
      });
    } else if (tier === 'epic') {
      // Prototype Core: vault discharge bass drop + spark crackle + resonant synth fanfare
      const outC = this._createPanGain(0, 1, true);
      const outL = this._createPanGain(-0.38, 1, true);
      const outR = this._createPanGain(0.38, 1, true);
      playTone(outC, 'sine', 96, 0, 0.3, 0.25, 36);
      playNoiseBurst(outC, 0, 0.12, 3400, 2.4, 0.12);
      // Warm filtered saw pad bed
      playTone(outL, 'sawtooth', 369.99 * pitchMult, 0.02, 0.44, 0.065, null, 1350);
      playTone(outR, 'sawtooth', 554.37 * pitchMult, 0.02, 0.44, 0.055, null, 1550);
      // Ascending crystalline F# major arpeggio
      [739.99, 932.33, 1108.73, 1479.98].forEach((f, i) => {
        playTone(i % 2 === 0 ? outL : outR, 'triangle', f * pitchMult, 0.025 + i * 0.058, 0.36, 0.12);
        playTone(outC, 'sine', f * 2 * pitchMult, 0.04 + i * 0.058, 0.24, 0.042);
      });
    } else {
      // Legendary (Relic Core): deep sub-harmonic resonance + sweeping shimmer + 5-note golden relic cascade
      const outC = this._createPanGain(0, 1, true);
      const outL = this._createPanGain(-0.48, 1, true);
      const outR = this._createPanGain(0.48, 1, true);
      playTone(outC, 'sine', 84, 0, 0.48, 0.28, 32);
      playTone(outC, 'triangle', 168, 0.01, 0.42, 0.12, 64);
      playNoiseBurst(outC, 0, 0.18, 2800, 3.0, 0.11);
      // Shimmering stereo fifth bed (A4 + E5)
      playTone(outL, 'sawtooth', 440 * pitchMult, 0.03, 0.62, 0.065, null, 1650);
      playTone(outR, 'sawtooth', 659.25 * pitchMult, 0.03, 0.62, 0.06, null, 1950);
      // Luminous 5-note A-major-9 relic bell cascade
      [880, 1108.73, 1318.51, 1661.22, 1760].forEach((f, i) => {
        const panOut = i % 2 === 0 ? outL : outR;
        const startOff = 0.03 + i * 0.062;
        playTone(panOut, 'triangle', f * pitchMult, startOff, 0.48, 0.125);
        playTone(i % 2 === 0 ? outR : outL, 'sine', f * pitchMult * 1.005, startOff + 0.012, 0.52, 0.068);
        playTone(outC, 'sine', f * 2 * pitchMult, startOff + 0.02, 0.3, 0.038);
      });
    }

    // Dynamic Quota-Met Confirmation Layer
    if (quotaMet) {
      const qOut = this._createPanGain(0, 0.95, true);
      const qOffset = tier === 'legendary' ? 0.34 : tier === 'epic' ? 0.26 : 0.18;
      playTone(qOut, 'sine', 1046.5, qOffset, 0.22, 0.1);
      playTone(qOut, 'triangle', 1567.98, qOffset + 0.07, 0.34, 0.115);
    }
  }

  // Tactile servo/containment hum when starting to detach heavy rare/epic/legendary loot
  playLootChannelStart(rarity = 'rare') {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.9, true);
    const isLeg = rarity === 'legendary';
    const isEpic = rarity === 'epic';
    const baseFreq = isLeg ? 210 : isEpic ? 260 : 320;
    const endFreq = isLeg ? 460 : isEpic ? 520 : 580;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isLeg ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.26);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isLeg ? 1200 : 1500, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(isLeg ? 0.11 : 0.085, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.3);

    if (isLeg || isEpic) {
      const harm = this.ctx.createOscillator();
      const hg = this.ctx.createGain();
      harm.type = 'sine';
      harm.frequency.setValueAtTime(baseFreq * 1.5, t);
      harm.frequency.exponentialRampToValueAtTime(endFreq * 1.5, t + 0.26);
      hg.gain.setValueAtTime(0.001, t);
      hg.gain.linearRampToValueAtTime(0.06, t + 0.05);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      harm.connect(hg);
      hg.connect(out);
      harm.start(t);
      harm.stop(t + 0.3);
    }
  }

  // Weight- and rarity-scaled floor impact when dropping salvage
  playLootDrop(rarity = 'common') {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const heavy = rarity === 'rare' || rarity === 'epic' || rarity === 'legendary';
    const out = this._createPanGain(0, heavy ? 0.95 : 0.8, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(heavy ? 145 : 260, t);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 42 : 95, t + (heavy ? 0.18 : 0.1));
    gain.gain.setValueAtTime(heavy ? 0.2 : 0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.2 : 0.12));
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + (heavy ? 0.22 : 0.14));
  }

  playLocker(enter = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.9, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(enter ? 185 : 130, t);
    osc.frequency.linearRampToValueAtTime(enter ? 82 : 230, t + 0.15);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 640;
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  playDecoyImpact(pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    [
      { off: 0, f: 1620, v: 0.16 },
      { off: 0.048, f: 2340, v: 0.13 },
      { off: 0.11, f: 1780, v: 0.09 },
      { off: 0.18, f: 2120, v: 0.05 },
    ].forEach((b) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.f, t + b.off);
      osc.frequency.exponentialRampToValueAtTime(b.f * 0.78, t + b.off + 0.16);
      gain.gain.setValueAtTime(b.v, t + b.off);
      gain.gain.exponentialRampToValueAtTime(0.001, t + b.off + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + b.off);
      osc.stop(t + b.off + 0.2);
    });
  }

  playSonar() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    // Dual-harmonic sci-fi submarine sonar ping echoing in the bunker
    [1180, 1770].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.62);
      gain.gain.setValueAtTime(i === 0 ? 0.17 : 0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.75);
    });
  }

  playAlarm() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [680, 510].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.66, t + 0.3);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 780;
      filter.Q.value = 2.2;
      gain.gain.setValueAtTime(i === 0 ? 0.14 : 0.085, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  // Formant-filtered + FM/AM-modulated + waveshaper-saturated monster vocal growl synth
  playMonsterGrowl(monsterType = 'stalker', pan = 0, distFactor = 0.85, occluded = false, mood = 'ambient') {
    if (!this._canPlay() || distFactor <= 0.05) return;
    const t = this.ctx.currentTime;
    const p = getMonsterGrowlSynthParams({ monsterType, mood });
    const out = this._createPanGain(pan, distFactor, true, occluded);

    // Master envelope with AM vocal-cord flutter
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.001, t);
    env.gain.linearRampToValueAtTime(p.gain, t + p.attack);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, p.gain * 0.72), t + p.peakTime);
    env.gain.exponentialRampToValueAtTime(0.001, t + p.duration);

    const amGain = this.ctx.createGain();
    amGain.gain.setValueAtTime(1 - p.am.depth * 0.5, t);
    const amLfo = this.ctx.createOscillator();
    const amDepthG = this.ctx.createGain();
    amLfo.type = 'sine';
    amLfo.frequency.setValueAtTime(p.am.rate, t);
    amLfo.frequency.exponentialRampToValueAtTime(Math.max(4, p.am.rate * 0.7), t + p.duration);
    amDepthG.gain.value = p.am.depth * 0.5;
    amLfo.connect(amDepthG);
    amDepthG.connect(amGain.gain);
    amLfo.start(t);
    amLfo.stop(t + p.duration + 0.04);

    // Waveshaper for warm guttural vocal distortion
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this._getDistortionCurve(p.drive);
    shaper.oversample = '2x';

    // Dual parallel throat formant filters (F1 / F2)
    const formantSum = this.ctx.createGain();
    formantSum.gain.value = 0.85;
    for (const fm of p.formants) {
      const bp = this.ctx.createBiquadFilter();
      const fg = this.ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(fm.freq, t);
      bp.frequency.exponentialRampToValueAtTime(Math.max(90, fm.endFreq), t + p.duration);
      bp.Q.value = fm.q;
      fg.gain.value = fm.gain;
      shaper.connect(bp);
      bp.connect(fg);
      fg.connect(formantSum);
    }

    formantSum.connect(amGain);
    amGain.connect(env);
    env.connect(out);

    // FM throat modulator
    const fmOsc = this.ctx.createOscillator();
    const fmGain = this.ctx.createGain();
    fmOsc.type = 'sine';
    fmOsc.frequency.setValueAtTime(p.fm.freq, t);
    fmOsc.frequency.exponentialRampToValueAtTime(Math.max(25, p.fm.freq * 0.65), t + p.duration);
    fmGain.gain.setValueAtTime(p.fm.depth, t);
    fmGain.gain.exponentialRampToValueAtTime(Math.max(4, p.fm.depth * 0.35), t + p.duration);
    fmOsc.connect(fmGain);
    fmOsc.start(t);
    fmOsc.stop(t + p.duration + 0.04);

    // Dual detuned vocal-cord carriers
    [-p.carrier.detuneCents, p.carrier.detuneCents].forEach((detune, idx) => {
      const osc = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      osc.type = p.carrier.wave;
      osc.detune.value = detune;
      osc.frequency.setValueAtTime(p.carrier.startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(p.carrier.peakFreq, t + p.peakTime);
      osc.frequency.exponentialRampToValueAtTime(p.carrier.endFreq, t + p.duration);
      fmGain.connect(osc.frequency);
      cg.gain.value = idx === 0 ? 0.56 : 0.42;
      osc.connect(cg);
      cg.connect(shaper);
      osc.start(t);
      osc.stop(t + p.duration + 0.04);
    });

    // Sub-harmonic chest rumble
    const subOsc = this.ctx.createOscillator();
    const subLp = this.ctx.createBiquadFilter();
    const subG = this.ctx.createGain();
    subOsc.type = p.sub.wave;
    subOsc.frequency.setValueAtTime(p.sub.startFreq, t);
    subOsc.frequency.exponentialRampToValueAtTime(p.sub.endFreq, t + p.duration);
    subLp.type = 'lowpass';
    subLp.frequency.value = 180;
    subG.gain.value = p.sub.gain;
    subOsc.connect(subLp);
    subLp.connect(subG);
    subG.connect(env);
    subOsc.start(t);
    subOsc.stop(t + p.duration + 0.04);

    // Raspy breath / snarl air noise layer
    if (this.noiseBuffer) {
      const bSrc = this.ctx.createBufferSource();
      bSrc.buffer = this.noiseBuffer;
      const bBp = this.ctx.createBiquadFilter();
      bBp.type = 'bandpass';
      bBp.frequency.setValueAtTime(p.breath.freq, t);
      bBp.frequency.exponentialRampToValueAtTime(Math.max(240, p.breath.freq * 0.58), t + p.duration);
      bBp.Q.value = p.breath.q;
      const bG = this.ctx.createGain();
      bG.gain.setValueAtTime(0.001, t);
      bG.gain.linearRampToValueAtTime(p.breath.gain, t + p.attack);
      bG.gain.exponentialRampToValueAtTime(0.001, t + p.duration);
      bSrc.connect(bBp);
      bBp.connect(bG);
      bG.connect(out);
      bSrc.start(t, Math.random() * 0.6, p.duration + 0.04);
    }

    // Lurker predatory mandible chitter clicks
    if (p.chitterCount > 0) {
      for (let i = 0; i < p.chitterCount; i++) {
        const cT = t + 0.02 + i * 0.046;
        const cOsc = this.ctx.createOscillator();
        const cG = this.ctx.createGain();
        cOsc.type = 'square';
        cOsc.frequency.setValueAtTime(1950 + (i % 2) * 520, cT);
        cOsc.frequency.exponentialRampToValueAtTime(640, cT + 0.024);
        cG.gain.setValueAtTime(0.001, cT);
        cG.gain.linearRampToValueAtTime(0.075, cT + 0.003);
        cG.gain.exponentialRampToValueAtTime(0.001, cT + 0.028);
        cOsc.connect(cG);
        cG.connect(out);
        cOsc.start(cT);
        cOsc.stop(cT + 0.032);
      }
    }
  }

  playMonsterAlert(pan = 0, distFactor = 1, occluded = false, monsterType = 'stalker') {
    if (!this._canPlay()) return;
    // Monster-specific formant alert growl layered with sharp dissonant horror stinger
    this.playMonsterGrowl(monsterType || 'stalker', pan, distFactor, occluded, 'alert');
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    [210, 315, 495].forEach((base, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 2.15, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(base * 0.58, t + 0.36);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 720 + i * 340;
      bp.Q.value = 2.6;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.13 : 0.065, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  playDeath() {
    if (!this._canPlay()) return;
    if (this.studioBuffers.sfx_jumpscare) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.studioBuffers.sfx_jumpscare;
      const g = this.ctx.createGain();
      g.gain.value = 0.92;
      src.connect(g);
      g.connect(this.sfxBus || this.ctx.destination);
      src.start();
      return;
    }
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [135, 205, 88].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(24, t + 0.72);
      gain.gain.setValueAtTime(i === 0 ? 0.26 : 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.8);
    });

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, t);
      lp.frequency.exponentialRampToValueAtTime(220, t + 0.55);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(out);
      src.start(t, 0, 0.6);
    }
  }

  playExtractSuccess() {
    if (!this._canPlay()) return;
    if (this.studioBuffers.sfx_extract_fanfare) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.studioBuffers.sfx_extract_fanfare;
      const g = this.ctx.createGain();
      g.gain.value = 0.85;
      src.connect(g);
      g.connect(this.sfxBus || this.ctx.destination);
      src.start();
      return;
    }
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [329.63, 440, 554.37, 659.25, 880].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.075);
      gain.gain.setValueAtTime(0.13, t + i * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.52);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + i * 0.075);
      osc.stop(t + i * 0.075 + 0.55);
    });
  }

  playCctvHack() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.95, true);
    [660, 880, 1180, 1560].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.055);
      g.gain.setValueAtTime(0.11, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.16);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.055);
      o.stop(t + i * 0.055 + 0.18);
    });
  }

  playTrapSnap(pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(1040, t);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.24);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.28);
  }

  playTrapDisarm() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.85, true);
    [540, 780, 1080].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + i * 0.045);
      g.gain.setValueAtTime(0.11, t + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.14);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.045);
      o.stop(t + i * 0.045 + 0.16);
    });
  }

  playSmokeHiss() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850, t);
    bp.frequency.exponentialRampToValueAtTime(780, t + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(t, 0, 0.78);
  }

  playSensorPing(pan = 0, distFactor = 0.8) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1520, t);
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.22);
  }

  playLurkerGrowl(pan = 0, distFactor = 0.8, occluded = false, mood = 'ambush') {
    this.playMonsterGrowl('lurker', pan, distFactor, occluded, mood);
  }

  playKeycardBeep() {
    this.playPickup('keycard');
  }

  playBeamMode(mode) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(mode === 'high' ? 1220 : mode === 'stealth' ? 460 : 800, t);
    g.gain.setValueAtTime(0.095, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.095);
  }

  // Adaptive Stealth-to-Chase Horror Synth & Studio Stereo Stem Engine
  updateMusic(dt, intensity = 0) {
    if (!this._canPlay() || !this.ambientRunning || !this.musicBus || this.musicVol <= 0.02) return;
    const clamped = Math.max(0, Math.min(1, intensity));
    if (this.musicLoops && (this.musicLoops.music_stealth || this.musicLoops.music_chase)) {
      const now = this.ctx.currentTime;
      const chaseMix = Math.max(0, Math.min(1, (clamped - 0.35) / 0.55));
      if (this.musicLoops.music_lobby) this.musicLoops.music_lobby.gain.gain.setTargetAtTime(0, now, 0.25);
      if (this.musicLoops.music_stealth) {
        this.musicLoops.music_stealth.gain.gain.setTargetAtTime((1 - chaseMix * 0.72) * 0.48, now, 0.25);
      }
      if (this.musicLoops.music_chase) {
        this.musicLoops.music_chase.gain.gain.setTargetAtTime(chaseMix * 0.58, now, 0.18);
      }
      return;
    }
    const stepDur = clamped >= 0.45 ? 0.22 - (clamped - 0.45) * 0.09 : 0.56 - clamped * 0.22;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = Math.max(0.14, stepDur);

    const t = this.ctx.currentTime;
    const step = this.musicStep++ % 8;

    // 1. Sub-bass dark ostinato pulse (always tense, drives harder during chase/extraction)
    const bassSeq = [55, 55, 58.27, 55, 49, 55, 61.74, 51.91]; // A1, Bb1, G1, B1 Phrygian horror
    const shouldBass = clamped >= 0.45 || step % 2 === 0;
    if (shouldBass) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = clamped >= 0.5 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(bassSeq[step], t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(140 + clamped * 380, t);
      lp.frequency.exponentialRampToValueAtTime(90, t + stepDur * 0.9);
      const peak = 0.045 + clamped * 0.095;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 0.95);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.musicBus);
      osc.start(t);
      osc.stop(t + stepDur + 0.03);
    }

    // 2. Eerie haunting minor-second glass ping during stealth OR sharp chase synth stab
    if (step === 0 || step === 3 || (clamped >= 0.6 && step === 6)) {
      const highNotes = clamped >= 0.55 ? [440, 466.16, 329.63, 349.23] : [440, 466.16, 392, 415.3];
      const freq = highNotes[step % highNotes.length];
      const o2 = this.ctx.createOscillator();
      const g2 = this.ctx.createGain();
      o2.type = clamped >= 0.55 ? 'sawtooth' : 'sine';
      o2.frequency.setValueAtTime(freq, t);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq * 1.4;
      bp.Q.value = 3.5;
      const vol = clamped >= 0.55 ? 0.042 : 0.022;
      g2.gain.setValueAtTime(0.001, t);
      g2.gain.linearRampToValueAtTime(vol, t + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o2.connect(bp);
      bp.connect(g2);
      g2.connect(this.musicBus);
      if (this.reverbInput) g2.connect(this.reverbInput);
      o2.start(t);
      o2.stop(t + 0.45);
    }

    // 3. Industrial metallic percussion tick on chase/extraction intensity
    if (clamped >= 0.5 && this.noiseBuffer && step % 2 === 1) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.038 * clamped, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(this.musicBus);
      src.start(t, Math.random() * 0.4, 0.05);
    }
  }

  // Tactical Walkie-Talkie Radio Squelch Chirp
  playRadioChirp() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.9, false);
    [1380, 1860].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.045);
      g.gain.setValueAtTime(0.09, t + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.042);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.045);
      o.stop(t + i * 0.045 + 0.05);
    });
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100;
      bp.Q.value = 2.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.06, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      src.start(t, Math.random() * 0.5, 0.15);
    }
  }

  // Massive Boss Juggernaut Horn / Roar
  playWardenRoar(pan = 0, distFactor = 1, occluded = false) {
    if (!this._canPlay()) return;
    this.playMonsterGrowl('warden', pan, distFactor, occluded, 'roar');
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    [62, 93, 124].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.15, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.56, t + 0.9);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(140, t + 0.9);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.22 : 0.11, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.94);
      o.connect(lp);
      lp.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.98);
    });
  }

  playElevatorDescent() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(72, t);
    o.frequency.linearRampToValueAtTime(38, t + 0.9);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.19, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.94);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.96);
  }

  updateFlashlightStatic(glitchState, dt = 0.016) {
    const active = Boolean(glitchState && glitchState.active && (glitchState.staticGain || 0) > 0.01);
    const level = active ? Math.max(0, Math.min(1, glitchState.staticGain)) : 0;
    this.flashlightStaticLevel = level;
    if (this.beamCrackleCooldown > 0) {
      this.beamCrackleCooldown = Math.max(0, this.beamCrackleCooldown - dt);
    }

    if (!this.ctx || this.ctx.state !== 'running' || !this.sfxBus) return;

    const shouldAudible = active && !this.muted && this.ambientRunning && this.sfxVol > 0.01;
    const now = this.ctx.currentTime;

    if (shouldAudible && !this.beamStaticNodes && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2500;
      bp.Q.value = 2.1;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 620;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      src.connect(bp);
      bp.connect(hp);
      hp.connect(gain);
      gain.connect(this.sfxBus);
      src.start();

      // Subtle 112Hz electromagnetic coil buzz for EM anomalies
      const humOsc = this.ctx.createOscillator();
      humOsc.type = 'sawtooth';
      humOsc.frequency.value = 112;
      const humLp = this.ctx.createBiquadFilter();
      humLp.type = 'lowpass';
      humLp.frequency.value = 260;
      const humGain = this.ctx.createGain();
      humGain.gain.value = 0;

      humOsc.connect(humLp);
      humLp.connect(humGain);
      humGain.connect(this.sfxBus);
      humOsc.start();

      this.beamStaticNodes = [src, humOsc];
      this.beamStaticFilter = bp;
      this.beamStaticGain = gain;
      this.beamStaticHumGain = humGain;
    }

    if (this.beamStaticGain) {
      const targetStatic = shouldAudible ? (0.018 + level * 0.072) : 0;
      this.beamStaticGain.gain.setTargetAtTime(targetStatic, now, shouldAudible ? 0.045 : 0.07);
    }
    if (this.beamStaticFilter && shouldAudible) {
      const isEm = glitchState.cause === 'em_anomaly' || glitchState.cause === 'both';
      const baseFreq = isEm ? 2900 : 1950;
      const sweep = (glitchState.burstStrength || 0) * (isEm ? 1450 : 750);
      this.beamStaticFilter.frequency.setTargetAtTime(baseFreq + sweep, now, 0.04);
    }
    if (this.beamStaticHumGain) {
      const emLevel = shouldAudible ? Math.max(glitchState.emIntensity || 0, glitchState.cause === 'both' ? 0.5 : 0) : 0;
      this.beamStaticHumGain.gain.setTargetAtTime(emLevel * 0.028, now, 0.06);
    }

    if (shouldAudible && glitchState.crackleTrigger && this.beamCrackleCooldown <= 0) {
      this.playFlashlightCrackle(glitchState.intensity || level, glitchState.cause);
      const rate = 1 - Math.min(0.75, (glitchState.intensity || 0) * 0.65);
      this.beamCrackleCooldown = 0.08 + rate * 0.16 + Math.random() * 0.07;
    }
  }

  playFlashlightCrackle(intensity = 0.5, cause = 'low_battery') {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const lvl = Math.max(0.15, Math.min(1, intensity));
    const isEm = cause === 'em_anomaly' || cause === 'both';

    // Crisp filtered static pop burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isEm ? 3400 + Math.random() * 1400 : 2100 + Math.random() * 900, t);
    bp.Q.value = isEm ? 3.2 : 2.0;

    const g = this.ctx.createGain();
    const dur = 0.024 + lvl * 0.036;
    const peak = (0.045 + lvl * 0.095) * (isEm ? 1.1 : 0.95);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random() * 1.4, dur + 0.01);

    // Subtle electrical filament snap / EM chirp
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = isEm ? 'sawtooth' : 'square';
    const startF = isEm ? 1480 + Math.random() * 680 : 540 + Math.random() * 240;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.42, t + dur * 0.85);
    og.gain.setValueAtTime(0.001, t);
    og.gain.linearRampToValueAtTime(peak * 0.28, t + 0.003);
    og.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.9);
    osc.connect(og);
    og.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }
}

export const audio = new SoundEngine();
