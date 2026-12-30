// Relic Bonk 3D — Responsive HUD, Modals, Floating Damage Numbers & Touch Controls

import * as THREE from 'three';
import { HEROES, WEAPONS, STAGES, BOSS_SPAWN_TIME } from './config.js';
import { loadBestStats } from './state.js';

export class UIManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.toastTimer = null;
    this.touchEnabled = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    this.joyVec = { x: 0, y: 0 };
    this.dmgPool = [];

    this.el = {
      hud: document.getElementById('hud'),
      hpFill: document.getElementById('hp-fill'),
      hpText: document.getElementById('hp-text'),
      shieldFill: document.getElementById('shield-fill'),
      shieldText: document.getElementById('shield-text'),
      weaponStrip: document.getElementById('weapon-strip'),
      stageTitle: document.getElementById('stage-title'),
      timerVal: document.getElementById('timer-val'),
      subStatus: document.getElementById('sub-status'),
      killsVal: document.getElementById('kills-val'),
      goldVal: document.getElementById('gold-val'),
      comboVal: document.getElementById('combo-val'),
      xpFill: document.getElementById('xp-fill'),
      xpLabel: document.getElementById('xp-label'),
      buffRow: document.getElementById('buff-row'),
      bossWrap: document.getElementById('boss-bar-wrap'),
      bossName: document.getElementById('boss-name'),
      bossFill: document.getElementById('boss-fill'),
      shrineWrap: document.getElementById('shrine-bar-wrap'),
      shrineFill: document.getElementById('shrine-fill'),
      toast: document.getElementById('toast'),
      damageLayer: document.getElementById('damage-layer'),

      titleOverlay: document.getElementById('title-overlay'),
      heroGrid: document.getElementById('hero-grid'),
      bestStats: document.getElementById('best-stats'),
      modelStatus: document.getElementById('model-status'),
      btnStart: document.getElementById('btn-start'),
      btnQuality: document.getElementById('btn-quality'),
      btnTouchToggle: document.getElementById('btn-touch-toggle'),
      glbInput: document.getElementById('glb-file-input'),
      btnGlbUpload: document.getElementById('btn-glb-upload'),

      levelOverlay: document.getElementById('level-overlay'),
      levelTitle: document.getElementById('level-title'),
      levelSub: document.getElementById('level-sub'),
      upgradeGrid: document.getElementById('upgrade-grid'),

      pauseOverlay: document.getElementById('pause-overlay'),
      btnResume: document.getElementById('btn-resume'),
      btnRestartPause: document.getElementById('btn-restart-pause'),
      btnMenuPause: document.getElementById('btn-menu-pause'),

      endOverlay: document.getElementById('end-overlay'),
      endBadge: document.getElementById('end-badge'),
      endTitle: document.getElementById('end-title'),
      endSummary: document.getElementById('end-summary'),
      btnRestartEnd: document.getElementById('btn-restart-end'),
      btnMenuEnd: document.getElementById('btn-menu-end'),

      btnPause: document.getElementById('btn-pause'),
      btnMute: document.getElementById('btn-mute'),
      touchControls: document.getElementById('touch-controls'),
      joyZone: document.getElementById('joy-zone'),
      joyKnob: document.getElementById('joy-knob'),
      touchJump: document.getElementById('touch-jump'),
      touchDash: document.getElementById('touch-dash'),
      touchSlam: document.getElementById('touch-slam'),
    };

    this.selectedHeroId = 'knight';
    this.highQuality = !this.touchEnabled;
    this.muted = false;

    this._initHeroCards();
    this._bindEvents();
    this._initTouchControls();
    this._refreshBestStats();
    this._syncToggles();
  }

  _initHeroCards() {
    this.el.heroGrid.innerHTML = '';
    for (const hero of Object.values(HEROES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hero-card ${hero.id === this.selectedHeroId ? 'selected' : ''}`;
      btn.dataset.hero = hero.id;
      const wep = WEAPONS[hero.startWeapon];
      btn.innerHTML = `
        <div class="hero-name" style="color:${hero.accent}">${hero.name}</div>
        <div class="hero-role">${hero.title} · ${wep.name}</div>
        <div class="hero-passive">${hero.passive}</div>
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

  _bindEvents() {
    this.el.btnStart.addEventListener('click', () => this.handlers.onStart?.(this.selectedHeroId));
    this.el.btnPause.addEventListener('click', () => this.handlers.onTogglePause?.());
    this.el.btnResume.addEventListener('click', () => this.handlers.onTogglePause?.());
    this.el.btnRestartPause.addEventListener('click', () => this.handlers.onRestart?.());
    this.el.btnMenuPause.addEventListener('click', () => this.handlers.onReturnTitle?.());
    this.el.btnRestartEnd.addEventListener('click', () => this.handlers.onRestart?.());
    this.el.btnMenuEnd.addEventListener('click', () => this.handlers.onReturnTitle?.());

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
    this.el.glbInput.addEventListener('change', ev => {
      const file = ev.target.files?.[0];
      if (file) this.handlers.onUploadCustomGLB?.(file);
      ev.target.value = '';
    });
  }

  _syncToggles() {
    this.el.btnQuality.textContent = this.highQuality ? 'Graphics: High' : 'Graphics: Tablet Eco';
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

    zone.addEventListener('pointerdown', e => {
      activeId = e.pointerId;
      zone.setPointerCapture?.(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== activeId) return;
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointerup', e => {
      if (e.pointerId === activeId) resetStick();
    });
    zone.addEventListener('pointercancel', resetStick);

    this.el.touchJump.addEventListener('pointerdown', e => { e.preventDefault(); this.handlers.onActionJump?.(); });
    this.el.touchDash.addEventListener('pointerdown', e => { e.preventDefault(); this.handlers.onActionDash?.(); });
    this.el.touchSlam.addEventListener('pointerdown', e => { e.preventDefault(); this.handlers.onActionSlam?.(); });
  }

  _refreshBestStats() {
    const b = loadBestStats();
    const mm = String(Math.floor(b.bestTime / 60)).padStart(2, '0');
    const ss = String(b.bestTime % 60).padStart(2, '0');
    this.el.bestStats.textContent = `Best Run: ${b.bestKills} Kills · ${mm}:${ss} · Stage ${b.bestStage}`;
  }

  setModelStatus(text) {
    this.el.modelStatus.textContent = text;
  }

  showToast(msg, ms = 2200) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }

  setMode(mode, state) {
    this.el.titleOverlay.classList.toggle('hidden', mode !== 'title');
    this.el.levelOverlay.classList.toggle('hidden', mode !== 'levelup' && mode !== 'chest');
    this.el.pauseOverlay.classList.toggle('hidden', mode !== 'paused');
    this.el.endOverlay.classList.toggle('hidden', mode !== 'gameover' && mode !== 'victory');
    this.el.hud.classList.toggle('hidden', mode === 'title');
    this.el.touchControls.classList.toggle('hidden', !this.touchEnabled || mode !== 'playing');

    if (mode === 'title') this._refreshBestStats();
    if (mode === 'gameover' || mode === 'victory') {
      const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
      const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
      this.el.endBadge.textContent = mode === 'victory' ? 'ECLIPSE CONQUERED' : 'BONKED OUT';
      this.el.endTitle.textContent = mode === 'victory' ? 'Victory!' : 'Run Ended';
      this.el.endSummary.textContent =
        `Stage ${state.stageIndex + 1} · Level ${state.level} · ${state.kills} Skeletons Bonked · ${state.gold} Gold · Survived ${mm}:${ss}`;
    }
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
    if (this.dmgPool.length > 38) {
      const oldest = this.dmgPool.shift();
      oldest.node.remove();
    }
    const node = document.createElement('div');
    node.className = 'dmg-num' + (isSuperCrit ? ' dmg-super' : isCrit ? ' dmg-crit' : isFrost ? ' dmg-frost' : '');
    node.textContent = isSuperCrit ? `${amount}!!` : isCrit ? `${amount}!` : `${amount}`;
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

  updateHUD(dt, state, boss, activeShrine, camera) {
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

    const stage = STAGES[state.stageIndex % STAGES.length];
    this.el.stageTitle.textContent = `Stage ${state.stageIndex + 1} · ${stage.name}`;
    const mm = String(Math.floor(state.elapsed / 60)).padStart(2, '0');
    const ss = String(Math.floor(state.elapsed % 60)).padStart(2, '0');
    this.el.timerVal.textContent = `${mm}:${ss}`;

    if (state.portalActive) {
      this.el.subStatus.textContent = 'Enter Blue Portal → Next Stage';
    } else if (state.bossSpawned) {
      this.el.subStatus.textContent = 'Defeat the Stage Boss!';
    } else {
      const rem = Math.max(0, Math.ceil(BOSS_SPAWN_TIME - state.stageElapsed));
      this.el.subStatus.textContent = `Boss in ${rem}s (or touch North Altar)`;
    }

    this.el.killsVal.textContent = `💀 ${state.kills}`;
    this.el.goldVal.textContent = `🪙 ${state.gold}`;
    this.el.comboVal.textContent = state.combo > 1 ? `🔥 ${state.combo}x` : '';

    // Weapon chips
    this.el.weaponStrip.innerHTML = state.weapons.map(w => {
      const def = WEAPONS[w.id];
      return `<span class="weapon-chip" style="border-color:${def.color};color:${def.color}">${def.name.split(' ')[0]} Lv.${w.level}</span>`;
    }).join('');

    // Buff pills
    const buffs = [];
    if (state.buffs.rage > 0) buffs.push(`⚡ RAGE ${state.buffs.rage.toFixed(1)}s`);
    if (state.buffs.shield > 0) buffs.push(`🛡 INVULN ${state.buffs.shield.toFixed(1)}s`);
    if (state.buffs.freeze > 0) buffs.push(`❄ FREEZE ${state.buffs.freeze.toFixed(1)}s`);
    this.el.buffRow.innerHTML = buffs.map(b => `<span class="buff-pill">${b}</span>`).join('');

    // Boss bar
    if (boss && boss.alive) {
      this.el.bossWrap.classList.remove('hidden');
      this.el.bossName.textContent = `${boss.name} (${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp})`;
      this.el.bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      this.el.bossWrap.classList.add('hidden');
    }

    // Shrine bar
    if (activeShrine && !activeShrine.completed && activeShrine.progress > 0) {
      this.el.shrineWrap.classList.remove('hidden');
      this.el.shrineFill.style.width = `${Math.min(100, activeShrine.progress * 100)}%`;
    } else {
      this.el.shrineWrap.classList.add('hidden');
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
