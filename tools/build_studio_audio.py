"""Studio Audio Producer for BLACKOUT SHIFT v3.0.

Generates:
  1. 6 real spoken HQ Tactical Radio Voiceovers (Windows SAPI -> Military Walkie-Talkie DSP WAV)
  2. 3 studio-mastered seamless stereo horror soundtrack loops (Lobby, Stealth, Chase/Boss)
"""

import os
import subprocess
import wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "assets", "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)


def write_wav_stereo(path: str, left: np.ndarray, right: np.ndarray, sr: int = 22050):
    peak = max(float(np.max(np.abs(left))), float(np.max(np.abs(right))), 1e-6)
    scale = min(1.0, 0.90 / peak)
    l16 = np.clip(left * scale * 32767.0, -32767, 32767).astype(np.int16)
    r16 = np.clip(right * scale * 32767.0, -32767, 32767).astype(np.int16)
    interleaved = np.empty(len(l16) * 2, dtype=np.int16)
    interleaved[0::2] = l16
    interleaved[1::2] = r16
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(interleaved.tobytes())


def write_wav_mono(path: str, sig: np.ndarray, sr: int = 22050):
    peak = max(float(np.max(np.abs(sig))), 1e-6)
    scale = min(1.0, 0.90 / peak)
    s16 = np.clip(sig * scale * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(s16.tobytes())


def fft_bandpass(x: np.ndarray, sr: int, lo: float, hi: float) -> np.ndarray:
    n = len(x)
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    mask = (freqs >= lo) & (freqs <= hi)
    # Smooth skirt roll-off
    w = np.zeros_like(freqs)
    w[mask] = 1.0
    lo_ramp = (freqs >= lo * 0.7) & (freqs < lo)
    w[lo_ramp] = (freqs[lo_ramp] - lo * 0.7) / (lo * 0.3)
    hi_ramp = (freqs > hi) & (freqs <= hi * 1.25)
    w[hi_ramp] = 1.0 - (freqs[hi_ramp] - hi) / (hi * 0.25)
    return np.fft.irfft(spec * w, n=n)


def apply_reverb(sig: np.ndarray, sr: int, decay: float = 1.4, mix: float = 0.34, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    ir_len = int(sr * decay)
    t = np.linspace(0.0, 1.0, ir_len, dtype=np.float32)
    ir = rng.standard_normal(ir_len).astype(np.float32) * np.power(1.0 - t, 2.8)
    ir = fft_bandpass(ir, sr, 90.0, 3200.0)
    ir /= np.sqrt(np.sum(ir * ir) + 1e-9)
    n = len(sig)
    # Circular convolution so loops wrap seamlessly!
    fft_n = n
    ir_pad = np.zeros(fft_n, dtype=np.float32)
    m = min(fft_n, len(ir))
    ir_pad[:m] = ir[:m]
    wet = np.fft.irfft(np.fft.rfft(sig) * np.fft.rfft(ir_pad), n=fft_n)
    return sig * (1.0 - mix) + wet * mix


def build_voiceovers():
    lines = {
        "vo_deploy": "Operator deployed. Meet salvage quota and stay off the radar.",
        "vo_lift": "Extraction lift inbound! Hold the bay until blast doors open!",
        "vo_shield": "Warning! Rig shield breached! Evade hostiles immediately!",
        "vo_vault": "Security clearance accepted. Vault unlocked. Grab the relic core.",
        "vo_boss": "Critical alert! Apex Warden detected on this floor. Use E M P to stun!",
        "vo_extract": "Extraction confirmed. Welcome back to safe deck, Operator.",
    }
    rng = np.random.default_rng(7)
    for key, text in lines.items():
        raw_path = os.path.join(AUDIO_DIR, f"_{key}_raw.wav")
        out_path = os.path.join(AUDIO_DIR, f"{key}.wav")
        ps = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$s.Rate = 1; "
            "$s.SelectVoice('Microsoft Zira Desktop'); "
            f"$s.SetOutputToWaveFile('{raw_path}'); "
            f"$s.Speak('{text}'); "
            "$s.Dispose();"
        )
        subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True)
        with wave.open(raw_path, "rb") as wf:
            sr = wf.getframerate()
            ch = wf.getnchannels()
            raw = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
            if ch > 1:
                raw = raw.reshape(-1, ch).mean(axis=1)
        os.remove(raw_path)

        # Trim silence
        nz = np.where(np.abs(raw) > 0.015)[0]
        if len(nz) > 0:
            raw = raw[max(0, nz[0] - int(sr * 0.04)) : min(len(raw), nz[-1] + int(sr * 0.08))]

        # Cleaner military walkie-talkie radio DSP: warm 320-3200Hz bandpass + gentle tube warmth + subtle static
        filtered = fft_bandpass(raw, sr, 320.0, 3200.0)
        filtered = np.tanh(filtered * 1.95) * 0.80
        static = fft_bandpass(rng.standard_normal(len(filtered)).astype(np.float32), sr, 700.0, 3200.0) * 0.014

        # Clean PTT intro chirp + subtle outro roger beep
        c_len = int(sr * 0.075)
        ct = np.arange(c_len, dtype=np.float32) / sr
        intro = (np.sin(2 * np.pi * 1380 * ct) * np.exp(-ct * 30.0) * 0.28 + rng.standard_normal(c_len) * 0.032)
        outro = (np.sin(2 * np.pi * 1720 * ct) * np.exp(-ct * 26.0) * 0.24 + rng.standard_normal(c_len) * 0.028)

        final = np.concatenate([intro, filtered + static, outro])
        write_wav_mono(out_path, final, sr)
        print(f"VO_OK {out_path} ({os.path.getsize(out_path) // 1024} KB, {len(final)/sr:.2f}s)")


