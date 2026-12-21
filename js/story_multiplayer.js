// =============================================================================
// story_multiplayer.js — Story campaign quests, endless roguelike portal runs,
// co-op multiplayer (BroadcastChannel / WebSocket relay / WebRTC P2P with an AI
// bot party fallback) and procedural Web Audio API sound effects + music.
// =============================================================================
import * as THREE from 'three';
import { makeRng, clamp } from './models.js';
import { DIMENSION_IDS, DIMENSIONS } from './world.js';
import { BOSS_IDS, BOSS_TYPES } from './enemies.js';

/* ============================================================================
 * 1. PROCEDURAL AUDIO
 * ========================================================================= */
const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], aeolian: [0, 2, 3, 5, 7, 8, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioFX {
  constructor() {
    this.ctx = null; this.enabled = true;
    this.listener = { pos: new THREE.Vector3(), yaw: 0 };
    this.loops = new Map(); this.last = new Map(); this.voices = 0;
    this.vol = { master: 0.8, sfx: 1, music: 0.4 };
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.enabled = false; return; }
    this.ctx = new AC();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.vol.master;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.vol.music; this.musicBus.connect(this.master);
    // shared echo for spacey sounds
    this.echo = c.createDelay(1); this.echo.delayTime.value = 0.23;
    const fb = c.createGain(); fb.gain.value = 0.32; const wet = c.createGain(); wet.gain.value = 0.35;
    this.echo.connect(fb); fb.connect(this.echo); this.echo.connect(wet); wet.connect(this.sfx);
    const len = c.sampleRate * 2;
    this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setVolumes({ master, music, sfx }) {
    if (master != null) this.vol.master = master; if (music != null) this.vol.music = music; if (sfx != null) this.vol.sfx = sfx;
    if (this.ctx) { this.master.gain.value = this.vol.master; this.musicBus.gain.value = this.vol.music; this.sfx.gain.value = this.vol.sfx; }
  }
  setListener(pos, yaw) { this.listener.pos.copy(pos); this.listener.yaw = yaw; }
  /** Output chain with distance attenuation + stereo panning. */
  out(vol = 1, pos = null, echo = false) {
    const c = this.ctx;
    const g = c.createGain();
    let v = vol, pan = 0;
    if (pos) {
      const dx = pos.x - this.listener.pos.x, dz = pos.z - this.listener.pos.z;
      const d = Math.hypot(dx, dz);
      v *= 1 / (1 + Math.pow(d / 16, 2));
      if (d > 0.5) pan = clamp((dx * -Math.cos(this.listener.yaw) + dz * Math.sin(this.listener.yaw)) / d, -1, 1) * 0.8;
    }
    g.gain.value = v;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.sfx); if (echo) p.connect(this.echo); }
    else { g.connect(this.sfx); if (echo) g.connect(this.echo); }
    return { node: g, vol: v };
  }
  osc(dest, type, f0, t0, dur, { f1 = null, gain = 0.3, attack = 0.005, curve = 'exp', detune = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); o.detune.value = detune;
    if (f1 != null) (curve === 'exp' ? o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur) : o.frequency.linearRampToValueAtTime(f1, t0 + dur));
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
    this.voices++; o.onended = () => this.voices--;
    return o;
  }
  noise(dest, t0, dur, { type = 'lowpass', f0 = 1000, f1 = null, q = 1, gain = 0.3, attack = 0.005 } = {}) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = type; f.frequency.setValueAtTime(f0, t0); f.Q.value = q;
    if (f1 != null) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
    this.voices++; s.onended = () => this.voices--;
    return s;
  }
  play(name, opts = {}) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const minGap = { hit: 0.03, plasma: 0.03, laser: 0.04, shatter: 0.05, enemyDie: 0.05 }[name] ?? 0.02;
    if ((this.last.get(name) || 0) + minGap > now || this.voices > 90) return;
    this.last.set(name, now);
    const recipe = SOUNDS[name];
    if (!recipe) return;
    const { node, vol } = this.out(opts.vol ?? 1, opts.local ? null : opts.pos || null, !!ECHO[name]);
    if (vol < 0.01) { node.disconnect(); return; }
    recipe(this, node, now, opts);
  }
  startLoop(key, name, pos) {
    if (!this.ctx || this.loops.has(key)) return;
    const c = this.ctx, out = this.out(0.5, pos);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 110;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 221;
    const lfo = c.createOscillator(); lfo.frequency.value = 14; const lg = c.createGain(); lg.gain.value = 500;
    lfo.connect(lg); lg.connect(f.frequency);
    const g = c.createGain(); g.gain.value = 0.18;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(out.node);
    o1.start(); o2.start(); lfo.start();
    this.loops.set(key, { nodes: [o1, o2, lfo], out: out.node });
  }
  updateLoop(key, pos) {
    const l = this.loops.get(key); if (!l || !pos) return;
    const dx = pos.x - this.listener.pos.x, dz = pos.z - this.listener.pos.z;
    l.out.gain.value = 0.5 / (1 + Math.pow(Math.hypot(dx, dz) / 16, 2));
  }
  stopLoop(key) {
    const l = this.loops.get(key); if (!l) return;
    for (const n of l.nodes) try { n.stop(); } catch (e) { /* already stopped */ }
    l.out.disconnect(); this.loops.delete(key);
  }
  stopAllLoops() { for (const k of [...this.loops.keys()]) this.stopLoop(k); }
}
const ECHO = { portal: 1, meeseeks: 1, timecrystal: 1, keycard: 1, victory: 1, phoenix: 1, roar: 1 };
const SOUNDS = {
  scatter: (a, d, t) => { a.noise(d, t, 0.22, { type: 'bandpass', f0: 1800, f1: 300, q: 1, gain: 0.4 }); a.osc(d, 'square', 420, t, 0.16, { f1: 70, gain: 0.2 }); },
  katana: (a, d, t) => { a.noise(d, t, 0.12, { type: 'highpass', f0: 2500, f1: 9000, gain: 0.28 }); a.osc(d, 'sine', 1800, t, 0.18, { f1: 2600, gain: 0.07 }); a.osc(d, 'sine', 2700, t + 0.02, 0.2, { f1: 3400, gain: 0.04 }); },
  acid: (a, d, t) => { a.noise(d, t, 0.09, { type: 'bandpass', f0: 3200, f1: 1800, q: 3, gain: 0.2 }); a.osc(d, 'sawtooth', 220 + Math.random() * 60, t, 0.07, { f1: 120, gain: 0.07 }); },
  disint: (a, d, t) => { a.osc(d, 'sawtooth', 2600, t, 0.35, { f1: 90, gain: 0.2 }); a.osc(d, 'sine', 180, t, 0.4, { f1: 40, gain: 0.35 }); a.noise(d, t, 0.25, { type: 'highpass', f0: 1500, f1: 6000, gain: 0.12 }); },
  hammer: (a, d, t) => { a.osc(d, 'sine', 90, t, 0.55, { f1: 28, gain: 0.55 }); a.osc(d, 'triangle', 400, t, 0.2, { f1: 60, gain: 0.2 }); a.noise(d, t, 0.45, { type: 'lowpass', f0: 1400, f1: 80, gain: 0.4 }); },
  lobber: (a, d, t) => { a.osc(d, 'sine', 160, t, 0.22, { f1: 520, gain: 0.3 }); a.osc(d, 'square', 90, t, 0.12, { f1: 220, gain: 0.12 }); a.noise(d, t, 0.2, { type: 'bandpass', f0: 600, f1: 1800, q: 2, gain: 0.18 }); },
  plasma: (a, d, t) => { a.osc(d, 'square', 900, t, 0.12, { f1: 200, gain: 0.12 }); a.osc(d, 'sine', 1700, t, 0.08, { f1: 500, gain: 0.15 }); },
  laser: (a, d, t, o) => { const p = o.pitch || 1; a.osc(d, 'sawtooth', 1400 * p, t, 0.16, { f1: 160 * p, gain: 0.12 }); },
  portal: (a, d, t) => {
    a.noise(d, t, 0.7, { type: 'bandpass', f0: 300, f1: 2600, q: 3, gain: 0.35, attack: 0.08 });
    const o = a.osc(d, 'sine', 160, t, 0.7, { f1: 900, gain: 0.22, attack: 0.05 });
    const lfo = a.ctx.createOscillator(); const lg = a.ctx.createGain(); lfo.frequency.value = 18; lg.gain.value = 60; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.75);
    a.osc(d, 'triangle', 660, t + 0.05, 0.5, { f1: 220, gain: 0.08 });
  },
  meeseeks: (a, d, t) => { [659, 831, 988, 1319].forEach((f, i) => { a.osc(d, 'sine', f, t + i * 0.09, 0.9, { gain: 0.18 }); a.osc(d, 'sine', f * 2.01, t + i * 0.09, 0.5, { gain: 0.05 }); }); },
  poof: (a, d, t) => { a.noise(d, t, 0.35, { type: 'lowpass', f0: 2400, f1: 300, gain: 0.3 }); a.osc(d, 'sine', 700, t, 0.15, { f1: 1500, gain: 0.08 }); },
  shatter: (a, d, t, o) => {
    a.noise(d, t, 0.25, { type: 'highpass', f0: 3000, gain: 0.3 });
    a.noise(d, t, 0.35, { type: 'lowpass', f0: o.type === 'crystal' ? 3000 : 900, f1: 150, gain: 0.35 });
    for (let i = 0; i < (o.type === 'crystal' ? 8 : 4); i++) a.osc(d, 'sine', 2000 + Math.random() * 3500, t + Math.random() * 0.25, 0.25, { gain: 0.06 });
  },
  explosion: (a, d, t) => { a.noise(d, t, 0.9, { type: 'lowpass', f0: 2000, f1: 120, gain: 0.55 }); a.osc(d, 'sine', 110, t, 0.6, { f1: 35, gain: 0.5 }); },
  neutrino: (a, d, t) => {
    a.noise(d, t, 1.8, { type: 'lowpass', f0: 3000, f1: 60, gain: 0.7 }); a.osc(d, 'sine', 90, t, 1.4, { f1: 22, gain: 0.7 });
    a.osc(d, 'sawtooth', 1800, t, 1.0, { f1: 80, gain: 0.08 }); a.noise(d, t + 0.1, 1.2, { type: 'bandpass', f0: 6000, f1: 800, q: 2, gain: 0.15 });
  },
  beep: (a, d, t, o) => a.osc(d, 'sine', 1700 * (o.pitch || 1), t, 0.07, { gain: 0.2 }),
  hit: (a, d, t) => { a.noise(d, t, 0.07, { type: 'bandpass', f0: 900, q: 2, gain: 0.35 }); a.osc(d, 'sine', 220, t, 0.09, { f1: 80, gain: 0.2 }); },
  hurt: (a, d, t) => { a.osc(d, 'sawtooth', 320, t, 0.22, { f1: 110, gain: 0.2 }); a.noise(d, t, 0.1, { type: 'lowpass', f0: 800, gain: 0.2 }); },
  enemyDie: (a, d, t) => { a.noise(d, t, 0.35, { type: 'lowpass', f0: 1200, f1: 180, gain: 0.35 }); a.osc(d, 'sine', 420, t, 0.32, { f1: 60, gain: 0.22 }); },
  whip: (a, d, t) => { a.noise(d, t, 0.16, { type: 'highpass', f0: 900, f1: 6000, gain: 0.3 }); a.osc(d, 'square', 2400, t + 0.11, 0.03, { gain: 0.12 }); },
  claws: (a, d, t) => { a.noise(d, t, 0.1, { type: 'highpass', f0: 3000, f1: 8000, gain: 0.25 }); a.osc(d, 'sawtooth', 2000, t, 0.12, { f1: 3500, gain: 0.05 }); },
  snake: (a, d, t) => { a.noise(d, t, 0.3, { type: 'highpass', f0: 5000, gain: 0.18, attack: 0.03 }); a.osc(d, 'triangle', 300, t, 0.1, { f1: 500, gain: 0.08 }); },
  freeze: (a, d, t) => { for (let i = 0; i < 5; i++) a.osc(d, 'sine', 1800 + Math.random() * 1600, t + i * 0.02, 0.35, { gain: 0.05 }); a.noise(d, t, 0.15, { type: 'highpass', f0: 6000, gain: 0.08 }); },
  shrink: (a, d, t) => { const o = a.osc(d, 'sine', 1300, t, 0.4, { f1: 180, gain: 0.15 }); const l = a.ctx.createOscillator(), g = a.ctx.createGain(); l.frequency.value = 22; g.gain.value = 80; l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 0.45); },
  throw: (a, d, t) => a.noise(d, t, 0.18, { type: 'bandpass', f0: 400, f1: 1400, q: 2, gain: 0.25 }),
  beamBoss: (a, d, t) => { a.osc(d, 'sawtooth', 70, t, 1.6, { f1: 240, gain: 0.25, attack: 0.1 }); a.noise(d, t, 1.6, { type: 'bandpass', f0: 600, q: 4, gain: 0.15, attack: 0.1 }); },
  jump: (a, d, t) => a.osc(d, 'sine', 280, t, 0.12, { f1: 620, gain: 0.1 }),
  land: (a, d, t) => a.noise(d, t, 0.1, { type: 'lowpass', f0: 500, gain: 0.25 }),
  dodge: (a, d, t) => a.noise(d, t, 0.22, { type: 'bandpass', f0: 500, f1: 2000, q: 1.5, gain: 0.25 }),
  swap: (a, d, t) => { a.osc(d, 'square', 1200, t, 0.03, { gain: 0.08 }); a.osc(d, 'square', 800, t + 0.04, 0.03, { gain: 0.08 }); },
  coin: (a, d, t) => { a.osc(d, 'square', 988, t, 0.07, { gain: 0.07 }); a.osc(d, 'square', 1319, t + 0.07, 0.18, { gain: 0.07 }); },
  pickup: (a, d, t) => [523, 659, 784, 1047].forEach((f, i) => a.osc(d, 'triangle', f, t + i * 0.05, 0.18, { gain: 0.12 })),
  heal: (a, d, t) => [392, 523, 659].forEach((f, i) => a.osc(d, 'sine', f, t + i * 0.06, 0.3, { gain: 0.12 })),
  chest: (a, d, t) => { [523, 659, 784, 1047, 1319].forEach((f, i) => a.osc(d, 'triangle', f, t + i * 0.06, 0.35, { gain: 0.12 })); a.noise(d, t, 0.6, { type: 'highpass', f0: 7000, gain: 0.08 }); },
  turret: (a, d, t) => { for (let i = 0; i < 3; i++) a.osc(d, 'square', 300 + i * 150, t + i * 0.08, 0.05, { gain: 0.1 }); a.osc(d, 'sine', 400, t + 0.25, 0.3, { f1: 1200, gain: 0.12 }); },
  flask: (a, d, t) => { const o = a.osc(d, 'sine', 180, t, 0.45, { gain: 0.2 }); const l = a.ctx.createOscillator(), g = a.ctx.createGain(); l.frequency.value = 11; g.gain.value = 40; l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 0.5); a.osc(d, 'sawtooth', 95, t + 0.5, 0.4, { f1: 65, gain: 0.25 }); },
  car: (a, d, t) => { a.osc(d, 'sawtooth', 400, t, 0.35, { gain: 0.12 }); a.osc(d, 'sawtooth', 504, t, 0.35, { gain: 0.12 }); a.noise(d, t + 0.3, 0.6, { type: 'lowpass', f0: 300, gain: 0.2 }); },
  decoy: (a, d, t) => { a.osc(d, 'sine', 400, t, 0.15, { f1: 900, gain: 0.15 }); a.noise(d, t, 0.2, { type: 'lowpass', f0: 1500, gain: 0.15 }); },
  grapple: (a, d, t) => a.osc(d, 'sawtooth', 300, t, 0.22, { f1: 1600, gain: 0.1 }),
  gust: (a, d, t) => a.noise(d, t, 0.6, { type: 'bandpass', f0: 300, f1: 1800, q: 1, gain: 0.4, attack: 0.05 }),
  launch: (a, d, t) => { a.noise(d, t, 0.35, { type: 'bandpass', f0: 400, f1: 2400, gain: 0.3 }); a.osc(d, 'sine', 300, t, 0.3, { f1: 900, gain: 0.12 }); },
  squanch: (a, d, t) => { a.osc(d, 'sawtooth', 110, t, 0.8, { f1: 70, gain: 0.25, attack: 0.05 }); a.osc(d, 'sawtooth', 167, t, 0.8, { f1: 100, gain: 0.15, attack: 0.05 }); a.noise(d, t, 0.8, { type: 'lowpass', f0: 600, f1: 200, gain: 0.3, attack: 0.05 }); },
  slam: (a, d, t) => { a.osc(d, 'sine', 130, t, 0.4, { f1: 38, gain: 0.45 }); a.noise(d, t, 0.35, { type: 'lowpass', f0: 900, f1: 120, gain: 0.35 }); },
  taunt: (a, d, t) => { a.osc(d, 'triangle', 420, t, 0.32, { f1: 620, gain: 0.2, curve: 'lin' }); a.osc(d, 'triangle', 760, t + 0.32, 0.35, { f1: 1250, gain: 0.2, curve: 'lin' }); },
  downed: (a, d, t) => a.osc(d, 'sawtooth', 420, t, 1.0, { f1: 70, gain: 0.18 }),
  revive: (a, d, t) => [392, 494, 587, 784].forEach((f, i) => a.osc(d, 'triangle', f, t + i * 0.08, 0.35, { gain: 0.14 })),
  roar: (a, d, t, o) => { a.osc(d, 'sawtooth', 70, t, 1.3, { f1: 45, gain: 0.35 * (o.vol || 1), attack: 0.1 }); a.osc(d, 'sawtooth', 93, t, 1.3, { f1: 60, gain: 0.2, attack: 0.1 }); a.noise(d, t, 1.3, { type: 'lowpass', f0: 500, f1: 150, gain: 0.35, attack: 0.1 }); },
  alarm: (a, d, t) => { for (let i = 0; i < 4; i++) a.osc(d, 'square', i % 2 ? 620 : 820, t + i * 0.16, 0.14, { gain: 0.08 }); },
  burst: (a, d, t) => { a.noise(d, t, 0.2, { type: 'bandpass', f0: 1200, q: 2, gain: 0.25 }); a.osc(d, 'sine', 500, t, 0.2, { f1: 150, gain: 0.12 }); },
  beat: (a, d, t, o) => {
    a.osc(d, 'sine', 160, t, 0.28, { f1: 45, gain: 0.7 });
    if (o.accent) { a.noise(d, t, 0.18, { type: 'bandpass', f0: 1900, q: 1.2, gain: 0.35 }); a.osc(d, 'triangle', 220, t, 0.18, { gain: 0.15 }); }
    a.noise(d, t + 0.27, 0.05, { type: 'highpass', f0: 8000, gain: 0.12 });
  },
  keycard: (a, d, t) => { [523, 784, 1047, 1568].forEach((f, i) => a.osc(d, 'sine', f, t + i * 0.1, 0.9, { gain: 0.14 })); a.noise(d, t, 1, { type: 'highpass', f0: 8000, gain: 0.05 }); },
  victory: (a, d, t) => { [[523, 659, 784], [587, 740, 880], [659, 831, 988], [784, 988, 1175]].forEach((ch, i) => ch.forEach((f) => a.osc(d, 'triangle', f, t + i * 0.22, 0.6, { gain: 0.09 }))); },
  phoenix: (a, d, t) => { a.osc(d, 'sine', 110, t, 2.0, { f1: 880, gain: 0.2, attack: 0.4 }); a.noise(d, t + 1.6, 0.4, { type: 'highpass', f0: 3000, gain: 0.25 }); a.osc(d, 'square', 1760, t + 1.7, 0.3, { f1: 440, gain: 0.08 }); },
  uiMove: (a, d, t) => a.osc(d, 'sine', 660, t, 0.04, { gain: 0.06 }),
  uiSelect: (a, d, t) => { a.osc(d, 'sine', 880, t, 0.06, { gain: 0.08 }); a.osc(d, 'sine', 1320, t + 0.05, 0.1, { gain: 0.08 }); },
  uiBack: (a, d, t) => a.osc(d, 'sine', 520, t, 0.1, { f1: 330, gain: 0.08 }),
  timecrystal: (a, d, t) => { [1568, 1319, 1047, 784, 523].forEach((f, i) => a.osc(d, 'sine', f, t + i * 0.07, 1.4, { gain: 0.09 })); a.osc(d, 'sine', 80, t, 1.5, { f1: 40, gain: 0.2 }); },
  plumbus: (a, d, t) => { const o = a.osc(d, 'sine', 220, t, 0.5, { f1: 520, gain: 0.2, curve: 'lin' }); const l = a.ctx.createOscillator(), g = a.ctx.createGain(); l.frequency.value = 9; g.gain.value = 60; l.connect(g); g.connect(o.frequency); l.start(t); l.stop(t + 0.55); },
  crit: (a, d, t) => a.osc(d, 'triangle', 2200, t, 0.12, { gain: 0.08 }),
};

