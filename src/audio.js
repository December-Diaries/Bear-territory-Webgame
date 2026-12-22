// Tiny procedural sound engine — no audio files, just Web Audio synthesis.
// Everything is guarded so the game still runs if audio is unavailable.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.ambientStarted = false;
    this.zombieCooldown = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this._makeNoise();
    } catch {
      this.ctx = null;
    }
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  startAmbient() {
    if (!this.ctx || this.ambientStarted) return;
    this.ambientStarted = true;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 360;
      filter.Q.value = 0.6;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.032;
      // slow breathing wind
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 130;
      lfo.connect(lfoGain).connect(filter.frequency);
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      lfo.start();
    } catch { /* ignore */ }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
  }

  _tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.15, gain = 0.1, delay = 0, attack = 0.008 }) {
    if (!this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch { /* ignore */ }
  }

  _noise({ dur = 0.12, gain = 0.08, type = 'bandpass', freq = 1000, freqEnd = null, q = 0.9, delay = 0, attack = 0.005 }) {
    if (!this.ctx || !this.noiseBuf) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(30, freq), t0);
      if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter).connect(g).connect(this.master);
      src.start(t0, Math.random() * Math.max(0, 1.8 - dur), dur + 0.05);
    } catch { /* ignore */ }
  }

  // ------------------------------------------------------------------ sfx

  click() {
    this._tone({ freq: 740, freqEnd: 980, type: 'triangle', dur: 0.06, gain: 0.045 });
  }

  attack(formId) {
    const pitch = formId === 'grizzly' ? 0.75 : formId === 'black' ? 1.35 : 1.05;
    this._noise({ dur: 0.13, gain: 0.085, type: 'bandpass', freq: 1500 * pitch, freqEnd: 380 * pitch, q: 1.2 });
    this._tone({ freq: 120 * pitch, freqEnd: 58 * pitch, type: 'sine', dur: 0.14, gain: 0.09 });
  }

  hit() {
    this._tone({ freq: 190, freqEnd: 70, type: 'square', dur: 0.075, gain: 0.045 });
    this._noise({ dur: 0.05, gain: 0.045, type: 'highpass', freq: 1400 });
  }

  slam() {
    this._tone({ freq: 82, freqEnd: 28, type: 'sine', dur: 0.65, gain: 0.34 });
    this._tone({ freq: 140, freqEnd: 45, type: 'triangle', dur: 0.3, gain: 0.12 });
    this._noise({ dur: 0.45, gain: 0.22, type: 'lowpass', freq: 420, freqEnd: 120, q: 0.6 });
  }

  roar() {
    const notes = [1318, 1568, 1976, 2637];
    notes.forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.34, gain: 0.045, delay: i * 0.055 }));
    this._noise({ dur: 0.5, gain: 0.075, type: 'highpass', freq: 2600, q: 0.5 });
    this._tone({ freq: 196, freqEnd: 130, type: 'sine', dur: 0.5, gain: 0.1 });
  }

  dash() {
    this._noise({ dur: 0.22, gain: 0.11, type: 'bandpass', freq: 380, freqEnd: 2400, q: 1.5 });
    this._tone({ freq: 520, freqEnd: 170, type: 'sine', dur: 0.2, gain: 0.06 });
  }

  form(kind) {
    if (kind === 'grizzly') {
      this._tone({ freq: 105, freqEnd: 52, type: 'sawtooth', dur: 0.42, gain: 0.075 });
      this._tone({ freq: 70, freqEnd: 40, type: 'sine', dur: 0.5, gain: 0.15 });
      this._noise({ dur: 0.32, gain: 0.08, type: 'lowpass', freq: 520, q: 0.7 });
    } else if (kind === 'polar') {
      [784, 1047, 1568, 2093].forEach((f, i) => {
        this._tone({ freq: f, type: 'triangle', dur: 0.26, gain: 0.038, delay: i * 0.045 });
        this._tone({ freq: f * 2, type: 'sine', dur: 0.16, gain: 0.016, delay: i * 0.045 + 0.02 });
      });
      this._noise({ dur: 0.34, gain: 0.045, type: 'bandpass', freq: 3400, q: 0.7 });
    } else {
      this._noise({ dur: 0.24, gain: 0.075, type: 'bandpass', freq: 1800, freqEnd: 300, q: 1.4 });
      this._tone({ freq: 480, freqEnd: 210, type: 'sine', dur: 0.22, gain: 0.055 });
    }
  }

  hurt() {
    this._noise({ dur: 0.12, gain: 0.1, type: 'lowpass', freq: 520, q: 0.7 });
    this._tone({ freq: 128, freqEnd: 68, type: 'sine', dur: 0.14, gain: 0.11 });
  }

  zombie() {
    const base = 80 + Math.random() * 40;
    this._tone({ freq: base, freqEnd: base * 0.62, type: 'sawtooth', dur: 0.55, gain: 0.028, attack: 0.08 });
    this._tone({ freq: base * 1.52, freqEnd: base * 0.9, type: 'triangle', dur: 0.4, gain: 0.012, attack: 0.12 });
  }

  save() {
    const notes = [659, 880, 1319];
    notes.forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.4, gain: 0.052, delay: i * 0.075 }));
    this._tone({ freq: 329, type: 'sine', dur: 0.6, gain: 0.04 });
  }

  infect() {
    this._tone({ freq: 150, freqEnd: 48, type: 'sawtooth', dur: 0.55, gain: 0.085 });
    this._noise({ dur: 0.42, gain: 0.09, type: 'lowpass', freq: 380, q: 0.8 });
  }

  reward() {
    [523, 659, 784, 1047].forEach((f, i) => this._tone({ freq: f, type: 'triangle', dur: 0.42, gain: 0.06, delay: i * 0.1 }));
  }

  dayStart() {
    this._tone({ freq: 98, type: 'sine', dur: 1.1, gain: 0.11, attack: 0.15 });
    this._tone({ freq: 147, type: 'sine', dur: 1.1, gain: 0.055, attack: 0.2 });
    this._noise({ dur: 0.9, gain: 0.03, type: 'lowpass', freq: 300, q: 0.5, attack: 0.2 });
  }

  dawn() {
    [196, 247, 294, 392].forEach((f, i) => this._tone({ freq: f, type: 'sine', dur: 1.2, gain: 0.05, delay: i * 0.09, attack: 0.1 }));
    this._tone({ freq: 784, type: 'triangle', dur: 0.8, gain: 0.03, delay: 0.25 });
  }

  victory() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      this._tone({ freq: f, type: 'triangle', dur: 0.8, gain: 0.06, delay: i * 0.13 });
      this._tone({ freq: f / 2, type: 'sine', dur: 0.9, gain: 0.04, delay: i * 0.13 });
    });
  }

  defeat() {
    [330, 277, 220, 165].forEach((f, i) => this._tone({ freq: f, type: 'sine', dur: 0.75, gain: 0.075, delay: i * 0.22 }));
    this._noise({ dur: 1.2, gain: 0.05, type: 'lowpass', freq: 260, q: 0.6, attack: 0.1 });
  }
}
