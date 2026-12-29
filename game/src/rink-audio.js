// rink-audio.js — small WebAudio harbour-rink sounds: stone rumble,
// granite clicks, broom swish and a score chime. Silent until the player
// turns sound on; every sound is synthesised, no audio files.
export class RinkAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.rumbleGain = null;
    this.swishGain = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.ensureContext();
    if (!this.enabled) this.stopLoops();
    return this.enabled;
  }

  ensureContext() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Looping filtered noise does double duty: low rumble for a sliding
    // stone, brighter swish for brooms. Gains ride the game state.
    this.rumbleGain = this.makeNoiseLoop(160, 0.9);
    this.swishGain = this.makeNoiseLoop(2400, 0.6);
  }

  makeNoiseLoop(freq, q) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
    return gain;
  }

  // Called every frame: rumble follows stone speed, swish follows sweeping.
  update(speed, sweeping) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const rumble = Math.min(0.16, speed * 0.028);
    this.rumbleGain.gain.setTargetAtTime(rumble, t, 0.08);
    this.swishGain.gain.setTargetAtTime(sweeping ? 0.05 : 0, t, 0.05);
  }

  stopLoops() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rumbleGain.gain.setTargetAtTime(0, t, 0.05);
    this.swishGain.gain.setTargetAtTime(0, t, 0.05);
  }

  click(force) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1900 + Math.random() * 500, t);
    osc.frequency.exponentialRampToValueAtTime(700, t + 0.07);
    gain.gain.setValueAtTime(Math.min(0.35, 0.08 + force * 0.09), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.12);
  }

  chime(good) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const notes = good ? [523.25, 659.25, 783.99] : [392, 329.63, 261.63];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      const at = t + i * 0.13;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.14, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at); osc.stop(at + 0.6);
    });
  }

  release() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(440, t + 0.18);
    gain.gain.setValueAtTime(0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.25);
  }
}
