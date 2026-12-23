// Sound, made on the spot from noise and oscillators, so there are no audio files to download.
export class Sound {
  constructor() { this.on = localStorage.getItem('sound') !== 'off'; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = this.ctx = new AudioContext(), out = this.out = C.createGain(); out.gain.value = this.on ? 0.6 : 0; out.connect(C.destination);
    const len = C.sampleRate * 4, buf = this.noise = C.createBuffer(1, len, C.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const layer = (type, f, q) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = C.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(0, Math.random() * 3); return { b, g }; };
    this.road = layer('lowpass', 210, 0.4); this.wheel = layer('bandpass', 420, 0.7); this.whine = layer('bandpass', 1400, 9); this.crowd = layer('bandpass', 620, 1.1); this.rain = layer('highpass', 2600, 0.3);
  }
  toggle() { this.on = !this.on; localStorage.setItem('sound', this.on ? 'on' : 'off'); if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.6 : 0, this.ctx.currentTime, 0.1); return this.on; }
  set(l, v, f) { const t = this.ctx.currentTime; l.g.gain.setTargetAtTime(v, t, 0.25); if (f) l.b.frequency.setTargetAtTime(f, t, 0.2); }
  update({ height, trainSpeed, trainNear, people, rain, paused }) {
    if (!this.ctx) return; const k = paused ? 0 : 1, sp = trainSpeed / 22;
    this.set(this.road, k * 0.32 * Math.exp(-height / 45)); this.set(this.wheel, k * trainNear * sp * 0.3, 260 + sp * 420); this.set(this.whine, k * trainNear * Math.min(1, sp * 2) * 0.05, 500 + sp * 1900);
    this.set(this.crowd, k * Math.min(0.1, people * 0.0004)); this.set(this.rain, k * rain * 0.06);
    if (k && height < 14 && Math.random() < 0.004) this.horn();
  }
  tone(f, at, len, vol, type = 'sine') { const C = this.ctx, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0004, at + len); o.connect(g).connect(this.out); o.start(at); o.stop(at + len + 0.05); }
  chime() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(880, t, 0.5, 0.08); this.tone(698, t + 0.28, 0.7, 0.08); }
  alert() { if (!this.ctx) return; const t = this.ctx.currentTime; for (const k of [0, 0.2]) { this.tone(1040, t + k, 0.14, 0.07, 'triangle'); } }
  click() { if (!this.ctx) return; this.tone(1700, this.ctx.currentTime, 0.03, 0.025, 'triangle'); }
  horn() { const t = this.ctx.currentTime, f = 380 + Math.random() * 160, n = Math.random() < 0.5 ? 1 : 2; for (let i = 0; i < n; i++) { this.tone(f, t + i * 0.22, 0.16, 0.012, 'sawtooth'); this.tone(f * 1.26, t + i * 0.22, 0.16, 0.01, 'sawtooth'); } }
}