/** Procedural background music sequencer (bass, arpeggio, pad, drums). */
export class Music {
  constructor(audio) {
    this.audio = audio; this.track = null; this.intensity = 1; this.step = 0; this.nextT = 0; this.timer = null; this.rhythm = false;
    this.rng = makeRng(7);
  }
  setTrack(spec, intensity = 1) {
    this.track = { root: spec.root ?? 45, mode: MODES[spec.mode] || MODES.minor, bpm: spec.bpm ?? 100 };
    this.intensity = intensity;
    this.prog = [0, 5, 3, 4].map((d) => d);
    if (!this.timer && this.audio.ctx) this.start();
  }
  setIntensity(i) { this.intensity = i; }
  setBossRhythm(on) { this.rhythm = on; }
  start() {
    if (this.timer || !this.audio.ctx) return;
    this.nextT = this.audio.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 40);
  }
  stop() { clearInterval(this.timer); this.timer = null; }
  schedule() {
    const a = this.audio, c = a.ctx;
    if (!c || !this.track || c.state !== 'running') return;
    const bpm = this.track.bpm * (this.intensity >= 2 ? 1.12 : 1);
    const sixteenth = 60 / bpm / 4;
    while (this.nextT < c.currentTime + 0.15) {
      this.note(this.step, this.nextT, sixteenth);
      this.nextT += sixteenth; this.step++;
    }
  }
  deg(d, oct = 0) { const m = this.track.mode; const n = ((d % 7) + 7) % 7; return this.track.root + m[n] + 12 * (Math.floor(d / 7) + oct); }
  note(step, t, s) {
    const a = this.audio, d = a.musicBus;
    const bar = Math.floor(step / 16) % 4, beat = step % 16;
    const chord = this.prog[bar];
    const I = this.intensity;
    if (this.rhythm) { if (beat % 4 === 0) a.osc(d, 'triangle', mtof(this.deg(chord, 0)), t, s * 3, { gain: 0.12 }); return; }
    // drums
    if (I >= 1) {
      if (beat % 8 === 0 || (I >= 2 && beat % 4 === 0)) a.osc(d, 'sine', 140, t, 0.22, { f1: 42, gain: 0.35 });
      if (beat % 8 === 4) a.noise(d, t, 0.12, { type: 'bandpass', f0: 1800, q: 1, gain: 0.12 });
      if (beat % 2 === 0) a.noise(d, t, 0.03, { type: 'highpass', f0: 8000, gain: I >= 2 ? 0.05 : 0.03 });
    }
    // bass
    if (beat % 4 === 0 || (I >= 2 && beat % 4 === 2)) a.osc(d, 'sawtooth', mtof(this.deg(chord, -2) + (beat === 12 ? 7 : 0)), t, s * 1.8, { gain: 0.07 });
    // arpeggio
    if (I >= 1 && beat % 2 === 0) {
      const pat = [0, 2, 4, 2, 7, 4, 2, 4];
      a.osc(d, 'square', mtof(this.deg(chord + pat[(beat / 2) % 8], 1)), t, s * 1.4, { gain: 0.022 });
    }
    // pad
    if (beat === 0) for (const k of [0, 2, 4]) a.osc(d, 'triangle', mtof(this.deg(chord + k, 0)), t, s * 15, { gain: 0.03, attack: 0.3 });
    // lead sparkle
    if (I >= 1 && beat === 10 && this.rng() < 0.5) a.osc(d, 'sine', mtof(this.deg(chord + Math.floor(this.rng() * 5) + 7, 1)), t, s * 4, { gain: 0.03 });
  }
}

