// Relic Bonk 3D v2.5.0 — Polished HUD (Dirty-Flag Cached), Tactical Minimap,
// Relic Vault, Difficulty, Codex, Owl/Lore/Tabbed Pause Modals, Analytics & Touch UI

import * as THREE from 'three';
import {
  ARENA_RADIUS,
  HEROES,
  WEAPONS,
  TOMES,
  STAGES,
  BOSS_SPAWN_TIME,
  META_UPGRADES,
  DIFFICULTIES,
  FLOOR_LORE,
  SECRET_BUFFS,
  WEAPON_EVOLUTIONS,
} from './config.js';
import { loadProfile, loadActiveRun, getMetaUpgradeCost } from './state.js';

export class UIManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.toastTimer = null;
    this.touchEnabled = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    this.joyVec = { x: 0, y: 0 };
    this.dmgPool = [];

    // Dirty-flag caches (fixes Bug B3: avoid innerHTML rebuild every frame)
    this._lastWeaponKey = '';
    this._lastTomeKey = '';
    this._lastBuffKey = '';
    this._lastQuestKey = '';

    // 2-click destructive confirmation timers
    this._confirmResetProfile = false;
    this._confirmRestart = false;

    this.el = {
      hud: document.getElementById('hud'),
      hpFill: document.getElementById('hp-fill'),
      hpText: document.getElementById('hp-text'),
      shieldFill: document.getElementById('shield-fill'),
      shieldText: document.getElementById('shield-text'),
      weaponStrip: document.getElementById('weapon-strip'),
      tomeStrip: document.getElementById('tome-strip'),
      dashPill: document.getElementById('dash-pill'),
      parryPill: document.getElementById('parry-pill'),
      slamPill: document.getElementById('slam-pill'),
      questList: document.getElementById('quest-list'),
      stageTitle: document.getElementById('stage-title'),
      timerVal: document.getElementById('timer-val'),
      subStatus: document.getElementById('sub-status'),
      scoreVal: document.getElementById('score-val'),
      cheatBadge: document.getElementById('cheat-badge'),
      killsVal: document.getElementById('kills-val'),
      goldVal: document.getElementById('gold-val'),
      comboVal: document.getElementById('combo-val'),
      xpFill: document.getElementById('xp-fill'),
      xpLabel: document.getElementById('xp-label'),
      buffRow: document.getElementById('buff-row'),
      bossWrap: document.getElementById('boss-bar-wrap'),
      bossName: document.getElementById('boss-name'),
      bossPhaseBadge: document.getElementById('boss-phase-badge'),
      bossFill: document.getElementById('boss-fill'),
      bossPostureFill: document.getElementById('boss-posture-fill'),
      shrineWrap: document.getElementById('shrine-bar-wrap'),
      shrineFill: document.getElementById('shrine-fill'),
      minimap: document.getElementById('minimap'),
      toast: document.getElementById('toast'),
      interactPrompt: document.getElementById('interact-prompt'),
      perfHud: document.getElementById('perf-hud'),
      damageLayer: document.getElementById('damage-layer'),

      titleOverlay: document.getElementById('title-overlay'),
      vaultGoldBadge: document.getElementById('vault-gold-badge'),
      continueBanner: document.getElementById('continue-banner'),
      continueInfo: document.getElementById('continue-info'),
      btnContinue: document.getElementById('btn-continue'),
      btnDiscardSave: document.getElementById('btn-discard-save'),
      heroGrid: document.getElementById('hero-grid'),
      difficultyRow: document.getElementById('difficulty-row'),
      vaultGrid: document.getElementById('vault-grid'),
      bestStats: document.getElementById('best-stats'),
      modelStatus: document.getElementById('model-status'),
      btnStart: document.getElementById('btn-start'),
      btnCodex: document.getElementById('btn-codex'),
      btnQuality: document.getElementById('btn-quality'),
      btnTouchToggle: document.getElementById('btn-touch-toggle'),
      btnResetProfile: document.getElementById('btn-reset-profile'),
      glbInput: document.getElementById('glb-file-input'),
      btnGlbUpload: document.getElementById('btn-glb-upload'),
      btnExportSave: document.getElementById('btn-export-save'),
      btnImportSave: document.getElementById('btn-import-save'),
      saveInput: document.getElementById('save-file-input'),

      levelOverlay: document.getElementById('level-overlay'),
      levelTitle: document.getElementById('level-title'),
      levelSub: document.getElementById('level-sub'),
      upgradeGrid: document.getElementById('upgrade-grid'),

      owlOverlay: document.getElementById('owl-overlay'),
      btnOwlSaveContinue: document.getElementById('btn-owl-save-continue'),
      btnOwlSaveExit: document.getElementById('btn-owl-save-exit'),
      btnOwlClose: document.getElementById('btn-owl-close'),

      loreOverlay: document.getElementById('lore-overlay'),
      loreTitle: document.getElementById('lore-title'),
      loreBody: document.getElementById('lore-body'),
      btnLoreClose: document.getElementById('btn-lore-close'),

      codexOverlay: document.getElementById('codex-overlay'),
      codexTabs: document.getElementById('codex-tabs'),
      codexContent: document.getElementById('codex-content'),
      btnCodexClose: document.getElementById('btn-codex-close'),

      pauseOverlay: document.getElementById('pause-overlay'),
      pauseCheatNote: document.getElementById('pause-cheat-note'),
      pauseTabs: document.getElementById('pause-tabs'),
      pauseTabGame: document.getElementById('pause-tab-game'),
      pauseTabSettings: document.getElementById('pause-tab-settings'),
      pauseTabCheats: document.getElementById('pause-tab-cheats'),
      btnResume: document.getElementById('btn-resume'),
      btnSaveExit: document.getElementById('btn-save-exit'),
      btnRestartPause: document.getElementById('btn-restart-pause'),
      btnMenuPause: document.getElementById('btn-menu-pause'),
      sliderBgm: document.getElementById('slider-bgm'),
      sliderSfx: document.getElementById('slider-sfx'),
      btnPerfHud: document.getElementById('btn-perf-hud'),
      btnPauseQuality: document.getElementById('btn-pause-quality'),

      endOverlay: document.getElementById('end-overlay'),
      endBadge: document.getElementById('end-badge'),
      endTitle: document.getElementById('end-title'),
      endSummary: document.getElementById('end-summary'),
      endAnalytics: document.getElementById('end-analytics'),
      btnRestartEnd: document.getElementById('btn-restart-end'),
      btnMenuEnd: document.getElementById('btn-menu-end'),

      btnPause: document.getElementById('btn-pause'),
      btnMute: document.getElementById('btn-mute'),
      touchControls: document.getElementById('touch-controls'),
      joyZone: document.getElementById('joy-zone'),
      joyKnob: document.getElementById('joy-knob'),
      touchAtk: document.getElementById('touch-atk'),
      touchParry: document.getElementById('touch-parry'),
      touchJump: document.getElementById('touch-jump'),
      touchDash: document.getElementById('touch-dash'),
      touchSlam: document.getElementById('touch-slam'),
      touchInteract: document.getElementById('touch-interact'),
    };

    this.mapCtx = this.el.minimap ? this.el.minimap.getContext('2d') : null;
    this.selectedHeroId = 'knight';
    this.selectedDifficulty = 'vanguard';
    this.highQuality = !this.touchEnabled;
    this.perfHudVisible = false;
    this.muted = false;
    this.activeCodexTab = 'lore';

    this._initHeroCards();
    this._bindEvents();
    this._initTouchControls();
    this.refreshTitleMeta();
    this._syncToggles();
  }

  _initHeroCards() {
    const profile = loadProfile();
    const m = profile.meta;
    this.el.heroGrid.innerHTML = '';
    for (const hero of Object.values(HEROES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hero-card ${hero.id === this.selectedHeroId ? 'selected' : ''}`;
      btn.dataset.hero = hero.id;
      const wep = WEAPONS[hero.startWeapon];
      const hp = hero.baseHp + m.vitality * 15;
      const shd = hero.baseShield + m.aegis * 10;
      const crit = Math.round((hero.baseCrit + m.precision * 0.05) * 100);
      btn.innerHTML = `
        <div class="hero-name" style="color:${hero.accent}">${hero.name}</div>
        <div class="hero-role">${hero.title} · ${wep.name}</div>
        <div class="hero-passive">${hero.passive}</div>
        <div class="hero-stats">
          <span class="hero-stat-tag">HP ${hp}</span>
          <span class="hero-stat-tag">SHD ${shd}</span>
          <span class="hero-stat-tag">CRIT ${crit}%</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.selectedHeroId = hero.id;
        for (const c of this.el.heroGrid.querySelectorAll('.hero-card')) {
          c.classList.toggle('selected', c.dataset.hero === hero.id);
        }
        this.handlers.onSelectHero?.(hero.id);
      });
      this.el.heroGrid.appendChild(btn);
    }
  }

  _renderVault(profile) {
    this.el.vaultGoldBadge.textContent = `Vault Gold: 🪙 ${profile.vaultGold}`;
    this.el.vaultGrid.innerHTML = '';
    for (const upg of Object.values(META_UPGRADES)) {
      const rank = profile.meta[upg.id] || 0;
      const maxed = rank >= upg.maxRank;
      const cost = getMetaUpgradeCost(upg.id, rank);
      const canBuy = !maxed && profile.vaultGold >= cost;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vault-btn';
      btn.disabled = !canBuy;
      btn.innerHTML = `
        <div class="vault-name"><span>${upg.name}</span><span style="color:#fbbf24">${rank}/${upg.maxRank}</span></div>
        <div class="vault-bonus">${upg.bonusLabel} / rank</div>
        <div class="vault-cost">${maxed ? 'MAXED' : `🪙 ${cost}`}</div>
      `;
      btn.addEventListener('click', () => this.handlers.onBuyMeta?.(upg.id));
      this.el.vaultGrid.appendChild(btn);
    }
  }

  refreshTitleMeta() {
    const profile = loadProfile();
    const savedRun = loadActiveRun();
    const mm = String(Math.floor(profile.bestTime / 60)).padStart(2, '0');
    const ss = String(profile.bestTime % 60).padStart(2, '0');
    this.el.bestStats.textContent =
      `Best Score: ${profile.bestScore || 0} · ${profile.bestKills} Kills · ${mm}:${ss} · Floor ${profile.bestStage}/${STAGES.length}`;
    this._renderVault(profile);
    this._initHeroCards();

    if (savedRun && HEROES[savedRun.heroId]) {
      const hero = HEROES[savedRun.heroId];
      const floorNum = (savedRun.stageIndex || 0) + 1;
      const floorName = STAGES[savedRun.stageIndex % STAGES.length]?.name || `Floor ${floorNum}`;
      const diffName = DIFFICULTIES[savedRun.difficulty]?.name || 'Vanguard';
      const owlTag = savedRun.owlAnchor ? ' · 🦉 Owl Anchor' : '';
      this.el.continueInfo.textContent =
        `Saved Run: ${hero.name} (${diffName}) · Floor ${floorNum}/${STAGES.length} (${floorName}) · Lv.${savedRun.level}${owlTag}`;
      this.el.continueBanner.classList.remove('hidden');
    } else {
      this.el.continueBanner.classList.add('hidden');
    }
  }

  _bindEvents() {
    this.el.btnStart.addEventListener('click', () =>
      this.handlers.onStart?.(this.selectedHeroId, this.selectedDifficulty)
    );
    this.el.btnContinue.addEventListener('click', () => this.handlers.onContinueRun?.());
    this.el.btnDiscardSave.addEventListener('click', () => this.handlers.onDiscardSave?.());
    this.el.btnPause.addEventListener('click', () => this.handlers.onTogglePause?.());
    this.el.btnResume.addEventListener('click', () => this.handlers.onTogglePause?.());
    this.el.btnSaveExit.addEventListener('click', () => this.handlers.onSaveAndExit?.());
    this.el.btnMenuPause.addEventListener('click', () => this.handlers.onReturnTitle?.());
    this.el.btnRestartEnd.addEventListener('click', () => this.handlers.onRestart?.());
    this.el.btnMenuEnd.addEventListener('click', () => this.handlers.onReturnTitle?.());

    // 2-click safe restart in pause menu
    this.el.btnRestartPause.addEventListener('click', () => {
      if (!this._confirmRestart) {
        this._confirmRestart = true;
        this.el.btnRestartPause.textContent = 'Confirm Restart?';
        setTimeout(() => {
          this._confirmRestart = false;
          this.el.btnRestartPause.textContent = 'Restart Run';
        }, 3000);
        return;
      }
      this._confirmRestart = false;
      this.el.btnRestartPause.textContent = 'Restart Run';
      this.handlers.onRestart?.();
    });

    // 2-click safe full profile reset
    this.el.btnResetProfile?.addEventListener('click', () => {
      if (!this._confirmResetProfile) {
        this._confirmResetProfile = true;
        this.el.btnResetProfile.textContent = 'Confirm Wipe?';
        setTimeout(() => {
          this._confirmResetProfile = false;
          this.el.btnResetProfile.textContent = 'Reset Save';
        }, 3500);
        return;
      }
      this._confirmResetProfile = false;
      this.el.btnResetProfile.textContent = 'Reset Save';
      this.handlers.onResetProfile?.();
    });

    // Difficulty selector
    this.el.difficultyRow?.addEventListener('click', (e) => {
      const btn = e.target.closest('.diff-pill');
      if (!btn) return;
      this.selectedDifficulty = btn.dataset.diff || 'vanguard';
      for (const p of this.el.difficultyRow.querySelectorAll('.diff-pill')) {
        p.classList.toggle('selected', p.dataset.diff === this.selectedDifficulty);
      }
      const d = DIFFICULTIES[this.selectedDifficulty];
      if (d) this.showToast(`${d.name}: ${d.subtitle}`, 2000);
    });

    // Pause tabs
    this.el.pauseTabs?.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      const tab = btn.dataset.pauseTab;
      for (const b of this.el.pauseTabs.querySelectorAll('.tab-btn')) {
        b.classList.toggle('active', b === btn);
      }
      this.el.pauseTabGame.classList.toggle('hidden', tab !== 'game');
      this.el.pauseTabSettings.classList.toggle('hidden', tab !== 'settings');
      this.el.pauseTabCheats.classList.toggle('hidden', tab !== 'cheats');
    });

    // Audio sliders & Perf HUD
    this.el.sliderBgm?.addEventListener('input', (e) => {
      this.handlers.onBgmVolume?.(Number(e.target.value) / 100);
    });
    this.el.sliderSfx?.addEventListener('input', (e) => {
      this.handlers.onSfxVolume?.(Number(e.target.value) / 100);
    });
    this.el.btnPerfHud?.addEventListener('click', () => {
      this.perfHudVisible = !this.perfHudVisible;
      this.el.perfHud.classList.toggle('hidden', !this.perfHudVisible);
      this.el.btnPerfHud.textContent = this.perfHudVisible ? 'Perf HUD: ON' : 'Perf HUD: OFF';
    });
    this.el.btnPauseQuality?.addEventListener('click', () => {
      this.highQuality = !this.highQuality;
      this._syncToggles();
      this.handlers.onQualityToggle?.(this.highQuality);
    });

    // Sandbox cheats
    this.el.pauseTabCheats?.addEventListener('click', (e) => {
      const btn = e.target.closest('.cheat-btn');
      if (!btn) return;
      const cheatKey = btn.dataset.cheat;
      const active = this.handlers.onTriggerCheat?.(cheatKey);
      if (cheatKey === 'godMode') {
        btn.classList.toggle('active', Boolean(active));
        btn.textContent = active ? 'God Mode: ON' : 'God Mode: OFF';
      }
    });

    // Owl modal
    this.el.btnOwlSaveContinue?.addEventListener('click', () => this.handlers.onOwlSave?.(false));
    this.el.btnOwlSaveExit?.addEventListener('click', () => this.handlers.onOwlSave?.(true));
    this.el.btnOwlClose?.addEventListener('click', () => this.handlers.onCloseModal?.());

    // Lore modal
    this.el.btnLoreClose?.addEventListener('click', () => this.handlers.onCloseModal?.());

    // Codex modal
    this.el.btnCodex?.addEventListener('click', () => this.openCodex());
    this.el.btnCodexClose?.addEventListener('click', () => this.el.codexOverlay.classList.add('hidden'));
    this.el.codexTabs?.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      this.activeCodexTab = btn.dataset.codexTab;
      for (const b of this.el.codexTabs.querySelectorAll('.tab-btn')) {
        b.classList.toggle('active', b === btn);
      }
      this._renderCodexTab();
    });

    this.el.btnMute.addEventListener('click', () => {
      this.muted = !this.muted;
      this.el.btnMute.textContent = this.muted ? 'SFX: OFF' : 'SFX: ON';
      this.handlers.onMuteToggle?.(this.muted);
    });

    this.el.btnQuality.addEventListener('click', () => {
      this.highQuality = !this.highQuality;
      this._syncToggles();
      this.handlers.onQualityToggle?.(this.highQuality);
    });

    this.el.btnTouchToggle.addEventListener('click', () => {
      this.touchEnabled = !this.touchEnabled;
      this._syncToggles();
    });

    this.el.btnGlbUpload.addEventListener('click', () => this.el.glbInput.click());
    this.el.glbInput.addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (file) this.handlers.onUploadCustomGLB?.(file);
      ev.target.value = '';
    });

    this.el.btnExportSave.addEventListener('click', () => this.handlers.onExportSave?.());
    this.el.btnImportSave.addEventListener('click', () => this.el.saveInput.click());
    this.el.saveInput.addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (file) this.handlers.onImportSave?.(file);
      ev.target.value = '';
    });
  }

  openCodex() {
    this.el.codexOverlay.classList.remove('hidden');
    this._renderCodexTab();
  }

  _renderCodexTab() {
    const profile = loadProfile();
    const discoveredLore = new Set(profile.codex?.lore || []);
    const discoveredSecrets = new Set(profile.codex?.secrets || []);
    const html = [];

    if (this.activeCodexTab === 'lore') {
      for (const l of FLOOR_LORE) {
        const loreKey = `lore_floor_${l.floor}`;
        const unlocked = discoveredLore.has(loreKey);
        html.push(`
          <div class="codex-entry ${unlocked ? '' : 'locked'}">
            <div class="codex-entry-title">Floor ${l.floor} · ${unlocked ? l.title : '??? (Undiscovered Tablet)'}</div>
            <div class="codex-entry-desc">${unlocked ? l.tablet : 'Explore the arena perimeter to read this ancient Relic Tablet.'}</div>
          </div>
        `);
      }
    } else if (this.activeCodexTab === 'secrets') {
      for (const s of SECRET_BUFFS) {
        const unlocked = discoveredSecrets.has(s.id);
        html.push(`
          <div class="codex-entry ${unlocked ? '' : 'locked'}">
            <div class="codex-entry-title">${unlocked ? s.name : '??? (Hidden Secret Chamber Relic)'}</div>
            <div class="codex-entry-desc">${unlocked ? s.desc : 'Discover hidden Secret Loading Zones on each floor to unlock.'}</div>
          </div>
        `);
      }
    } else {
      for (const evo of Object.values(WEAPON_EVOLUTIONS)) {
        const w = WEAPONS[evo.weaponId]?.name || evo.weaponId;
        const t = TOMES[evo.tomeId]?.name || evo.tomeId;
        html.push(`
          <div class="codex-entry">
            <div class="codex-entry-title" style="color:${evo.color}">${evo.name}</div>
            <div class="codex-entry-desc">Requires <strong>${w} Lv.5</strong> + <strong>${t} Lv.2</strong> — ${evo.desc}</div>
          </div>
        `);
      }
    }
    this.el.codexContent.innerHTML = html.join('');
  }

  _syncToggles() {
    const label = this.highQuality ? 'Graphics: High' : 'Graphics: Tablet Eco';
    this.el.btnQuality.textContent = label;
    if (this.el.btnPauseQuality) this.el.btnPauseQuality.textContent = label;
    this.el.btnTouchToggle.textContent = this.touchEnabled ? 'Touch Pad: ON' : 'Touch Pad: OFF';
    this.el.touchControls.classList.toggle('hidden', !this.touchEnabled);
  }

  _initTouchControls() {
    let activeId = null;
    const zone = this.el.joyZone;
    const knob = this.el.joyKnob;
    const maxR = 44;

    const updateStick = (clientX, clientY) => {
      const rect = zone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dy = (dy / d) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.joyVec.x = dx / maxR;
      this.joyVec.y = dy / maxR;
    };

    const resetStick = () => {
      activeId = null;
      knob.style.transform = 'translate(0px, 0px)';
      this.joyVec.x = 0;
      this.joyVec.y = 0;
    };

    zone.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      zone.setPointerCapture?.(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) resetStick();
    });
    zone.addEventListener('pointercancel', resetStick);

    this.el.touchAtk?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionMelee?.(); });
    this.el.touchParry?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionParry?.(); });
    this.el.touchJump?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionJump?.(); });
    this.el.touchDash?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionDash?.(); });
    this.el.touchSlam?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionSlam?.(); });
    this.el.touchInteract?.addEventListener('pointerdown', (e) => { e.preventDefault(); this.handlers.onActionInteract?.(); });
  }

  setModelStatus(text) {
    this.el.modelStatus.textContent = text;
  }

  setInteractPrompt(text) {
    if (!this.el.interactPrompt) return;
    if (!text) {
      this.el.interactPrompt.classList.add('hidden');
    } else {
      this.el.interactPrompt.textContent = text;
      this.el.interactPrompt.classList.remove('hidden');
    }
  }

  updatePerfHud(fps, draws, wasmMs, dpr) {
    if (!this.perfHudVisible || !this.el.perfHud) return;
    this.el.perfHud.textContent =
      `FPS: ${Math.round(fps)} | Draws: ${draws} | WASM: ${wasmMs.toFixed(2)}ms | DPR: ${dpr.toFixed(2)}`;
  }

  showToast(msg, ms = 2200) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  showLoreModal(lore) {
    this.el.loreTitle.textContent = lore.title;
    this.el.loreBody.textContent = lore.tablet || lore.body || '';
    this.el.loreOverlay.classList.remove('hidden');
  }

  setMode(mode, state) {
    this.el.titleOverlay.classList.toggle('hidden', mode !== 'title');
    this.el.levelOverlay.classList.toggle('hidden', mode !== 'levelup' && mode !== 'chest');
    this.el.owlOverlay.classList.toggle('hidden', mode !== 'owl');
    this.el.loreOverlay.classList.toggle('hidden', mode !== 'lore');
    this.el.pauseOverlay.classList.toggle('hidden', mode !== 'paused');
    this.el.endOverlay.classList.toggle('hidden', mode !== 'gameover' && mode !== 'victory');
    this.el.hud.classList.toggle('hidden', mode === 'title');
    this.el.touchControls.classList.toggle('hidden', !this.touchEnabled || mode !== 'playing');
    if (mode !== 'playing') this.setInteractPrompt(null);

    if (mode === 'paused' && state) {
      this.el.pauseCheatNote?.classList.toggle('hidden', !state.cheatsUsed);
    }
    if (mode === 'title') this.refreshTitleMeta();
    if (mode === 'gameover' || mode === 'victory') {
      const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
      const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
      this.el.endBadge.textContent = mode === 'victory' ? 'ALL 8 FLOORS CONQUERED' : 'BONKED OUT';
      this.el.endTitle.textContent = mode === 'victory' ? 'Eternal Victory!' : 'Run Ended';
      const statusTag = state.cheatsUsed ? 'SANDBOX RUN (Unranked)' : 'OFFICIAL RUN';
      this.el.endSummary.textContent =
        `${statusTag} · Floor ${state.stageIndex + 1}/${STAGES.length} · Lv.${state.level} · ${state.kills} Bonked · ${mm}:${ss}`;
      this._renderEndAnalytics(state);
    }
  }

  _renderEndAnalytics(state) {
    if (!this.el.endAnalytics) return;
    const dmgEntries = Object.entries(state.weaponDamage || {}).sort((a, b) => b[1] - a[1]);
    const totalDmg = dmgEntries.reduce((sum, [, v]) => sum + v, 0) || 1;
    const bars = dmgEntries.slice(0, 6).map(([wid, val]) => {
      const name = WEAPONS[wid]?.name || (wid === 'melee' ? 'Active Melee' : wid === 'slam' ? 'Air-Slam' : wid);
      const pct = Math.min(100, Math.round((val / totalDmg) * 100));
      return `
        <div class="dmg-bar-row">
          <span>${name}</span>
          <div class="dmg-bar-track"><div class="dmg-bar-fill" style="width:${pct}%"></div></div>
          <span style="text-align:right;color:#fde68a">${Math.round(val)}</span>
        </div>
      `;
    }).join('');

    this.el.endAnalytics.innerHTML = `
      <div class="analytics-kpis">
        <div class="analytics-kpi"><div class="analytics-kpi-val">${state.score || 0}</div><div class="analytics-kpi-lbl">Score</div></div>
        <div class="analytics-kpi"><div class="analytics-kpi-val">${state.parryCount || 0}</div><div class="analytics-kpi-lbl">Parries</div></div>
        <div class="analytics-kpi"><div class="analytics-kpi-val">${state.justDodgeCount || 0}</div><div class="analytics-kpi-lbl">Just-Dodges</div></div>
        <div class="analytics-kpi"><div class="analytics-kpi-val">${(state.secretBuffs || []).length}</div><div class="analytics-kpi-lbl">Secrets</div></div>
      </div>
      ${bars || '<div style="font-size:12px;color:#94a3b8;text-align:center">No combat damage recorded.</div>'}
    `;
  }

  showUpgradeModal(choices, isChest = false) {
    this.el.levelTitle.textContent = isChest ? 'Gold Relic Chest!' : 'Level Up!';
    this.el.levelSub.textContent = isChest
      ? 'Pick a boosted relic blessing from the chest (Keys 1–3 or Tap).'
      : 'Choose a weapon or tome upgrade (Keys 1–3 or Tap).';

    this.el.upgradeGrid.innerHTML = '';
    choices.forEach((ch, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'upgrade-card';
      card.style.borderColor = ch.rarity.color;
      card.innerHTML = `
        <div class="upg-rarity" style="color:${ch.rarity.color}">${ch.rarity.label}</div>
        <div class="upg-name">${ch.name}</div>
        <div class="upg-tag">${ch.tag}</div>
        <div class="upg-desc">${ch.summary}</div>
        <div class="upg-key">Press [${idx + 1}] or Click</div>
      `;
      card.addEventListener('click', () => this.handlers.onPickUpgrade?.(idx));
      this.el.upgradeGrid.appendChild(card);
    });
  }

  spawnDamageNumber(worldX, worldY, worldZ, amount, isCrit, isSuperCrit, isFrost, camera) {
    if (this.dmgPool.length > 36) {
      const oldest = this.dmgPool.shift();
      oldest.node.remove();
    }
    const node = document.createElement('div');
    node.className = 'dmg-num' + (isSuperCrit ? ' dmg-super' : isCrit ? ' dmg-crit' : isFrost ? ' dmg-frost' : '');
    node.textContent = typeof amount === 'string'
      ? amount
      : isSuperCrit ? `${amount}!!` : isCrit ? `${amount}!` : `${amount}`;
    this.el.damageLayer.appendChild(node);

    this.dmgPool.push({
      node,
      pos: new THREE.Vector3(worldX + (Math.random() - 0.5) * 0.6, worldY, worldZ),
      age: 0,
      life: 0.72,
    });
    this._projectDamageItem(this.dmgPool[this.dmgPool.length - 1], camera);
  }

  _projectDamageItem(item, camera) {
    const v = item.pos.clone();
    v.y += item.age * 2.2;
    v.project(camera);
    if (v.z > 1) {
      item.node.style.opacity = '0';
      return;
    }
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
    item.node.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
    item.node.style.opacity = String(Math.max(0, 1 - item.age / item.life));
  }

  renderMinimap(state, arena, enemies, arenaRadius = ARENA_RADIUS) {
    const ctx = this.mapCtx;
    if (!ctx) return;
    const w = this.el.minimap.width;
    const h = this.el.minimap.height;
    const cx = w / 2;
    const cy = h / 2;
    const mapR = w * 0.45;
    const scale = mapR / Math.max(10, arenaRadius);

    ctx.clearRect(0, 0, w, h);

    // Arena circle
    ctx.fillStyle = state.inSecretChamber ? 'rgba(28, 12, 42, 0.92)' : 'rgba(18, 14, 28, 0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, mapR + 2, 0, Math.PI * 2);
    ctx.fill();

    // Radar rings & crosshairs
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, mapR * 0.5, 0, Math.PI * 2);
    ctx.moveTo(cx - mapR, cy);
    ctx.lineTo(cx + mapR, cy);
    ctx.moveTo(cx, cy - mapR);
    ctx.lineTo(cx, cy + mapR);
    ctx.stroke();

    if (!state.inSecretChamber && arena) {
      // Shrines (gold squares)
      for (const sh of arena.shrines || []) {
        if (sh.completed) continue;
        ctx.fillStyle = '#fde047';
        ctx.fillRect(cx + sh.x * scale - 2.5, cy + sh.z * scale - 2.5, 5, 5);
      }

      // Owl Statues (cyan diamonds)
      for (const owl of arena.owlStatues || []) {
        const ox = cx + owl.x * scale;
        const oy = cy + owl.z * scale;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(ox, oy - 3.5);
        ctx.lineTo(ox + 3.5, oy);
        ctx.lineTo(ox, oy + 3.5);
        ctx.lineTo(ox - 3.5, oy);
        ctx.closePath();
        ctx.fill();
      }

      // Lore Tablets (violet dots)
      for (const lt of arena.loreTablets || []) {
        if (lt.read) continue;
        ctx.fillStyle = '#c084fc';
        ctx.fillRect(cx + lt.x * scale - 2, cy + lt.z * scale - 2, 4, 4);
      }

      // Secret Zones (magenta rings)
      for (const sz of arena.secretZones || []) {
        if (sz.cleared) continue;
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx + sz.x * scale, cy + sz.z * scale, 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Boss Altar
      if (arena.bossAltar && !arena.bossAltar.triggered) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(cx + arena.bossAltar.x * scale, cy + arena.bossAltar.z * scale, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stage Portal
      if (state.portalActive && arena.portal) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx + arena.portal.x * scale, cy + arena.portal.z * scale, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Enemies
    for (const e of enemies || []) {
      if (!e.alive) continue;
      const ex = cx + e.x * scale;
      const ey = cy + e.z * scale;
      if (e.isBoss) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.isElite) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(ex - 2, ey - 2, 4, 4);
      } else {
        ctx.fillStyle = 'rgba(248, 113, 113, 0.72)';
        ctx.fillRect(ex - 1, ey - 1, 2, 2);
      }
    }

    // Player marker + facing cone
    const px = cx + state.player.x * scale;
    const py = cy + state.player.z * scale;
    const fx = Math.sin(state.player.yaw);
    const fz = Math.cos(state.player.yaw);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + fx * 7, py + fz * 7);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  updateHUD(dt, state, boss, activeShrine, camera, arena, enemies, arenaRadius = ARENA_RADIUS) {
    const p = state.player;
    const hpPct = p.maxHp > 0 ? Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100)) : 0;
    const shPct = p.maxShield > 0 ? Math.max(0, Math.min(100, (p.shield / p.maxShield) * 100)) : 0;
    const xpPct = state.xpNeeded > 0 ? Math.max(0, Math.min(100, (state.xp / state.xpNeeded) * 100)) : 0;

    this.el.hpFill.style.width = `${hpPct}%`;
    this.el.hpText.textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    this.el.shieldFill.style.width = `${shPct}%`;
    this.el.shieldText.textContent = `${Math.ceil(p.shield)}/${p.maxShield}`;
    this.el.xpFill.style.width = `${xpPct}%`;
    this.el.xpLabel.textContent = `LV ${state.level}`;

    // Dash, Parry, Slam status pills
    if (p.dashCooldown > 0) {
      this.el.dashPill.textContent = `DASH ${p.dashCooldown.toFixed(1)}s`;
      this.el.dashPill.classList.add('cooldown');
    } else {
      this.el.dashPill.textContent = 'DASH READY';
      this.el.dashPill.classList.remove('cooldown');
    }

    if (this.el.parryPill) {
      if (p.parryCooldown > 0) {
        this.el.parryPill.textContent = `PARRY ${p.parryCooldown.toFixed(1)}s`;
        this.el.parryPill.classList.add('cooldown');
      } else {
        this.el.parryPill.textContent = 'PARRY [Q]';
        this.el.parryPill.classList.remove('cooldown');
      }
    }

    if (!p.grounded) {
      this.el.slamPill.textContent = 'SLAM READY!';
      this.el.slamPill.classList.remove('cooldown');
    } else {
      this.el.slamPill.textContent = 'SLAM (AIR)';
      this.el.slamPill.classList.add('cooldown');
    }

    const stage = STAGES[state.stageIndex % STAGES.length];
    this.el.stageTitle.textContent = state.inSecretChamber
      ? `Secret Chamber · Floor ${state.stageIndex + 1}`
      : `Floor ${state.stageIndex + 1}/${STAGES.length} · ${stage.name}`;
    this.el.stageTitle.style.color = state.inSecretChamber ? '#e879f9' : stage.runeGlow;

    const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
    const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
    this.el.timerVal.textContent = `${mm}:${ss}`;

    if (state.inSecretChamber) {
      this.el.subStatus.textContent = 'Claim the Secret Relic & exit via Portal';
    } else if (state.portalActive) {
      this.el.subStatus.textContent = state.stageIndex + 1 >= STAGES.length
        ? 'Enter Blue Portal → Claim Victory!'
        : `Enter Blue Portal → Floor ${state.stageIndex + 2}`;
    } else if (state.bossSpawned) {
      this.el.subStatus.textContent = `Defeat ${stage.bossName}!`;
    } else {
      const rem = Math.max(0, Math.ceil(BOSS_SPAWN_TIME - state.stageElapsed));
      this.el.subStatus.textContent = `${stage.bossName} in ${rem}s (or North Altar)`;
    }

    if (this.el.scoreVal) this.el.scoreVal.textContent = `SCORE ${state.score || 0}`;
    if (this.el.cheatBadge) this.el.cheatBadge.classList.toggle('hidden', !state.cheatsUsed);

    this.el.killsVal.textContent = `💀 ${state.kills}`;
    this.el.goldVal.textContent = `🪙 ${state.gold}`;
    this.el.comboVal.textContent = state.combo > 1 ? `🔥 ${state.combo}x` : '';

    // Dirty-flag cached weapon strip (Bug B3 fix)
    const weaponKey = state.weapons.map((w) => `${w.id}:${w.level}:${w.evolved ? 1 : 0}`).join('|');
    if (weaponKey !== this._lastWeaponKey) {
      this._lastWeaponKey = weaponKey;
      this.el.weaponStrip.innerHTML = state.weapons.map((w) => {
        const def = WEAPONS[w.id];
        const evo = w.evolved ? WEAPON_EVOLUTIONS[w.id] : null;
        const label = evo ? `★ ${evo.name}` : `${def.name.split(' ')[0]} Lv.${w.level}`;
        const col = evo ? evo.color : def.color;
        return `<span class="weapon-chip" style="border-color:${col};color:${col}">${label}</span>`;
      }).join('');
    }

    // Dirty-flag cached tome strip
    const tomeEntries = Object.entries(state.tomes).filter(([, lv]) => lv > 0);
    const tomeKey = tomeEntries.map(([k, v]) => `${k}:${v}`).join('|');
    if (tomeKey !== this._lastTomeKey) {
      this._lastTomeKey = tomeKey;
      this.el.tomeStrip.innerHTML = tomeEntries.map(([tid, lv]) => {
        const def = TOMES[tid];
        if (!def) return '';
        return `<span class="tome-chip" style="border-color:${def.color}">${def.shortName} ×${lv}</span>`;
      }).join('');
    }

    // Dirty-flag cached buff pills (rounded to 0.5s buckets)
    const buffs = [];
    if (state.buffs.rage > 0) buffs.push(`⚡ RAGE ${state.buffs.rage.toFixed(1)}s`);
    if (state.buffs.shield > 0) buffs.push(`🛡 INVULN ${state.buffs.shield.toFixed(1)}s`);
    if (state.buffs.freeze > 0) buffs.push(`❄ FREEZE ${state.buffs.freeze.toFixed(1)}s`);
    for (const sb of state.secretBuffs || []) {
      const def = SECRET_BUFFS.find((item) => item.id === sb);
      if (def) buffs.push(`✨ ${def.name}`);
    }
    const buffKey = buffs.join('|');
    if (buffKey !== this._lastBuffKey) {
      this._lastBuffKey = buffKey;
      this.el.buffRow.innerHTML = buffs.map((b) => `<span class="buff-pill">${b}</span>`).join('');
    }

    // Dirty-flag cached floor quests
    if (this.el.questList) {
      const qKill = Math.min(25, state.floorKills || 0);
      const qShrine = state.floorShrines || 0;
      const qBoss = state.bossDefeated ? 1 : 0;
      const questKey = `${qKill}|${qShrine}|${qBoss}|${(state.secretBuffs || []).length}`;
      if (questKey !== this._lastQuestKey) {
        this._lastQuestKey = questKey;
        this.el.questList.innerHTML = `
          <div class="quest-item ${qKill >= 25 ? 'done' : ''}"><span>Bonk 25 foes</span><span>${qKill}/25</span></div>
          <div class="quest-item ${qShrine >= 1 ? 'done' : ''}"><span>Charge a Shrine</span><span>${Math.min(1, qShrine)}/1</span></div>
          <div class="quest-item ${qBoss ? 'done' : ''}"><span>Defeat Floor Boss</span><span>${qBoss}/1</span></div>
        `;
      }
    }

    // Boss bar + phase + posture
    if (boss && boss.alive && !state.inSecretChamber) {
      this.el.bossWrap.classList.remove('hidden');
      this.el.bossName.textContent = `${boss.name} (${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp})`;
      this.el.bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
      if (this.el.bossPhaseBadge) {
        this.el.bossPhaseBadge.textContent = boss.staggered
          ? 'STAGGERED!'
          : boss.shielded
            ? `PHASE ${boss.phase || 1} · SHIELD`
            : `PHASE ${boss.phase || 1}`;
      }
      if (this.el.bossPostureFill) {
        const posturePct = Math.min(100, Math.max(0, ((boss.posture || 0) / (boss.maxPosture || 100)) * 100));
        this.el.bossPostureFill.style.width = `${posturePct}%`;
      }
    } else {
      this.el.bossWrap.classList.add('hidden');
    }

    // Shrine bar
    if (activeShrine && !activeShrine.completed && activeShrine.progress > 0 && !state.inSecretChamber) {
      this.el.shrineWrap.classList.remove('hidden');
      this.el.shrineFill.style.width = `${Math.min(100, activeShrine.progress * 100)}%`;
    } else {
      this.el.shrineWrap.classList.add('hidden');
    }

    // Tactical Minimap
    if (arena && enemies) {
      this.renderMinimap(state, arena, enemies, arenaRadius);
    }

    // Floating damage numbers
    for (let i = this.dmgPool.length - 1; i >= 0; i--) {
      const item = this.dmgPool[i];
      item.age += dt;
      if (item.age >= item.life) {
        item.node.remove();
        this.dmgPool.splice(i, 1);
      } else {
        this._projectDamageItem(item, camera);
      }
    }
  }
}
