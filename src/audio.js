class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxVol = 0.9;
    this.ambVol = 0.7;
    this.ambientRunning = false;
    this.ambientGain = null;
    this.ambientOsc = null;
    this.tensionGain = null;
    this.tensionOsc = null;
    this.noiseBuffer = null;
    this.echoInput = null;
    this.sfxBus = null;
    this.creakTimer = 11;
  }

  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(1.5);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.muted ? 0 : this.sfxVol;
      this.sfxBus.connect(this.ctx.destination);
      this._createEchoBus();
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

  _createEchoBus() {
    if (!this.ctx || this.echoInput) return;
    const input = this.ctx.createGain();
    const delay = this.ctx.createDelay(0.5);
    delay.delayTime.value = 0.14;
    const feedback = this.ctx.createGain();
    feedback.gain.value = 0.28;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 850;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.34;

    input.connect(delay);
    delay.connect(lp);
    lp.connect(feedback);
    feedback.connect(delay);
    lp.connect(wet);
    wet.connect(this.sfxBus || this.ctx.destination);
    this.echoInput = input;
  }

  setVolumes(sfxVol, ambVol) {
    this.sfxVol = Math.max(0, Math.min(1, Number(sfxVol)));
    this.ambVol = Math.max(0, Math.min(1, Number(ambVol)));
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.sfxVol, this.ctx.currentTime, 0.05);
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(
        this.muted || !this.ambientRunning ? 0 : 0.045 * this.ambVol,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.sfxVol, this.ctx.currentTime, 0.05);
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(
        this.muted || !this.ambientRunning ? 0 : 0.045 * this.ambVol,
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

  _createPanGain(pan = 0, distFactor = 1, sendEcho = false, occluded = false) {
    const dest = this.sfxBus || this.ctx.destination;
    const gain = this.ctx.createGain();
    const clampedDist = Math.max(0.05, Math.min(1, distFactor)) * (occluded ? 0.62 : 1);
    gain.gain.value = clampedDist;

    let head = gain;
    if (occluded) {
      const muffle = this.ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 420;
      head.connect(muffle);
      head = muffle;
    }

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.95, Math.min(0.95, pan));
      head.connect(panner);
      panner.connect(dest);
      if (sendEcho && this.echoInput) panner.connect(this.echoInput);
    } else {
      head.connect(dest);
      if (sendEcho && this.echoInput) head.connect(this.echoInput);
    }
    return gain;
  }

  updateTension(closeness = 0) {
    if (!this.ctx || !this.ambientRunning) return;
    if (!this.tensionOsc) {
      const osc = this.ctx.createOscillator();
      const lp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 41;
      lp.type = 'lowpass';
      lp.frequency.value = 160;
      gain.gain.value = 0;
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      this.tensionOsc = osc;
      this.tensionGain = gain;
    }
    const target = this.muted ? 0 : Math.max(0, Math.min(1, closeness)) * 0.065 * this.ambVol;
    this.tensionGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  setAmbient(active) {
    this.ambientRunning = active;
    if (!this.ctx) return;
    if (active && !this.ambientOsc) {
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 52;
      osc2.type = 'sine';
      osc2.frequency.value = 78;
      filter.type = 'lowpass';
      filter.frequency.value = 135;
      gain.gain.value = this.muted ? 0 : 0.045 * this.ambVol;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc2.start();

      // Subtle cold air hiss layer
      let airSrc = null;
      if (this.noiseBuffer) {
        airSrc = this.ctx.createBufferSource();
        airSrc.buffer = this.noiseBuffer;
        airSrc.loop = true;
        const airBp = this.ctx.createBiquadFilter();
        airBp.type = 'bandpass';
        airBp.frequency.value = 420;
        const airGain = this.ctx.createGain();
        airGain.gain.value = 0.09;
        airSrc.connect(airBp);
        airBp.connect(airGain);
        airGain.connect(gain);
        airSrc.start();
      }

      this.ambientOsc = [osc, osc2, airSrc].filter(Boolean);
      this.ambientGain = gain;
    } else if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(
        active && !this.muted ? 0.045 * this.ambVol : 0,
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
    this.creakTimer = 12 + Math.random() * 10;

    const t = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.7;
    const out = this._createPanGain(pan, 0.35, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const base = 95 + Math.random() * 65;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.linearRampToValueAtTime(base * (0.7 + Math.random() * 0.45), t + 1.1);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 320;
    filt.Q.value = 5;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 1.25);
  }

  _canPlay() {
    return Boolean(this.ctx && !this.muted && this.ctx.state === 'running');
  }

  playClick(on = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1250 : 750, t);
    osc.frequency.exponentialRampToValueAtTime(on ? 1950 : 410, t + 0.035);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  playFootstep(intensity = 0.5) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180 + intensity * 170;
    const gain = this.ctx.createGain();
    const vol = Math.min(0.14, 0.035 + intensity * 0.085);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    src.start(t, Math.random() * 0.5, 0.09);
  }

  playMonsterStep(type = 'stalker', pan = 0, distFactor = 0.7, occluded = false) {
    if (!this._canPlay() || distFactor <= 0.05) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type === 'husk' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(type === 'husk' ? 185 : 82, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.12);
    gain.gain.setValueAtTime(type === 'husk' ? 0.12 : 0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  playGlassCrunch(pan = 0, distFactor = 1) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    [0, 0.038].forEach((offset, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = i === 0 ? 2800 : 3400;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(i === 0 ? 0.18 : 0.11, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.13);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(t + offset, Math.random() * 0.3, 0.14);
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
    filter.frequency.setValueAtTime(980, t);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.24);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.17, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(t, Math.random() * 0.4, 0.27);
  }

  playDoor(open = true, slam = false, pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, slam);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = slam ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(open ? 135 : 195, t);
    osc.frequency.exponentialRampToValueAtTime(slam ? 42 : open ? 235 : 88, t + (slam ? 0.2 : 0.14));
    gain.gain.setValueAtTime(slam ? 0.21 : 0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (slam ? 0.22 : 0.15));
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.23);
  }

  playDoorBang(pan = 0, distFactor = 1, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(125, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.24);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  playBreaker() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [220, 440, 660].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t + idx * 0.07);
      gain.gain.setValueAtTime(0.11, t + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.07 + 0.2);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + idx * 0.07);
      osc.stop(t + idx * 0.07 + 0.22);
    });
  }

  playEmp() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1600, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.52);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.56);
  }

  playFlare() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.13, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    src.start(t, 0, 0.42);
  }

  playWatcherStatic(intensity = 0.4) {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.045 * intensity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    src.start(t, Math.random() * 0.5, 0.15);
  }

  playHuskScrape(pan = 0, distFactor = 0.8) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.linearRampToValueAtTime(190, t + 0.18);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  playLiftRumble(intensity = 0.5) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(46, t);
    osc.frequency.linearRampToValueAtTime(62 + intensity * 30, t + 0.25);
    gain.gain.setValueAtTime(0.07 + intensity * 0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  playLockerBreath() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.045, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    src.start(t, 0, 0.48);
  }

  playHeartbeat(intensity = 0.5) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 64 : 52, t + offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + offset + 0.12);
      const peak = (idx === 0 ? 0.16 : 0.11) * Math.max(0.25, intensity);
      gain.gain.setValueAtTime(0.001, t + offset);
      gain.gain.linearRampToValueAtTime(peak, t + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxBus || this.ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.15);
    });
  }

  playPickup(isBattery = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const notes = isBattery ? [520, 780] : [440, 660, 880];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.055);
      gain.gain.setValueAtTime(0.09, t + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxBus || this.ctx.destination);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.15);
    });
  }

  playLocker(enter = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(enter ? 160 : 120, t);
    osc.frequency.linearRampToValueAtTime(enter ? 90 : 210, t + 0.14);
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxBus || this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  playDecoyImpact(pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    // Two metallic bounces
    [
      { off: 0, f: 1480, v: 0.12 },
      { off: 0.05, f: 2140, v: 0.1 },
      { off: 0.11, f: 1640, v: 0.065 },
    ].forEach((b) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.f, t + b.off);
      osc.frequency.exponentialRampToValueAtTime(b.f * 0.72, t + b.off + 0.14);
      gain.gain.setValueAtTime(b.v, t + b.off);
      gain.gain.exponentialRampToValueAtTime(0.001, t + b.off + 0.16);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + b.off);
      osc.stop(t + b.off + 0.17);
    });
  }

  playSonar() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.55);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.68);
  }

  playAlarm() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [640, 510].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.68, t + 0.28);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 720;
      gain.gain.setValueAtTime(i === 0 ? 0.1 : 0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  playMonsterAlert(pan = 0, distFactor = 1, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    [195, 290].forEach((base, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 2.8, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(base * 0.55, t + 0.36);
      gain.gain.setValueAtTime(i === 0 ? 0.13 : 0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  playDeath() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [140, 212].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(26, t + 0.65);
      gain.gain.setValueAtTime(i === 0 ? 0.22 : 0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.72);
    });

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      src.connect(ng);
      ng.connect(out);
      src.start(t, 0, 0.46);
    }
  }

  playExtractSuccess() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 1, true);
    [330, 440, 554.37, 659.25].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.08);
      gain.gain.setValueAtTime(0.1, t + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.45);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.48);
    });
  }

  playCctvHack() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.9, true);
    [660, 880, 1180].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.06);
      g.gain.setValueAtTime(0.09, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.14);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.16);
    });
  }

  playTrapSnap(pan = 0, distFactor = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(920, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.22);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.25);
  }

  playTrapDisarm() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.8, false);
    [520, 740].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + i * 0.05);
      g.gain.setValueAtTime(0.09, t + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.05 + 0.12);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.05);
      o.stop(t + i * 0.05 + 0.14);
    });
  }

  playSmokeHiss() {
    if (!this._canPlay() || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus || this.ctx.destination);
    src.start(t, 0, 0.68);
  }

  playSensorPing(pan = 0, distFactor = 0.8) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1420, t);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.2);
  }

  playLurkerGrowl(pan = 0, distFactor = 0.8, occluded = false) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(pan, distFactor, true, occluded);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(86, t);
    o.frequency.linearRampToValueAtTime(52, t + 0.32);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.36);
  }

  playKeycardBeep() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const out = this._createPanGain(0, 0.9, true);
    [880, 1320].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + i * 0.06);
      g.gain.setValueAtTime(0.1, t + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.12);
      o.connect(g);
      g.connect(out);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.14);
    });
  }

  playBeamMode(mode) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(mode === 'high' ? 1100 : mode === 'stealth' ? 480 : 760, t);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g);
    g.connect(this.sfxBus || this.ctx.destination);
    o.start(t);
    o.stop(t + 0.09);
  }

  playElevatorDescent() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(68, t);
    o.frequency.linearRampToValueAtTime(42, t + 0.85);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.88);
    o.connect(g);
    g.connect(this.sfxBus || this.ctx.destination);
    o.start(t);
    o.stop(t + 0.9);
  }
}

export const audio = new SoundEngine();