/* ============================================================================
 * 2. STORY CAMPAIGN + QUEST TRACKER
 * ========================================================================= */
export const STORY = [
  { id: 'ch1', title: 'Chapter 1 — The Outpost', dim: 'gazorpazorp', boss: 'tammy', keycard: 'Red Citadel Keycard',
    intro: 'Evil Morty has locked the Citadel behind four keycards. The first is stashed in a Federation outpost, guarded by Tammy and Phoenixperson. Start there.' },
  { id: 'ch2', title: 'Chapter 2 — The Price of a Deal', dim: 'cronenberg', boss: 'devil', keycard: 'Orange Citadel Keycard',
    intro: 'The Cronenberg Wasteland is what is left after one very bad experiment. Mr. Needful has set up shop in the ruins, and the second keycard is the price of a "free" item.' },
  { id: 'ch3', title: 'Chapter 3 — The Talent Show', dim: 'froopy', boss: 'cromulon', keycard: 'Blue Citadel Keycard',
    intro: 'A giant floating head has appeared over Froopyland and demands a show. The third keycard is the prize — impress it, or get disqualified.' },
  { id: 'ch4', title: 'Chapter 4 — Power Struggle', dim: 'gear', boss: 'zeep', keycard: 'Gold Citadel Keycard',
    intro: 'A stolen battery powers all of Gear World. Zeep Xanflorp traded the last keycard for it and now wants it back. Tough.' },
  { id: 'ch5', title: 'Finale — Infiltrate the Citadel', dim: 'citadel', boss: 'evilmorty', cells: ['birdperson', 'squanchy', 'poopybutthole'], requires: 4,
    intro: 'All four keycards. The Citadel doors are open. Rescue Birdperson, Squanchy and Mr. Poopybutthole, then stop Evil Morty.' },
];