def synth_music_lobby(sr: int = 22050, dur: float = 24.0):
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr
    # Seamless integer-cycle frequencies over 24s (all multiples of 1/24 Hz!)
    def qf(f):
        return round(f * dur) / dur

    # Deep dark cinematic cello/sub drone (A1=55, E2=82.4, C3=130.8, Bb2=116.5)
    lfo = 0.5 + 0.5 * np.sin(2 * np.pi * qf(0.125) * t)
    lfo2 = 0.5 + 0.5 * np.sin(2 * np.pi * qf(0.25) * t + 1.2)
    drone_l = (
        np.sin(2 * np.pi * qf(55.0) * t) * 0.42
        + np.sin(2 * np.pi * qf(82.41) * t + np.sin(2 * np.pi * qf(0.0833) * t) * 0.6) * 0.24
        + np.tanh(np.sin(2 * np.pi * qf(110.0) * t) * 1.8) * (0.12 + 0.12 * lfo)
    )
    drone_r = (
        np.sin(2 * np.pi * qf(55.0) * t + 0.3) * 0.42
        + np.sin(2 * np.pi * qf(82.41) * t + 0.5) * 0.24
        + np.tanh(np.sin(2 * np.pi * qf(110.0) * t + 0.8) * 1.8) * (0.12 + 0.12 * lfo2)
    )

    # Haunting sparse piano/bell horror motif (A minor + Phrygian Bb)
    notes = [(0.0, 220.0), (3.0, 261.63), (6.0, 233.08), (9.0, 196.0), (12.0, 220.0), (15.0, 329.63), (18.0, 233.08), (21.0, 164.81)]
    mel_l = np.zeros(n, dtype=np.float32)
    mel_r = np.zeros(n, dtype=np.float32)
    for idx, (st, f) in enumerate(notes):
        s0 = int(st * sr)
        mlen = int(2.8 * sr)
        mt = np.arange(mlen, dtype=np.float32) / sr
        env = np.minimum(1.0, mt / 0.03) * np.exp(-mt * 1.35)
        tone = (np.sin(2 * np.pi * f * mt) + 0.35 * np.sin(2 * np.pi * f * 2.0 * mt) * np.exp(-mt * 2.2)) * env * 0.26
        pan = 0.32 if idx % 2 == 0 else 0.68
        end = min(n, s0 + mlen)
        mel_l[s0:end] += tone[: end - s0] * (1.0 - pan)
        mel_r[s0:end] += tone[: end - s0] * pan

    l = apply_reverb(drone_l + mel_l, sr, 2.2, 0.45, 11)
    r = apply_reverb(drone_r + mel_r, sr, 2.2, 0.45, 19)
    l = np.tanh(fft_bandpass(l, sr, 34.0, 5600.0) * 1.18)
    r = np.tanh(fft_bandpass(r, sr, 34.0, 5600.0) * 1.18)
    out = os.path.join(AUDIO_DIR, "music_lobby.wav")
    write_wav_stereo(out, l, r, sr)
    print(f"MUSIC_OK {out} ({os.path.getsize(out) // 1024} KB)")


