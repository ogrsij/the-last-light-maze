// Small WebAudio voice for the ruin: footsteps, pickups, tools, gates.
// Everything is synthesized; the game stays a folder of static files.

export class RuinAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  tone(freq, dur = 0.12, type = 'sine', gain = 0.05, slideTo = null, delay = 0) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  step() { this.tone(140 + Math.random() * 30, 0.05, 'triangle', 0.015); }
  bump() { this.tone(90, 0.07, 'triangle', 0.03); }
  pickup() { this.tone(660, 0.1, 'sine', 0.045); this.tone(990, 0.14, 'sine', 0.04, null, 0.07); }
  key() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.16, 'sine', 0.05, null, i * 0.08)); }
  door() { this.tone(110, 0.5, 'sawtooth', 0.035, 55); this.tone(220, 0.4, 'triangle', 0.03, 110, 0.05); }
  flare() { this.tone(300, 0.45, 'sine', 0.05, 1200); }
  phase() { this.tone(900, 0.3, 'sine', 0.045, 240); }
  mark() { this.tone(440, 0.12, 'sine', 0.04); }
  warn() { this.tone(196, 0.18, 'triangle', 0.045); }
  clear() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.05, null, i * 0.11)); }
  escape() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.45, 'sine', 0.055, null, i * 0.13)); }
}