/** Repeatable side bounties: unlocked by player level, each a fixed dimension + boss with big rewards. */
export const BOUNTIES = [
  { id: 'b1', title: 'Scrap Collector', dim: 'gear', boss: 'zeep', minLevel: 3, schmeckles: 220, seeds: 0, intro: 'A junk dealer on Gear World will pay well if you clear out the battery thieves.' },
  { id: 'b2', title: 'Wasteland Cleanup', dim: 'apocalypse', boss: 'devil', minLevel: 6, schmeckles: 320, seeds: 1, intro: 'Mr. Needful is selling cursed junk in the ruins of Earth. Shut down his shop.' },
  { id: 'b3', title: 'Federation Raid', dim: 'gazorpazorp', boss: 'federation2', minLevel: 9, schmeckles: 450, seeds: 1, intro: 'The Federation sent an elite squad to take back their outpost. Welcome them.' },
  { id: 'b4', title: 'Flesh Garden', dim: 'cronenberg', boss: 'needful2', minLevel: 12, schmeckles: 600, seeds: 1, intro: 'Mr. Needful has come back, unbound and hungry. The Cronenbergs are his new customers.' },
  { id: 'b5', title: 'Candy Meltdown', dim: 'froopy', boss: 'encore', minLevel: 15, schmeckles: 800, seeds: 2, intro: 'The giant head is back for an encore and Froopyland is falling apart.' },
  { id: 'b6', title: 'Overclocked', dim: 'gear', boss: 'megazeep', minLevel: 18, schmeckles: 1000, seeds: 2, intro: 'Zeep rebuilt his mech with stolen Citadel parts. Take it apart again.' },
  { id: 'b7', title: 'Citadel Sweep', dim: 'citadel', boss: 'federation2', minLevel: 22, schmeckles: 1300, seeds: 2, intro: 'A rogue Federation unit has taken over a Citadel wing. Clear it out.' },
  { id: 'b8', title: 'The Final Encore', dim: 'froopy', boss: 'megazeep', minLevel: 26, schmeckles: 1800, seeds: 3, intro: 'Everyone you beat has teamed up in one dimension. Make it your last bounty.' },
];