def synth_music_stealth(sr: int = 22050, dur: float = 24.0):
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr
    rng = np.random.default_rng(23)
    def qf(f):
        return round(f * dur) / dur

    # Subterranean pulsing tension bed + eerie bowed metallic swells
    pulse = np.power(0.5 + 0.5 * np.sin(2 * np.pi * qf(0.5) * t), 4.0)
    bed_l = np.sin(2 * np.pi * qf(46.25) * t) * (0.28 + 0.20 * pulse)
    bed_r = np.sin(2 * np.pi * qf(46.25) * t + 0.4) * (0.28 + 0.20 * pulse)

    # Filtered eerie air shimmer
    air = fft_bandpass(rng.standard_normal(n).astype(np.float32), sr, 280.0, 920.0) * 0.085
    swell = 0.5 + 0.5 * np.sin(2 * np.pi * qf(0.1667) * t)
    bed_l += air * swell
    bed_r += np.roll(air, 431) * (1.0 - 0.5 * swell)

    # Sparse tension cello stabs + sonar-like metallic harmonics
    stabs = [(1.5, 185.0), (5.5, 196.0), (10.0, 174.61), (14.5, 207.65), (19.0, 185.0), (22.0, 138.59)]
    for i, (st, f) in enumerate(stabs):
        s0 = int(st * sr)
        slen = int(2.2 * sr)
        mt = np.arange(slen, dtype=np.float32) / sr
        env = np.sin(np.pi * mt / 2.2) ** 2
        sig = np.tanh(np.sin(2 * np.pi * f * mt) * 1.6) * env * 0.16
        end = min(n, s0 + slen)
        if i % 2 == 0:
            bed_l[s0:end] += sig[: end - s0] * 0.75
            bed_r[s0:end] += sig[: end - s0] * 0.35
        else:
            bed_l[s0:end] += sig[: end - s0] * 0.35
            bed_r[s0:end] += sig[: end - s0] * 0.75

    l = apply_reverb(bed_l, sr, 1.9, 0.42, 31)
    r = apply_reverb(bed_r, sr, 1.9, 0.42, 37)
    out = os.path.join(AUDIO_DIR, "music_stealth.wav")
    write_wav_stereo(out, l, r, sr)
    print(f"MUSIC_OK {out} ({os.path.getsize(out) // 1024} KB)")


