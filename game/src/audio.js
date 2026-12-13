// Synthesized sound for The Lantern Atlas — WebAudio only, no audio files.
// A soft plucked-string voice (triangle + quick decay) plays footsteps as a
// quiet pentatonic wander, with little chimes for gems, the key, the gate,
// wisps, and the exit fanfare. The context unlocks on first interaction.

const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export class AtlasAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null; // silent play is fine
    }
  }

  tone(freq, { type = 'triangle', dur = 0.22, vol = 0.16, delay = 0, slide = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  step(n) {
    // Footsteps wander the pentatonic scale so long corridors sing quietly.
    if (n % 2 === 0) this.tone(PENTA[(n / 2) % PENTA.length] / 2, { dur: 0.14, vol: 0.05, type: 'sine' });
  }

  bump() { this.tone(92, { type: 'sine', dur: 0.1, vol: 0.08 }); }
  click() { this.tone(660, { dur: 0.07, vol: 0.06 }); }
  start() { [392, 523.25, 659.25].forEach((f, i) => this.tone(f, { delay: i * 0.09, dur: 0.3, vol: 0.11 })); }
  gem(n) {
    const base = PENTA[Math.min(PENTA.length - 1, 3 + n)];
    this.tone(base * 2, { dur: 0.34, vol: 0.12, type: 'sine' });
    this.tone(base * 3, { dur: 0.22, vol: 0.05, type: 'sine', delay: 0.05 });
  }
  key() { [880, 1174.66, 1567.98].forEach((f, i) => this.tone(f, { delay: i * 0.08, dur: 0.32, vol: 0.11, type: 'sine' })); }
  gateLocked() { this.tone(174.61, { type: 'square', dur: 0.16, vol: 0.045 }); this.tone(164.81, { type: 'square', dur: 0.2, vol: 0.04, delay: 0.13 }); }
  gateOpen() {
    this.tone(130.81, { type: 'sawtooth', dur: 0.55, vol: 0.05, slide: 60 });
    [523.25, 659.25, 783.99].forEach((f, i) => this.tone(f, { delay: 0.18 + i * 0.09, dur: 0.36, vol: 0.1 }));
  }
  wisp() { this.tone(987.77, { type: 'sine', dur: 0.5, vol: 0.1, slide: -620 }); }
  win() {
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, { delay: i * 0.13, dur: 0.5, vol: 0.12 }));
    this.tone(261.63, { dur: 1.1, vol: 0.08, type: 'sine' });
  }
}