export class QuestManager {
  constructor(game) { this.game = game; }
  get progress() { return this.game.save.data.story; }
  currentChapterIndex() { return Math.min(this.progress.chapter, STORY.length - 1); }
  chapter(i = this.currentChapterIndex()) { return STORY[i]; }
  isComplete() { return !!this.progress.complete; }
  /** Builds the tracker: title + objective lines (done flags). */
  tracker() {
    const g = this.game, run = g.run, prog = this.progress;
    if (!run.active) {
      if (prog.complete) return { title: 'Multiverse Saved!', lines: [{ text: 'Story complete — Endless runs await', done: true }, { text: `Keycards ${prog.keycards.length}/4`, done: true }] };
      const ch = this.chapter();
      return { title: ch.title, lines: [{ text: 'Use the Portal Console in the Garage', done: false }, { text: `Citadel Keycards: ${prog.keycards.length}/4`, done: prog.keycards.length >= 4 }, { text: `Allies rescued: ${prog.rescued.length}/3`, done: prog.rescued.length >= 3 }] };
    }
    const w = g.world;
    const camps = w.camps || [];
    const cleared = camps.filter((c) => c.state === 'cleared').length;
    const lines = [{ text: `Clear enemy camps (${cleared}/${camps.length})`, done: cleared >= camps.length }];
    if (w.cells.length) lines.push({ text: `Free captured allies (${w.cells.filter((c) => c.freed).length}/${w.cells.length})`, done: w.cells.every((c) => c.freed) });
    const bossName = BOSS_TYPES[run.bossType]?.name || 'Dimension Boss';
    lines.push({ text: `Defeat ${bossName}`, done: run.bossDefeated });
    if (run.mode === 'bounty') {
      lines.push({ text: 'Return through the exit portal', done: false });
      return { title: `Bounty — ${run.bounty.title}`, lines };
    }
    if (run.mode === 'story') {
      const ch = STORY[run.chapter];
      if (ch.keycard) lines.push({ text: `Collect the ${ch.keycard}`, done: run.keycardCollected });
      else lines.push({ text: 'Stop the Evil Morty takeover', done: run.bossDefeated });
      return { title: ch.title, lines };
    }
    lines.push({ text: 'Charge the Portal Gun & go deeper', done: run.bossDefeated });
    return { title: `Endless Run — Depth ${run.depth} · ${w.dim.name}`, lines };
  }
  /** Story flags updated when a run objective completes. */
  onBossDefeated(run) {
    const prog = this.progress;
    if (run.mode !== 'story') return;
    const ch = STORY[run.chapter];
    if (ch.keycard && !prog.keycards.includes(ch.id)) { prog.keycards.push(ch.id); }
    if (run.chapter === STORY.length - 1) prog.complete = true;
    prog.chapter = Math.max(prog.chapter, Math.min(STORY.length - 1, run.chapter + 1));
    if (prog.complete) prog.chapter = STORY.length - 1;
    this.game.save.save();
  }
  onAllyRescued(id) {
    const prog = this.progress;
    if (!prog.rescued.includes(id)) prog.rescued.push(id);
    this.game.save.data.unlocked[id] = true;
    this.game.save.save();
  }
  canStartChapter(i) {
    const ch = STORY[i];
    if (!ch) return false;
    if (ch.requires && this.progress.keycards.length < ch.requires) return false;
    return i <= this.progress.chapter;
  }
}