def synth_music_chase(sr: int = 22050, dur: float = 16.0):
    n = int(sr * dur)
    rng = np.random.default_rng(51)
    bpm = 135.0
    step_s = 60.0 / bpm / 2.0  # 8th notes (~0.222s)
    steps = int(round(dur / step_s))
    step_s = dur / steps  # Exact integer loop lock!

    l = np.zeros(n, dtype=np.float32)
    r = np.zeros(n, dtype=np.float32)
    bass_notes = [55.0, 55.0, 58.27, 55.0, 55.0, 61.74, 58.27, 51.91]

    for i in range(steps):
        s0 = int(i * step_s * sr)
        slen = min(n - s0, int(step_s * sr * 1.15))
        if slen <= 0:
            continue
        mt = np.arange(slen, dtype=np.float32) / sr
        bf = bass_notes[i % len(bass_notes)]

        # Driving distorted horror synth bass ostinato
        saw = 2.0 * (mt * bf - np.floor(0.5 + mt * bf))
        env = np.minimum(1.0, mt / 0.008) * np.exp(-mt * 7.5)
        bass = np.tanh(saw * 2.2) * env * 0.34
        l[s0 : s0 + slen] += bass
        r[s0 : s0 + slen] += bass

        # Punchy sub-kick on beats 0, 2, 4, 6
        if i % 2 == 0:
            klen = min(n - s0, int(0.16 * sr))
            kt = np.arange(klen, dtype=np.float32) / sr
            kf = 120.0 * np.exp(-kt * 26.0) + 34.0
            kick = np.sin(2 * np.pi * np.cumsum(kf) / sr) * np.exp(-kt * 14.0) * 0.55
            l[s0 : s0 + klen] += kick
            r[s0 : s0 + klen] += kick

        # Industrial metallic snare/clang on off-beats
        if i % 4 == 2:
            clen = min(n - s0, int(0.18 * sr))
            ct = np.arange(clen, dtype=np.float32) / sr
            clang = (
                fft_bandpass(rng.standard_normal(clen).astype(np.float32), sr, 1400.0, 5800.0)
                + np.sin(2 * np.pi * 640.0 * ct) * 0.3
            ) * np.exp(-ct * 18.0) * 0.36
            l[s0 : s0 + clen] += clang * 0.85
            r[s0 : s0 + clen] += clang * 1.0

        # Piercing horror siren string stab every bar
        if i % 8 == 0:
            hlen = min(n - s0, int(0.85 * sr))
            ht = np.arange(hlen, dtype=np.float32) / sr
            hf = 466.16 if (i // 8) % 2 == 0 else 440.0
            stab = (
                np.sin(2 * np.pi * hf * ht) + 0.6 * np.sin(2 * np.pi * (hf * 1.06) * ht)
            ) * np.exp(-ht * 2.6) * 0.16
            l[s0 : s0 + hlen] += stab * 0.65
            r[s0 : s0 + hlen] += stab * 0.95

    l = fft_bandpass(l, sr, 32.0, 6800.0)
    r = fft_bandpass(r, sr, 32.0, 6800.0)
    l = apply_reverb(l, sr, 1.1, 0.28, 61)
    r = apply_reverb(r, sr, 1.1, 0.28, 67)
    out = os.path.join(AUDIO_DIR, "music_chase.wav")
    write_wav_stereo(out, l, r, sr)
    print(f"MUSIC_OK {out} ({os.path.getsize(out) // 1024} KB)")


def synth_sfx_jumpscare(sr: int = 22050, dur: float = 1.65):
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr
    rng = np.random.default_rng(91)

    # Massive cinema sub-boom drop (115 Hz -> 26 Hz)
    sub_f = 115.0 * np.exp(-t * 4.5) + 26.0
    sub = np.sin(2 * np.pi * np.cumsum(sub_f) / sr) * np.exp(-t * 1.8) * 0.72

    # Dissonant horror brass/shriek cluster with vibrato
    vib = 1.0 + 0.035 * np.sin(2 * np.pi * 24.0 * t)
    shriek_l = (
        np.tanh(np.sin(2 * np.pi * 311.13 * vib * t) * 2.8) * 0.34
        + np.tanh(np.sin(2 * np.pi * 329.63 * vib * t) * 2.8) * 0.32
        + np.tanh(np.sin(2 * np.pi * 698.46 * t) * 2.2) * 0.22
    ) * np.minimum(1.0, t / 0.012) * np.exp(-t * 2.4)
    shriek_r = (
        np.tanh(np.sin(2 * np.pi * 313.5 * vib * t) * 2.8) * 0.34
        + np.tanh(np.sin(2 * np.pi * 332.0 * vib * t) * 2.8) * 0.32
        + np.tanh(np.sin(2 * np.pi * 703.0 * t) * 2.2) * 0.22
    ) * np.minimum(1.0, t / 0.012) * np.exp(-t * 2.4)

    # Metallic transient burst
    burst = fft_bandpass(rng.standard_normal(n).astype(np.float32), sr, 900.0, 5200.0) * np.exp(-t * 7.5) * 0.45

    l = apply_reverb(sub + shriek_l + burst * 0.9, sr, 1.35, 0.32, 71)
    r = apply_reverb(sub + shriek_r + np.roll(burst, 19) * 0.9, sr, 1.35, 0.32, 79)
    fade = np.minimum(1.0, (dur - t) / 0.14)
    out = os.path.join(AUDIO_DIR, "sfx_jumpscare.wav")
    write_wav_stereo(out, l * fade, r * fade, sr)
    print(f"SFX_OK {out} ({os.path.getsize(out) // 1024} KB)")


def synth_sfx_extract_fanfare(sr: int = 22050, dur: float = 2.2):
    n = int(sr * dur)
    t = np.arange(n, dtype=np.float32) / sr

    # Warm deep triumphant dark-synth pad (A2 + E3 + C#4 + A4)
    l = np.zeros(n, dtype=np.float32)
    r = np.zeros(n, dtype=np.float32)
    notes = [(0.0, 220.0, 0.45), (0.09, 329.63, 0.55), (0.18, 440.0, 0.42), (0.28, 554.37, 0.62), (0.40, 659.25, 0.38), (0.52, 880.0, 0.50)]
    for st, f, pan in notes:
        s0 = int(st * sr)
        mlen = n - s0
        mt = np.arange(mlen, dtype=np.float32) / sr
        env = np.minimum(1.0, mt / 0.025) * np.exp(-mt * 1.45)
        tone = (np.sin(2 * np.pi * f * mt) + 0.35 * np.sin(2 * np.pi * f * 2.0 * mt) * np.exp(-mt * 2.2)) * env * 0.28
        l[s0:] += tone * (1.0 - pan * 0.6)
        r[s0:] += tone * (0.4 + pan * 0.6)

    # Warm sub foundation
    sub = np.sin(2 * np.pi * 110.0 * t) * np.minimum(1.0, t / 0.05) * np.exp(-t * 1.1) * 0.34
    l = apply_reverb(l + sub, sr, 1.6, 0.38, 83)
    r = apply_reverb(r + sub, sr, 1.6, 0.38, 89)
    fade = np.minimum(1.0, (dur - t) / 0.18)
    out = os.path.join(AUDIO_DIR, "sfx_extract_fanfare.wav")
    write_wav_stereo(out, l * fade, r * fade, sr)
    print(f"SFX_OK {out} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    build_voiceovers()
    synth_music_lobby()
    synth_music_stealth()
    synth_music_chase()
    synth_sfx_jumpscare()
    synth_sfx_extract_fanfare()
    print("STUDIO_AUDIO_PACK_DONE")
