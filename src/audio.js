// Relic Bonk 3D v2.5.0 — Adaptive Procedural Web Audio BGM Sequencer & Combat SFX

const SCALES = {
  title: [293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25, 587.33],   // D Dorian
  combat: [220.0, 233.08, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0],   // A Phrygian
  boss: [196.0, 207.65, 246.94, 261.63, 293.66, 311.13, 369.99, 392.0],    // G Phrygian Dominant
  secret: [349.23, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 698.46],  // F Lydian
  victory: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25], // C Major Pentatonic
};

const PATTERNS = {
  title: [0, 2, 4, 5, 4, 2, 3, 1],
  combat: [0, 0, 3, 2, 4, 3, 1, 0, 0, 4, 5, 4, 3, 2, 1, 0],
  boss: [0, 1, 0, 4, 3, 1, 0, 5, 4, 3, 2, 1, 0, 1, 4, 7],
  secret: [0, 4, 6, 4, 2, 5, 7, 5],
  victory: [0, 2, 4, 5, 7, 5, 4, 7],
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.muted = false;
    this.musicMuted = false;
    this.sfxVolume = 0.85;
    this.musicVolume = 0.42;
    this.lastPlayed = new Map();

    // Adaptive BGM lookahead scheduler state
    this.track = 'title';
    this.intensity = 0.2;
    this.floorIndex = 0;
    this._stepIdx = 0;
    this._nextNoteTime = 0;
    this._schedulerId = null;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._stopScheduler();
        else if (this.ctx && this.ctx.state === 'running' && !this.musicMuted && !this.muted) {
          this._startScheduler();
        }
      });
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this._syncGains();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this._startScheduler()).catch(() => {});
    } else {
      this._startScheduler();
    }
  }

  _syncGains() {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, t, 0.02);
    this.musicGain.gain.setTargetAtTime(this.muted || this.musicMuted ? 0 : this.musicVolume, t, 0.04);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._syncGains();
  }

  setMusicMuted(muted) {
    this.musicMuted = Boolean(muted);
    this._syncGains();
  }

  setSfxVolume(v) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(v) || 0));
    this._syncGains();
  }

  setMusicVolume(v) {
    this.musicVolume = Math.max(0, Math.min(1, Number(v) || 0));
    this._syncGains();
  }

  setMusicState(track, intensity = 0.3, floorIndex = 0) {
    if (SCALES[track] && this.track !== track) {
      this.track = track;
      this._stepIdx = 0;
    }
    this.intensity = Math.max(0, Math.min(1, intensity));
    this.floorIndex = Math.max(0, Math.min(7, floorIndex));
  }

  setBgmVolume(v) {
    this.setMusicVolume(v);
  }

  setBgmState(track, intensity = 0.3, floorIndex = 0) {
    this.setMusicState(track, intensity, floorIndex);
  }

  _startScheduler() {
    if (this._schedulerId || !this.ctx) return;
    this._nextNoteTime = this.ctx.currentTime + 0.06;
    this._schedulerId = setInterval(() => this._scheduleNotes(), 25);
  }

  _stopScheduler() {
    if (this._schedulerId) {
      clearInterval(this._schedulerId);
      this._schedulerId = null;
    }
  }

  _currentBpm() {
    if (this.track === 'title') return 92;
    if (this.track === 'secret') return 84;
    if (this.track === 'boss') return 152;
    if (this.track === 'victory') return 118;
    return 124 + this.floorIndex * 2;
  }

  _scheduleNotes() {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.musicMuted) return;
    const lookahead = 0.1;
    while (this._nextNoteTime < this.ctx.currentTime + lookahead) {
      this._playMusicStep(this._stepIdx, this._nextNoteTime);
      const stepDur = 60 / this._currentBpm() / 2; // 8th-note steps
      this._nextNoteTime += stepDur;
      this._stepIdx = (this._stepIdx + 1) % 16;
    }
  }

  _playMusicStep(step, t) {
    const scale = SCALES[this.track] || SCALES.combat;
    const pat = PATTERNS[this.track] || PATTERNS.combat;
    const note = scale[pat[step % pat.length] % scale.length];

    // Lead / Arp voice
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = this.track === 'secret' ? 'sine' : this.track === 'boss' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(note, t);
    const dur = this.track === 'secret' ? 0.42 : 0.18;
    const vol = this.track === 'boss' ? 0.09 : 0.075;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    // Sub-bass pulse on beats
    if (step % 4 === 0 || (this.track === 'boss' && step % 2 === 0)) {
      const bass = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(scale[0] * 0.5, t);
      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      bass.connect(bGain);
      bGain.connect(this.musicGain);
      bass.start(t);
      bass.stop(t + 0.3);
    }

    // Dynamic intensity percussion layer when hordes/boss intensify
    if (this.intensity > 0.48 && (this.track === 'combat' || this.track === 'boss') && step % 2 === 1) {
      const hat = this.ctx.createOscillator();
      const hGain = this.ctx.createGain();
      hat.type = 'square';
      hat.frequency.setValueAtTime(1400 + (step % 3) * 280, t);
      hGain.gain.setValueAtTime(0.0001, t);
      hGain.gain.linearRampToValueAtTime(0.022 * this.intensity, t + 0.004);
      hGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      hat.connect(hGain);
      hGain.connect(this.musicGain);
      hat.start(t);
      hat.stop(t + 0.05);
    }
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
    if (!this.ctx || !this.sfxGain) return;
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
    gain.connect(this.sfxGain);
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
    if (!this._canPlay('slash', 85)) return;
    this._tone(420, 130, 0.14, 'sawtooth', 0.08);
  }

  playComboFinisher() {
    if (!this._canPlay('finisher', 120)) return;
    this._tone(320, 88, 0.22, 'sawtooth', 0.16);
    this._tone(640, 210, 0.16, 'triangle', 0.12, 0.02);
  }

  playParry() {
    if (!this._canPlay('parry', 110)) return;
    this._tone(980, 1680, 0.18, 'sine', 0.18);
    this._tone(1480, 2240, 0.14, 'triangle', 0.12, 0.02);
  }

  playJustDodge() {
    if (!this._canPlay('dodge', 120)) return;
    this._tone(420, 960, 0.16, 'sine', 0.14);
    this._tone(1120, 1520, 0.12, 'triangle', 0.09, 0.03);
  }

  playOwlChime() {
    if (!this._canPlay('owl', 300)) return;
    // Mystical 3-note Owl Statue save chime
    const notes = [587.33, 440.0, 659.25];
    notes.forEach((n, idx) => this._tone(n, n * 0.995, 0.34, 'sine', 0.15, idx * 0.11));
  }

  playSecretPortal() {
    if (!this._canPlay('secret', 300)) return;
    const notes = [349.23, 493.88, 659.25, 880.0];
    notes.forEach((n, idx) => this._tone(n, n * 1.04, 0.28, 'triangle', 0.13, idx * 0.07));
  }

  playBossPhase() {
    if (!this._canPlay('bossphase', 400)) return;
    this._tone(150, 52, 0.48, 'sawtooth', 0.2);
    this._tone(310, 110, 0.36, 'square', 0.11, 0.08);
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