/* ============================================================================
 * 3. ROGUELIKE RUN MANAGER (story chapters + endless portal runs)
 * ========================================================================= */
export class RunManager {
  constructor(game) { this.game = game; this.reset(); }
  get bounty() { return this.mode === 'bounty' ? BOUNTIES[this.chapter] : null; }
  reset() {
    this.active = false; this.mode = 'story'; this.depth = 1; this.chapter = 0; this.dimId = null; this.seed = 1; this.bossType = null;
    this.backpack = []; this.bossDefeated = false; this.keycardCollected = false; this.lastDims = [];
    this.stats = { kills: 0, schmeckles: 0, parts: 0, megaSeeds: 0, chests: 0, props: 0, startedAt: 0 };
  }
  start(mode, chapter = 0) {
    this.reset();
    this.active = true; this.mode = mode; this.chapter = chapter; this.stats.startedAt = performance.now();
    return this.rollDimension();
  }
  rollDimension(forceDim = null) {
    const rng = makeRng((Date.now() ^ (this.depth * 7919)) >>> 0);
    this.seed = Math.floor(rng() * 1e9);
    if (forceDim) this.dimId = forceDim;
    else if (this.mode === 'story') this.dimId = STORY[this.chapter].dim;
    else if (this.mode === 'bounty') this.dimId = BOUNTIES[this.chapter].dim;
    else {
      const pool = DIMENSION_IDS.filter((d) => !this.lastDims.includes(d));
      this.dimId = pool[Math.floor(rng() * pool.length)] || 'cronenberg';
    }
    this.lastDims = [this.dimId, ...this.lastDims].slice(0, 2);
    const dimBoss = DIMENSIONS[this.dimId].boss;
    if (this.mode === 'story') this.bossType = STORY[this.chapter].boss;
    else if (this.mode === 'bounty') this.bossType = BOUNTIES[this.chapter].boss;
    else {
      const pool = BOSS_IDS.filter((b) => (b !== 'evilmorty' || this.depth >= 5) && this.depth >= (BOSS_TYPES[b].minDepth || 0));
      this.bossType = dimBoss && rng() < 0.7 ? dimBoss : pool[Math.floor(rng() * pool.length)];
    }
    this.bossDefeated = false; this.keycardCollected = false;
    return this.spec();
  }
  spec() {
    const ch = this.mode === 'story' ? STORY[this.chapter] : null;
    return { dimId: this.dimId, seed: this.seed, depth: this.depth, mode: this.mode, chapter: this.chapter, bossType: this.bossType, cells: ch?.cells || null };
  }
  applySpec(s) {
    this.active = true; this.mode = s.mode; this.depth = s.depth; this.chapter = s.chapter; this.dimId = s.dimId; this.seed = s.seed; this.bossType = s.bossType;
    this.bossDefeated = false; this.keycardCollected = false;
  }
  advance() { this.depth++; return this.rollDimension(); }
  difficulty(partySize = 1) {
    const d = this.active ? this.depth : 1;
    // gentle on-ramp: the first chapter is easy and each one after ramps up; endless mode starts mild and grows with depth
    const chapterBoost = this.mode === 'story' ? this.chapter * 0.2 : this.mode === 'bounty' ? BOUNTIES[this.chapter].minLevel * 0.045 : 0;
    const ease = this.mode === 'story' ? [0.7, 0.85, 0.95, 1.05, 1.15][Math.min(4, this.chapter)] : this.mode === 'bounty' ? 0.95 : Math.min(1, 0.8 + (d - 1) * 0.07);
    return { hp: ease * (1 + (d - 1) * 0.16 + chapterBoost) * (1 + (partySize - 1) * 0.45), dmg: Math.min(1, ease + 0.1) * (1 + (d - 1) * 0.1 + chapterBoost * 0.5) };
  }
}

/* ============================================================================
 * 4. CO-OP NETWORKING
 *    Transports: BroadcastChannel (same device / multi-tab), WebSocket relay
 *    (server/relay.js) and optional WebRTC data channels (P2P) negotiated
 *    through the signalling transport, falling back to relay delivery.
 * ========================================================================= */
class LocalTransport {
  constructor(room, id, onMsg) {
    this.id = id; this.bc = new BroadcastChannel('rrom-coop-' + room);
    this.bc.onmessage = (e) => { const m = e.data; if (!m || m.from === id || (m.to && m.to !== id)) return; onMsg(m); };
  }
  open() { return Promise.resolve(); }
  send(m) { this.bc.postMessage(m); }
  close() { this.bc.close(); }
}
class WSTransport {
  constructor(url, room, id, onMsg, onClose) { Object.assign(this, { url, room, id, onMsg, onClose }); }
  open() {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { reject(e); return; }
      this.ws = ws;
      const timer = setTimeout(() => { reject(new Error('WebSocket timeout')); try { ws.close(); } catch (e) { /* ignore */ } }, 6000);
      ws.onopen = () => { clearTimeout(timer); ws.send(JSON.stringify({ type: 'join', room: this.room, from: this.id })); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('WebSocket error')); };
      ws.onclose = () => this.onClose && this.onClose();
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } if (m.from === this.id || (m.to && m.to !== this.id)) return; this.onMsg(m); };
    });
  }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close() { this.onClose = null; try { this.ws && this.ws.close(); } catch (e) { /* ignore */ } }
}

