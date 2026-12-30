// Relic Bonk 3D — Procedural Web Audio Synthesizer (zero external audio files)

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastPlayed = new Map();
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _canPlay(key, minGapMs = 45) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastPlayed.get(key) || 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  _tone(freqStart, freqEnd, duration, type = 'triangle', vol = 0.14, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  playBonk(isCrit = false) {
    if (!this._canPlay('bonk', 42)) return;
    const base = isCrit ? 260 : 185;
    this._tone(base, 68, 0.11, 'triangle', isCrit ? 0.18 : 0.12);
    if (isCrit) this._tone(740, 1180, 0.09, 'sine', 0.1, 0.015);
  }

  playSlash() {
    if (!this._canPlay('slash', 90)) return;
    this._tone(420, 130, 0.14, 'sawtooth', 0.08);
  }

  playLightning() {
    if (!this._canPlay('lightning', 100)) return;
    this._tone(1280, 220, 0.12, 'sawtooth', 0.07);
    this._tone(920, 160, 0.08, 'square', 0.05, 0.03);
  }

  playFireball() {
    if (!this._canPlay('fire', 110)) return;
    this._tone(210, 58, 0.22, 'sawtooth', 0.11);
  }

  playJump() {
    if (!this._canPlay('jump', 80)) return;
    this._tone(220, 480, 0.12, 'sine', 0.11);
  }

  playDash() {
    if (!this._canPlay('dash', 100)) return;
    this._tone(520, 190, 0.13, 'triangle', 0.1);
  }

  playSlam() {
    if (!this._canPlay('slam', 120)) return;
    this._tone(145, 36, 0.28, 'sawtooth', 0.2);
    this._tone(95, 32, 0.3, 'triangle', 0.18, 0.02);
  }

  playXP(combo = 0) {
    if (!this._canPlay('xp', 40)) return;
    const pitch = 520 + Math.min(combo, 18) * 28;
    this._tone(pitch, pitch * 1.25, 0.08, 'sine', 0.08);
  }

  playHurt() {
    if (!this._canPlay('hurt', 140)) return;
    this._tone(160, 62, 0.18, 'sawtooth', 0.16);
  }

  playLevelUp() {
    if (!this._canPlay('lvl', 250)) return;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => this._tone(n, n * 1.02, 0.22, 'triangle', 0.13, idx * 0.075));
  }

  playChest() {
    if (!this._canPlay('chest', 250)) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this._tone(n, n, 0.24, 'sine', 0.14, idx * 0.065));
  }

  playBossSpawn() {
    if (!this._canPlay('boss', 500)) return;
    this._tone(110, 55, 0.55, 'sawtooth', 0.18);
    this._tone(165, 82, 0.55, 'triangle', 0.14, 0.1);
  }
}
