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
    this.studioLoading = false;
    this.musicLoops = null;
    this.voSource = null;
  }

  async loadStudioPack() {
    if (!this.ctx || this.studioLoading) return;
    this.studioLoading = true;
    const files = {
      vo_deploy: './assets/audio/vo_deploy.wav',
      vo_lift: './assets/audio/vo_lift.wav',
      vo_shield: './assets/audio/vo_shield.wav',
      vo_vault: './assets/audio/vo_vault.wav',
      vo_boss: './assets/audio/vo_boss.wav',
      vo_extract: './assets/audio/vo_extract.wav',
      music_lobby: './assets/audio/music_lobby.wav',
      music_stealth: './assets/audio/music_stealth.wav',
      music_chase: './assets/audio/music_chase.wav',
      sfx_jumpscare: './assets/audio/sfx_jumpscare.wav',
      sfx_extract_fanfare: './assets/audio/sfx_extract_fanfare.wav',
    };
    await Promise.all(
      Object.entries(files).map(async ([k, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          this.studioBuffers[k] = await this.ctx.decodeAudioData(arr);
        } catch {
          // Graceful procedural fallback if offline/blocked
        }
      })
    );
    this._ensureStudioMusicLoops();
  }

  _ensureStudioMusicLoops() {
    if (!this.ctx || !this.musicBus || this.musicLoops) return;
    if (!this.studioBuffers.music_stealth && !this.studioBuffers.music_lobby) return;
    this.musicLoops = {};
    for (const key of ['music_lobby', 'music_stealth', 'music_chase']) {
      const buf = this.studioBuffers[key];
      if (!buf) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(this.musicBus);
      src.start();
      this.musicLoops[key] = { src, gain: g };
    }
  }

  playVoiceover(key) {
    if (!this._canPlay()) return;
    const buf = this.studioBuffers[key];
    if (!buf) {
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
    if (!this.ctx || !this.musicLoops) return;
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

  unlock() {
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

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.muted ? 0 : this.sfxVol;
      this.sfxBus.connect(this.masterComp);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.muted ? 0 : this.musicVol;
      this.musicBus.connect(this.masterComp);

      this._createReverbBus();
      this.loadStudioPack();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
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
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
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
    if (!this.ctx || !this.ambientRunning) return;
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
    if (!this.ctx) return;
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

  playFootstep(intensity = 0.5) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Layered boot heel thud + floor grit scuff in bunker reverb
    const thud = this.ctx.createOscillator();
    const thudG = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(115 + intensity * 35, t);
    thud.frequency.exponentialRampToValueAtTime(42, t + 0.065);
    thudG.gain.setValueAtTime(0.045 + intensity * 0.085, t);
    thudG.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    thud.connect(thudG);
    thudG.connect(this.sfxBus);
    if (intensity > 0.55 && this.reverbInput) thudG.connect(this.reverbInput);
    thud.start(t);
    thud.stop(t + 0.08);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 320 + intensity * 520 + Math.random() * 140;
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.16, 0.035 + intensity * 0.095), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    src.start(t, Math.random() * 0.8, 0.085);
  }

  playMonsterStep(type = 'stalker', pan = 0, distFactor = 0.7, occluded = false) {
    if (!this._canPlay() || distFactor <= 0.05) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type === 'husk' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(type === 'husk' ? 210 : 94, t);
    osc.frequency.exponentialRampToValueAtTime(type === 'husk' ? 68 : 28, t + 0.14);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = type === 'husk' ? 480 : 220;
    gain.gain.setValueAtTime(type === 'husk' ? 0.14 : 0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.17);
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

  playPickup(isBattery = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const notes = isBattery ? [587.33, 880] : [523.25, 659.25, 987.77];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.05);
      gain.gain.setValueAtTime(0.12, t + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + i * 0.05);
      osc.stop(t + i * 0.05 + 0.2);
    });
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

  playMonsterAlert(pan = 0, distFactor = 1, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    // Terrifying layered dissonant horror shriek + guttural sub-snarl
    [168, 252, 415].forEach((base, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 2.55, t + 0.13);
      osc.frequency.exponentialRampToValueAtTime(base * 0.52, t + 0.42);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 620 + i * 320;
      bp.Q.value = 2.2;
      gain.gain.setValueAtTime(i === 0 ? 0.18 : 0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      osc.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.46);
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

  playLurkerGrowl(pan = 0, distFactor = 0.8, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    [92, 138].forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * 0.56, t + 0.36);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      g.gain.setValueAtTime(idx === 0 ? 0.18 : 0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      o.connect(lp);
      lp.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.4);
    });
  }

  playKeycardBeep() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.95, true);
    [940, 1420].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.055);
      g.gain.setValueAtTime(0.12, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.14);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.055);
      o.stop(t + i * 0.055 + 0.16);
    });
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
  playWardenRoar(pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    [62, 93, 124].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 1.15, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.58, t + 0.85);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, t);
      lp.frequency.exponentialRampToValueAtTime(160, t + 0.85);
      g.gain.setValueAtTime(i === 0 ? 0.28 : 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      o.connect(lp);
      lp.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 0.94);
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
}

export const audio = new SoundEngine();