export class CoopNetwork {
  constructor() {
    this.id = 'u' + Math.random().toString(36).slice(2, 10);
    this.peers = new Map(); this.handlers = new Map(); this.connected = false; this.transport = null;
    this.joinedAt = 0; this.room = ''; this.name = 'Player'; this.useRTC = true; this.hbTimer = null; this.mode = 'local';
    this.iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
  }
  on(type, fn) { this.handlers.set(type, fn); }
  emit(type, data, from) { const h = this.handlers.get(type); if (h) h(data, from); const any = this.handlers.get('*'); if (any) any(type, data, from); }
  async connect({ mode = 'local', url = '', room = 'garage', name = 'Player', rtc = true, transport = null }) {
    this.disconnect();
    this.mode = mode; this.room = room; this.name = name; this.useRTC = rtc && mode !== 'peer' && typeof RTCPeerConnection !== 'undefined'; this.joinedAt = Date.now();
    const onMsg = (m) => this.receive(m, 'relay');
    this.transport = mode === 'peer' ? transport(this.id, onMsg) : mode === 'websocket'
      ? new WSTransport(url, room, this.id, onMsg, () => { if (this.connected) { this.disconnect(); this.emit('closed', {}); } })
      : new LocalTransport(room, this.id, onMsg);
    await this.transport.open();
    this.connected = true;
    this.raw({ type: 'hello', data: { name, joinedAt: this.joinedAt } });
    this.hbTimer = setInterval(() => this.heartbeat(), 1500);
  }
  disconnect() {
    if (!this.connected && !this.transport) return;
    if (this.connected) this.raw({ type: 'bye', data: {} });
    clearInterval(this.hbTimer); this.hbTimer = null;
    for (const p of this.peers.values()) this.closePeer(p);
    this.peers.clear();
    if (this.transport) this.transport.close();
    this.transport = null; this.connected = false;
  }
  closePeer(p) { try { p.dc && p.dc.close(); p.pc && p.pc.close(); } catch (e) { /* ignore */ } }
  raw(m) { m.from = this.id; if (this.transport) this.transport.send(m); }
  send(type, data, to = null) {
    if (!this.connected) return;
    const m = { type, data, from: this.id };
    if (to) {
      const p = this.peers.get(to);
      if (p && p.dc && p.dc.readyState === 'open') { p.dc.send(JSON.stringify(m)); return; }
      m.to = to; this.transport.send(m); return;
    }
    let s = null;
    for (const [pid, p] of this.peers) {
      if (p.dc && p.dc.readyState === 'open') { s ||= JSON.stringify(m); p.dc.send(s); }
      else this.transport.send({ ...m, to: pid });
    }
  }
  get isHost() {
    let best = { id: this.id, t: this.joinedAt };
    for (const [id, p] of this.peers) if (p.joinedAt < best.t || (p.joinedAt === best.t && id < best.id)) best = { id, t: p.joinedAt };
    return best.id === this.id;
  }
  get hostId() {
    let best = { id: this.id, t: this.joinedAt };
    for (const [id, p] of this.peers) if (p.joinedAt < best.t || (p.joinedAt === best.t && id < best.id)) best = { id, t: p.joinedAt };
    return best.id;
  }
  heartbeat() {
    this.raw({ type: 'hb', data: { name: this.name, joinedAt: this.joinedAt } });
    const now = Date.now();
    for (const [id, p] of this.peers) if (now - p.lastSeen > 7000) { this.closePeer(p); this.peers.delete(id); this.emit('leave', { id }, id); }
  }
  addPeer(id, d) {
    let p = this.peers.get(id);
    const isNew = !p;
    if (!p) { p = { id, name: d.name || 'Player', joinedAt: d.joinedAt || Date.now(), lastSeen: Date.now(), pc: null, dc: null }; this.peers.set(id, p); }
    p.lastSeen = Date.now(); if (d.name) p.name = d.name; if (d.joinedAt) p.joinedAt = d.joinedAt;
    if (isNew) {
      this.emit('join', { id, name: p.name }, id);
      if (this.useRTC && this.id < id) this.startRTC(p);
    }
    return p;
  }
  receive(m, via) {
    const from = m.from;
    if (!from || from === this.id) return;
    const p = this.peers.get(from);
    if (p) p.lastSeen = Date.now();
    switch (m.type) {
      case 'hello': this.addPeer(from, m.data); this.raw({ type: 'hb', data: { name: this.name, joinedAt: this.joinedAt }, to: from }); return;
      case 'hb': this.addPeer(from, m.data); return;
      case 'bye': if (p) { this.closePeer(p); this.peers.delete(from); this.emit('leave', { id: from }, from); } return;
      case 'rtc': this.onRTC(from, m.data); return;
    }
    if (!p) this.addPeer(from, {});
    this.emit(m.type, m.data, from);
  }
  /* ---- WebRTC P2P upgrade ---- */
  makePC(p) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    pc.onicecandidate = (e) => { if (e.candidate) this.raw({ type: 'rtc', to: p.id, data: { cand: e.candidate.toJSON() } }); };
    pc.ondatachannel = (e) => this.bindDC(p, e.channel);
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { p.dc = null; } };
    p.pc = pc;
    return pc;
  }
  bindDC(p, dc) {
    dc.onopen = () => { p.dc = dc; this.emit('p2p', { id: p.id }, p.id); };
    dc.onclose = () => { if (p.dc === dc) p.dc = null; };
    dc.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } m.from = p.id; this.receive(m, 'p2p'); };
  }
  async startRTC(p) {
    try {
      const pc = this.makePC(p);
      this.bindDC(p, pc.createDataChannel('game'));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.raw({ type: 'rtc', to: p.id, data: { sdp: pc.localDescription.toJSON() } });
    } catch (e) { p.pc = null; }
  }
  async onRTC(from, d) {
    if (!this.useRTC) return;
    const p = this.peers.get(from) || this.addPeer(from, {});
    try {
      if (d.sdp) {
        if (d.sdp.type === 'offer') {
          const pc = p.pc || this.makePC(p);
          await pc.setRemoteDescription(d.sdp);
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          this.raw({ type: 'rtc', to: from, data: { sdp: pc.localDescription.toJSON() } });
          for (const c of p.pendingCands || []) await pc.addIceCandidate(c);
          p.pendingCands = [];
        } else if (p.pc) {
          await p.pc.setRemoteDescription(d.sdp);
          for (const c of p.pendingCands || []) await p.pc.addIceCandidate(c);
          p.pendingCands = [];
        }
      } else if (d.cand) {
        if (p.pc && p.pc.remoteDescription) await p.pc.addIceCandidate(d.cand);
        else (p.pendingCands ||= []).push(d.cand);
      }
    } catch (e) { /* WebRTC unavailable: relay delivery continues to work */ }
  }
  peerList() { return [...this.peers.values()].map((p) => ({ id: p.id, name: p.name, p2p: !!(p.dc && p.dc.readyState === 'open'), host: p.id === this.hostId })); }
}

/** Game-level co-op synchronisation (host-authoritative enemies). */
export class CoopSession {
  constructor(game) {
    this.game = game;
    this.net = new CoopNetwork();
    this.psT = 0; this.esT = 0; this.wasHost = true;
    const n = this.net;
    n.on('*', (type, data, from) => this.onMessage(type, data, from));
    n.on('join', (d) => this.onJoin(d));
    n.on('leave', (d) => this.onLeave(d));
    n.on('closed', () => { this.game.toast('Co-op connection closed', '#ff6a6a'); this.game.onCoopChanged(); });
    n.on('p2p', (d) => this.game.toast(`Peer-to-peer link established with ${this.net.peers.get(d.id)?.name || 'peer'}`, '#6cff4c'));
  }
  get active() { return this.net.connected && this.net.peers.size > 0; }
  get connected() { return this.net.connected; }
  get isHost() { return !this.net.connected || this.net.isHost; }
  async connect(opts) {
    await this.net.connect(opts);
    this.wasHost = true;
    this.game.toast(`Connected to room "${opts.room}" (${opts.mode === 'peer' ? 'party link' : opts.mode === 'websocket' ? 'WebSocket relay' : 'same-device channel'})`, '#6cff4c');
    this.game.onCoopChanged();
  }
  disconnect() { this.net.disconnect(); this.game.removeRemoteParty(); this.game.onCoopChanged(); }
  send(type, data, to = null) { if (this.active) this.net.send(type, data, to); }
  onJoin(d) {
    this.game.toast(`${d.name} joined the party`, '#6cff4c');
    this.game.audio.play('revive');
    if (this.isHost && this.game.run.active && this.game.world.kind === 'dimension') this.send('load', { spec: this.game.run.spec(), objectives: this.game.objectiveState() }, d.id);
    this.game.onCoopChanged();
  }
  onLeave(d) {
    this.game.toast(`${d.name || 'A player'} left the party`, '#ff9a6a');
    this.game.removeRemoteParty(d.id);
    if (!this.wasHost && this.isHost && this.game.world.kind === 'dimension') {
      this.game.toast('Host left — returning to the Garage', '#ff9a6a');
      this.game.returnToHub({ banked: false, reason: 'hostleft' });
    }
    this.game.onCoopChanged();
  }
  /** Rooms hold 4 players max: the latest joiners beyond that leave on their own. */
  checkRoomFull() {
    const net = this.net;
    if (net.peers.size < 4) return false;
    const order = [{ id: net.id, t: net.joinedAt }, ...[...net.peers.values()].map((p) => ({ id: p.id, t: p.joinedAt }))]
      .sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
    if (order.findIndex((o) => o.id === net.id) < 4) return false;
    this.disconnect();
    this.game.toast('That co-op room is full (4 players max). Try another room name.', '#ffb030');
    return true;
  }
  update(dt) {
    if (this.connected && this.checkRoomFull()) return;
    if (!this.active) { this.wasHost = true; return; }
    if (!this.isHost && this.wasHost) { this.wasHost = false; this.game.removeOwnBots(); }
    this.psT -= dt; this.esT -= dt;
    if (this.psT <= 0) { this.psT = 1 / 15; this.send('ps', { s: this.game.sceneKey(), l: this.game.ownedPartyStates() }); }
    if (this.isHost && this.esT <= 0 && this.game.world.kind === 'dimension') { this.esT = 0.1; this.send('es', this.game.enemies.snapshot()); }
  }
  onMessage(type, d, from) {
    const g = this.game;
    switch (type) {
      case 'ps': g.applyRemoteParty(from, d); break;
      case 'es': if (!this.isHost && g.world.kind === 'dimension') g.enemies.applySnapshot(d); break;
      case 'edmg': if (this.isHost) {
        const a = g.enemies.findActor(d.id);
        const src = g.party.find((p) => p.owner === from) || null;
        if (a) a.takeDamage(d.a, { freeze: d.fz, shrink: d.sh, poison: d.po, stun: d.st, knock: d.kn ? { x: d.kn[0], y: d.kn[1], z: d.kn[2] } : null, silent: true, source: src });
      } break;
      case 'pdmg': { const p = g.party.find((m) => m.netId === d.id && m.kind !== 'remote'); if (p) p.takeDamage(d.a, {}); break; }
      case 'revive': { const p = g.party.find((m) => m.netId === d.id && m.kind !== 'remote'); if (p && p.downed) p.revive(); break; }
      case 'ekill': if (!this.isHost) g.enemies.remoteKill(d); break;
      case 'shot': if (g.sceneKey() === d.sk || !d.sk) g.combat.cosmeticShot(d); break;
      case 'fx': g.remoteFx(d); break;
      case 'tele': case 'wave': case 'sweep': if (!this.isHost) g.enemies.remoteHazard(type, d); break;
      case 'prop': if (g.world.kind === 'dimension' && g.run.seed === d.seed) { const p = g.world.propById(d.id); if (p && p.alive) g.world.breakProp(p, false); } break;
      case 'chest': if (g.run.seed === d.seed) { const c = g.world.chests[d.id]; if (c && !c.opened) g.openChest(c, true); } break;
      case 'load': if (!this.isHost) g.enterDimension(d.spec, { fromNet: true, objectives: d.objectives }); break;
      case 'hub': if (!this.isHost && g.world.kind !== 'hub') g.returnToHub({ banked: d.banked, reason: 'host', fromNet: true }); break;
      case 'obj': g.applyObjective(d); break;
      case 'bossdown': if (!this.isHost) g.onBossDefeated(g.enemies.boss, true); break;
      case 'say': g.say(d.t, { pos: new THREE.Vector3(...d.p), height: 2.2 }, d.c); break;
    }
  }
}
