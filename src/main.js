// Relic Bonk 3D v2.5.0 — Main Entry Point: Rust/WASM Core, Three.js r187,
// 130m Arenas, Secret Chambers, Owl Statues, Active Melee/Parry/Just-Dodge & Adaptive DPR

import * as THREE from 'three';
import {
  ARENA_RADIUS,
  SECRET_CHAMBER_RADIUS,
  BOSS_SPAWN_TIME,
  HEROES,
  STAGES,
  DIFFICULTIES,
} from './config.js';
import {
  createInitialState,
  xpForLevel,
  rollUpgrades,
  applyUpgrade,
  checkWeaponEvolutions,
  safeNormalize2D,
  computeDamage,
  loadProfile,
  saveProfile,
  saveBestStats,
  buyMetaUpgrade,
  saveActiveRun,
  loadActiveRun,
  clearActiveRun,
  resetFullProfile,
  restoreStateFromSave,
  exportSaveData,
  importSaveData,
} from './state.js';
import { WasmBridge } from './wasm_bridge.js';
import { SoundEngine } from './audio.js';
import { AssetManager } from './assets.js';
import { ArenaBuilder } from './arena.js';
import { SecretChamberManager, canEnterSecretZone } from './secret_chamber.js';
import { WeaponSystem } from './weapons.js';
import { EnemySystem } from './enemies.js';
import { UIManager } from './ui.js';
import { InputController, createModalQueue } from './input.js';
import { HeroPreviewStage } from './hero_preview.js';
import { disposeObject } from './dispose.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let currentDpr = Math.min(window.devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(currentDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.2, 360);
camera.position.set(0, 18.5, 19.5);
camera.lookAt(0, 1, 0);

// Expose for smoke testing & debugging per threejs-scene-setup
Object.assign(window, { renderer, scene, camera, wasmReady: false });

let wasm = null;
const sound = new SoundEngine();
const assets = new AssetManager();
const arena = new ArenaBuilder(scene);
const secretChamber = new SecretChamberManager(scene);
const modalQueue = createModalQueue();
const heroPreview = new HeroPreviewStage(document.getElementById('hero-preview-canvas'), assets);

let state = createInitialState('knight', loadProfile(), 'vanguard');
let heroVisual = null;
let heroRing = null;
let shakeAmount = 0;
let totalTime = 0;
let contextLost = false;
let customHeroActive = false;
let activeInteractTarget = null;
let lastWasmMs = 0;

// Adaptive DPR & Perf HUD telemetry
let fpsFrames = 0;
let fpsAccum = 0;
let currentFps = 60;
let lowFpsStreak = 0;
let perfHudTimer = 0;

function activeArenaRadius() {
  return state.inSecretChamber ? SECRET_CHAMBER_RADIUS : ARENA_RADIUS;
}

function bankUnbankedGold() {
  const unbanked = Math.max(0, state.gold - (state.bankedGold || 0));
  const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.vanguard;
  const scaledVaultGold = Math.round(unbanked * (diff.vaultGoldMult || 1));
  state.bankedGold = state.gold;
  saveBestStats(state, scaledVaultGold);
}

function syncBgmState() {
  if (state.mode === 'title') {
    sound.setBgmState('title');
  } else if (state.mode === 'victory') {
    sound.setBgmState('victory');
  } else if (state.mode === 'playing') {
    if (state.inSecretChamber) sound.setBgmState('secret');
    else if (enemySystem.boss && enemySystem.boss.alive) sound.setBgmState('boss');
    else sound.setBgmState('combat');
  }
}

function recordCodex(kind, id) {
  const profile = loadProfile();
  if (!profile.codex) profile.codex = { lore: [], secrets: [] };
  if (!profile.codex[kind].includes(id)) {
    profile.codex[kind].push(id);
    saveProfile(profile);
  }
}

function drainModalQueue() {
  if (state.mode !== 'playing') return;
  const next = modalQueue.shift();
  if (!next) return;
  if (next.type === 'upgrade') {
    state.pendingChoices = rollUpgrades(state, 3);
    state.mode = next.isChest ? 'chest' : 'levelup';
    ui.showUpgradeModal(state.pendingChoices, next.isChest);
    ui.setMode(state.mode, state);
  }
}

const ui = new UIManager({
  onSelectHero(heroId) {
    state.heroId = heroId;
    rebuildHeroVisual();
    heroPreview.setHero(heroId, customHeroActive);
  },
  onStart(heroId, difficulty) {
    sound.unlock();
    clearActiveRun();
    startNewRun(heroId, difficulty || 'vanguard');
  },
  onContinueRun() {
    sound.unlock();
    const saved = loadActiveRun();
    const restored = restoreStateFromSave(saved);
    if (!restored) {
      ui.showToast('Saved run could not be loaded.');
      clearActiveRun();
      ui.refreshTitleMeta();
      return;
    }
    state = restored;
    state.mode = 'playing';
    state.inSecretChamber = false;
    weaponSystem.clear();
    enemySystem.clear();
    secretChamber.clearMesh();
    arena.build(assets, state.stageIndex);
    if (wasm?.isReady()) {
      wasm.createWorld(state.heroId, state.difficulty);
      wasm.setFloor(state.stageIndex);
      wasm.setArenaRadius(ARENA_RADIUS);
    }
    rebuildHeroVisual();
    heroPreview.setActive(false);
    ui.setMode('playing', state);
    syncBgmState();
    const st = STAGES[state.stageIndex % STAGES.length];
    ui.showToast(`Resumed Floor ${state.stageIndex + 1}/${STAGES.length}: ${st.name}`, 2500);
  },
  onDiscardSave() {
    clearActiveRun();
    ui.refreshTitleMeta();
    ui.showToast('Saved run discarded.');
  },
  onResetProfile() {
    resetFullProfile();
    ui.refreshTitleMeta();
    ui.showToast('All save data & Relic Vault reset to factory defaults.');
  },
  onBuyMeta(upgradeId) {
    const res = buyMetaUpgrade(loadProfile(), upgradeId);
    if (res.ok) {
      sound.unlock();
      sound.playChest();
      ui.refreshTitleMeta();
      ui.showToast('Relic Vault upgraded!');
    } else if (res.reason) {
      ui.showToast(res.reason);
    }
  },
  onExportSave() {
    try {
      const json = exportSaveData();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'relic_bonk_3d_v3_save.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      ui.showToast('Save exported as relic_bonk_3d_v3_save.json');
    } catch {
      ui.showToast('Could not export save file.');
    }
  },
  async onImportSave(file) {
    try {
      const text = await file.text();
      const res = importSaveData(text);
      if (res.ok) {
        ui.refreshTitleMeta();
        ui.showToast('Save file imported! Relic Vault & run restored.');
      } else {
        ui.showToast(res.error || 'Invalid save file.');
      }
    } catch {
      ui.showToast('Could not read save file.');
    }
  },
  onRestart() {
    sound.unlock();
    clearActiveRun();
    startNewRun(state.heroId, state.difficulty || 'vanguard');
  },
  onSaveAndExit() {
    bankUnbankedGold();
    saveActiveRun(state);
    returnToTitle();
    ui.showToast('Run saved! Continue anytime from the title screen.');
  },
  onReturnTitle() {
    returnToTitle();
  },
  onTogglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      input.resetAll();
      ui.setMode('paused', state);
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      ui.setMode('playing', state);
    }
  },
  onMuteToggle(muted) {
    sound.setMuted(muted);
  },
  onBgmVolume(vol) {
    sound.setBgmVolume(vol);
  },
  onSfxVolume(vol) {
    sound.setSfxVolume(vol);
  },
  onQualityToggle(high) {
    renderer.shadowMap.enabled = high;
    arena.setShadowsEnabled(high);
    currentDpr = Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1.0);
    renderer.setPixelRatio(currentDpr);
  },
  onPickUpgrade(idx) {
    if (state.mode !== 'levelup' && state.mode !== 'chest') return;
    const choice = state.pendingChoices[idx];
    if (!choice) return;
    applyUpgrade(state, choice);
    const evolved = checkWeaponEvolutions(state);
    state.pendingChoices = [];
    state.mode = 'playing';
    saveActiveRun(state);
    ui.setMode('playing', state);
    if (evolved.length > 0) {
      sound.playLevelUp();
      ui.showToast(`★ WEAPON EVOLVED: ${evolved[0].name}!`, 3200);
    } else {
      ui.showToast(`Equipped ${choice.name}!`, 1700);
    }
    drainModalQueue();
  },
  onOwlSave(exitToTitle) {
    const p = state.player;
    p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.3));
    p.shield = p.maxShield;
    const statueId = activeInteractTarget?.ref?.id || `owl_${state.stageIndex}`;
    state.owlAnchor = { statueId, x: p.x, z: p.z, floor: state.stageIndex };
    if (wasm?.isReady()) wasm.saveAtOwlStatue(statueId, p.x, p.z);
    sound.playOwlChime();
    bankUnbankedGold();
    saveActiveRun(state);
    if (exitToTitle) {
      returnToTitle();
      ui.showToast('🦉 Anchored at Owl Statue & saved!', 2600);
    } else {
      state.mode = 'playing';
      ui.setMode('playing', state);
      ui.showToast('🦉 Owl Statue Saved! +30% HP & Full Shield restored.', 2400);
    }
  },
  onCloseModal() {
    if (state.mode === 'owl' || state.mode === 'lore') {
      state.mode = 'playing';
      ui.setMode('playing', state);
      drainModalQueue();
    }
  },
  onTriggerCheat(cheatKey) {
    state.cheatsUsed = true;
    if (wasm?.isReady()) wasm.setCheat(cheatKey, true);
    if (cheatKey === 'godMode') {
      state.cheats.godMode = !state.cheats.godMode;
      ui.showToast(state.cheats.godMode ? 'SANDBOX: God Mode ON' : 'SANDBOX: God Mode OFF');
      return state.cheats.godMode;
    }
    if (cheatKey === 'infiniteGold') {
      state.gold += 5000;
      ui.showToast('SANDBOX: +5,000 Gold granted');
    } else if (cheatKey === 'maxLevel') {
      for (let i = 0; i < 5; i++) {
        state.level += 1;
        state.xpNeeded = xpForLevel(state.level);
        modalQueue.push({ type: 'upgrade', isChest: false });
      }
      ui.showToast('SANDBOX: +5 Levels queued!');
    } else if (cheatKey === 'unlockEvolutions') {
      for (const w of state.weapons) {
        w.level = Math.max(w.level, 5);
        w.evolved = true;
      }
      ui.showToast('SANDBOX: All equipped weapons evolved!');
    } else if (cheatKey === 'spawnBoss') {
      if (!state.bossSpawned && !state.inSecretChamber) {
        enemySystem.spawnBoss(state, wasm);
        ui.showToast('SANDBOX: Floor Boss summoned!');
      }
    } else if (cheatKey === 'skipFloor') {
      state.mode = 'playing';
      ui.setMode('playing', state);
      advanceStage();
    }
    return true;
  },
  async onUploadCustomGLB(file) {
    try {
      ui.setModelStatus(`Loading ${file.name}...`);
      await assets.loadCustomHeroGLB(file);
      customHeroActive = true;
      rebuildHeroVisual();
      heroPreview.setHero(state.heroId, true);
      ui.setModelStatus(`Custom GLB active: ${file.name}`);
      ui.showToast(`Loaded custom 3D model: ${file.name}`);
    } catch {
      ui.setModelStatus('Could not parse GLB — using KayKit CC0 models.');
      ui.showToast('Invalid .glb file');
    }
  },
  onActionJump() {
    if (state.mode === 'playing') input.bufferAction('jump');
  },
  onActionDash() {
    if (state.mode === 'playing') tryDash();
  },
  onActionSlam() {
    if (state.mode === 'playing') trySlam();
  },
  onActionMelee() {
    if (state.mode === 'playing') tryActiveMelee();
  },
  onActionParry() {
    if (state.mode === 'playing') tryParry();
  },
  onActionInteract() {
    if (state.mode === 'playing') tryInteract();
  },
});

const enemySystem = new EnemySystem(scene, assets, sound, {
  onDamageNumber(x, y, z, amount, isCrit, isSuperCrit, isFrost) {
    ui.spawnDamageNumber(x, y, z, amount, isCrit, isSuperCrit, isFrost, camera);
  },
  onBossSpawn(boss) {
    shakeAmount = Math.max(shakeAmount, 0.9);
    sound.playBossPhase();
    syncBgmState();
    ui.showToast(`⚠️ ${boss.name} has entered Floor ${state.stageIndex + 1}!`, 3000);
  },
  onBossPhaseChange(boss, newPhase) {
    sound.playBossPhase();
    shakeAmount = Math.max(shakeAmount, 0.85);
    ui.showToast(`🔥 ${boss.name} enters Phase ${newPhase}!`, 2400);
  },
  onParrySuccess(attacker) {
    sound.playParry();
    state.parryCount = (state.parryCount || 0) + 1;
    state.score = (state.score || 0) + 150;
    if (wasm?.isReady()) wasm.recordParrySuccess();
    shakeAmount = Math.max(shakeAmount, 0.55);
    weaponSystem.spawnParryVFX?.(state.player.x, state.player.z);
    ui.spawnDamageNumber(state.player.x, 2.5, state.player.z, 'PARRY!', true, true, false, camera);
    if ((state.secretBuffs || []).includes('soul_mirror')) {
      state.player.shield = Math.min(state.player.maxShield, state.player.shield + 20);
    }
    if (attacker && attacker.alive) {
      const n = safeNormalize2D(attacker.x - state.player.x, attacker.z - state.player.z);
      const hit = computeDamage(55 + state.level * 6, state.player);
      enemySystem.damageEnemy(attacker, hit, n.x * 18, n.z * 18, false, state, wasm, 28, 'parry');
    }
  },
  onJustDodge() {
    sound.playJustDodge();
    state.justDodgeCount = (state.justDodgeCount || 0) + 1;
    state.score = (state.score || 0) + 120;
    state.buffs.rage = Math.max(state.buffs.rage, 2.5);
    ui.spawnDamageNumber(state.player.x, 2.4, state.player.z, 'JUST DODGE!', true, false, true, camera);
  },
  onEnemyKilled(enemy) {
    state.kills += 1;
    state.floorKills = (state.floorKills || 0) + 1;
    state.combo += 1;
    state.comboTimer = 3.2;
    state.score = (state.score || 0) + (enemy.isBoss ? 1200 : enemy.isElite ? 180 : 35);
    if (wasm?.isReady()) wasm.recordKill(enemy.isElite, enemy.isBoss, state.combo);

    if ((state.secretBuffs || []).includes('vampiric_fang')) {
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 2);
    }

    if (enemy.isBoss) {
      state.bossDefeated = true;
      state.portalActive = true;
      enemySystem.magnetizeAllXP();
      arena.spawnPortal(enemy.x, enemy.z);
      shakeAmount = 1.2;
      syncBgmState();
      const nextMsg = state.stageIndex + 1 >= STAGES.length
        ? '🏆 Eternal Bonklord Defeated! Enter the Portal for Victory!'
        : `🏆 Boss Defeated! Enter the Blue Portal to Floor ${state.stageIndex + 2}!`;
      ui.showToast(nextMsg, 3600);
    }
  },
  onPlayerHit(damage, pushX, pushZ) {
    const p = state.player;
    if (state.cheats?.godMode) return;
    if (p.invulnTimer > 0 || state.buffs.shield > 0 || state.mode !== 'playing') return;
    p.invulnTimer = 0.55;
    p.shieldRegenDelay = 4.5;
    sound.playHurt();
    shakeAmount = Math.max(shakeAmount, 0.65);

    let rem = damage;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, rem);
      p.shield -= absorbed;
      rem -= absorbed;
    }
    if (rem > 0) p.hp -= rem;
    p.vx += pushX * 8;
    p.vz += pushZ * 8;

    if (p.hp <= 0) {
      if ((state.secretBuffs || []).includes('phoenix_ember') && !state.phoenixUsed) {
        state.phoenixUsed = true;
        p.hp = Math.round(p.maxHp * 0.4);
        p.shield = p.maxShield;
        p.invulnTimer = 2.5;
        sound.playLevelUp();
        weaponSystem.spawnShockwave(p.x, p.z, 14, 0xf97316, 0.5);
        ui.showToast('🔥 PHOENIX EMBER REVIVE!', 3000);
        return;
      }
      p.hp = 0;
      state.mode = 'gameover';
      input.resetAll();
      bankUnbankedGold();
      clearActiveRun();
      ui.setMode('gameover', state);
    }
  },
  onPickup(pk) {
    if (pk.type === 'xp') {
      sound.playXP(state.combo);
      state.xp += pk.value;
      checkLevelUp();
    } else if (pk.type === 'gold') {
      sound.playXP(6);
      state.gold += pk.value;
    } else if (pk.type === 'chest') {
      sound.playChest();
      openUpgradeModal(true);
    } else if (pk.type === 'magnet') {
      sound.playChest();
      enemySystem.magnetizeAllXP();
      ui.showToast('🧲 XP Magnet Activated!');
    } else if (pk.type === 'rage') {
      sound.playLevelUp();
      state.buffs.rage = 9.0;
      ui.showToast('⚡ RAGE! +45% Damage & Attack Speed!');
    } else if (pk.type === 'shield') {
      sound.playChest();
      state.buffs.shield = 7.0;
      ui.showToast('🛡 Invulnerability Shield!');
    } else if (pk.type === 'freeze') {
      sound.playLightning();
      state.buffs.freeze = 6.0;
      ui.showToast('❄ Time Clock! Enemies Frozen!');
    } else if (pk.type === 'nuke') {
      sound.playSlam();
      shakeAmount = 1.4;
      weaponSystem.spawnShockwave(state.player.x, state.player.z, 34, 0xfbbf24, 0.55);
      enemySystem.triggerNuke(state, wasm);
      ui.showToast('💥 NUCLEAR BONK!');
    }
  },
});

const weaponSystem = new WeaponSystem(
  scene,
  sound,
  (enemy, hit, kbX, kbZ, isFrost, postureDmg = 8, weaponId = 'sword') => {
    enemySystem.damageEnemy(enemy, hit, kbX, kbZ, isFrost, state, wasm, postureDmg, weaponId);
    if (weaponId) {
      state.weaponDamage = state.weaponDamage || {};
      state.weaponDamage[weaponId] = (state.weaponDamage[weaponId] || 0) + hit.amount;
    }
    if (hit.isCrit) shakeAmount = Math.max(shakeAmount, 0.14);
  },
  (breakable, dmg) => {
    if (!breakable.alive) return;
    breakable.hp -= dmg;
    if (breakable.hp <= 0) {
      breakable.alive = false;
      arena.root.remove(breakable.mesh);
      enemySystem.spawnParticles(breakable.x, 0.7, breakable.z, 0xd97706, 9);
      sound.playBonk(false);
      const r = Math.random();
      if (r < 0.35) {
        const powerups = ['magnet', 'rage', 'shield', 'freeze', 'nuke'];
        enemySystem.spawnPickup(breakable.x, breakable.z, powerups[Math.floor(Math.random() * powerups.length)], 1);
      } else if (r < 0.7) {
        enemySystem.spawnPickup(breakable.x, breakable.z, 'gold', 12 + state.stageIndex * 3);
      } else {
        enemySystem.spawnPickup(breakable.x, breakable.z, 'xp', 14 + state.stageIndex * 4);
      }
    }
  }
);

// Unified InputController (Keyboard, Mouse, Touch, Gamepad, Safe KeyR)
const input = new InputController({
  getMode: () => state.mode,
  onJump: () => {
    if (state.mode === 'playing') state.player.jumpBuffer = 0.14;
  },
  onDash: () => {
    if (state.mode === 'playing') tryDash();
  },
  onSlam: () => {
    if (state.mode === 'playing') trySlam();
  },
  onMelee: () => {
    if (state.mode === 'playing') tryActiveMelee();
  },
  onParry: () => {
    if (state.mode === 'playing') tryParry();
  },
  onInteract: () => {
    if (state.mode === 'playing') tryInteract();
    else if (state.mode === 'lore') ui.handlers.onCloseModal();
  },
  onPauseToggle: () => {
    if (state.mode === 'owl' || state.mode === 'lore') {
      ui.handlers.onCloseModal();
    } else {
      ui.handlers.onTogglePause();
    }
  },
  onPickUpgrade: (idx) => {
    ui.handlers.onPickUpgrade(idx);
  },
  onResetHint: () => {
    ui.showToast('Press Esc → Pause Menu to Restart safely (R disabled to prevent accidental wipes).', 2200);
  },
});
input.attach();

function returnToTitle() {
  weaponSystem.clear();
  enemySystem.clear();
  secretChamber.clearMesh();
  modalQueue.clear();
  state = createInitialState(state.heroId, loadProfile(), ui.selectedDifficulty || 'vanguard');
  state.mode = 'title';
  arena.build(assets, 0);
  rebuildHeroVisual();
  heroPreview.setHero(state.heroId, customHeroActive);
  heroPreview.setActive(true);
  ui.setMode('title', state);
  syncBgmState();
}

function rebuildHeroVisual() {
  if (heroVisual) {
    scene.remove(heroVisual.group);
    disposeObject(heroVisual.group, assets.sharedResources);
    heroVisual = null;
  }
  const hero = HEROES[state.heroId] || HEROES.knight;
  heroVisual = assets.createCharacterInstance(hero.modelKey, 1.05, customHeroActive);
  heroRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.12, 24),
    new THREE.MeshBasicMaterial({ color: hero.accent, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  heroRing.rotation.x = -Math.PI / 2;
  heroRing.position.y = 0.06;
  heroVisual.group.add(heroRing);
  heroVisual.group.position.set(state.player.x, state.player.y, state.player.z);
  scene.add(heroVisual.group);
}

function startNewRun(heroId, difficulty = 'vanguard') {
  state = createInitialState(heroId, loadProfile(), difficulty);
  state.mode = 'playing';
  state.floorKills = 0;
  state.floorShrines = 0;
  state.weaponDamage = {};
  modalQueue.clear();
  weaponSystem.clear();
  enemySystem.clear();
  secretChamber.clearMesh();
  arena.build(assets, 0);
  if (wasm?.isReady()) {
    wasm.createWorld(heroId, difficulty);
    wasm.setFloor(0);
    wasm.setArenaRadius(ARENA_RADIUS);
  }
  rebuildHeroVisual();
  heroPreview.setActive(false);
  saveActiveRun(state);
  ui.setMode('playing', state);
  syncBgmState();
  ui.showToast(`Floor 1/${STAGES.length}: ${STAGES[0].name}`, 2400);
}

function advanceStage() {
  if (state.stageIndex + 1 >= STAGES.length) {
    state.mode = 'victory';
    state.score = (state.score || 0) + 5000;
    if (wasm?.isReady()) wasm.recordFloorClear(state.stageElapsed, false);
    bankUnbankedGold();
    clearActiveRun();
    ui.setMode('victory', state);
    sound.playLevelUp();
    syncBgmState();
    return;
  }
  if (wasm?.isReady()) wasm.recordFloorClear(state.stageElapsed, false);
  state.score = (state.score || 0) + 800;
  state.stageIndex += 1;
  state.stageElapsed = 0;
  state.floorKills = 0;
  state.floorShrines = 0;
  state.bossSpawned = false;
  state.bossDefeated = false;
  state.portalActive = false;
  state.inSecretChamber = false;
  state.player.x = 0;
  state.player.y = 0;
  state.player.z = 12;
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.round(state.player.maxHp * 0.45));
  state.player.shield = state.player.maxShield;

  weaponSystem.clear();
  enemySystem.clear();
  secretChamber.clearMesh();
  arena.build(assets, state.stageIndex);
  if (wasm?.isReady()) {
    wasm.setFloor(state.stageIndex);
    wasm.setArenaRadius(ARENA_RADIUS);
  }
  bankUnbankedGold();
  saveActiveRun(state);
  sound.playLevelUp();
  syncBgmState();
  ui.showToast(`Floor ${state.stageIndex + 1}/${STAGES.length}: ${STAGES[state.stageIndex].name} · Auto-Saved!`, 3000);
}

function checkLevelUp() {
  if (state.xp < state.xpNeeded) return;
  state.xp -= state.xpNeeded;
  state.level += 1;
  state.xpNeeded = xpForLevel(state.level);
  sound.playLevelUp();
  openUpgradeModal(false);
}

function openUpgradeModal(isChest) {
  if (state.mode !== 'playing') {
    modalQueue.push({ type: 'upgrade', isChest });
    return;
  }
  state.pendingChoices = rollUpgrades(state, 3);
  state.mode = isChest ? 'chest' : 'levelup';
  input.resetAll();
  ui.showUpgradeModal(state.pendingChoices, isChest);
  ui.setMode(state.mode, state);
}

function tryActiveMelee() {
  const p = state.player;
  if (p.meleeCooldown > 0) return;
  const step = wasm?.isReady() ? wasm.triggerMeleeCombo() : ((state.meleeStep || 0) % 3) + 1;
  state.meleeStep = step;
  weaponSystem.triggerActiveMelee(step, state, enemySystem.enemies, arena.breakables, wasm);
  if (step === 3) {
    sound.playComboFinisher();
    shakeAmount = Math.max(shakeAmount, 0.32);
  } else {
    sound.playBonk(step === 2);
  }
  p.meleeCooldown = step === 3 ? 0.42 : 0.24;
}

function tryParry() {
  const p = state.player;
  if (p.parryCooldown > 0) return;
  p.parryTimer = 0.28;
  p.parryCooldown = 1.65;
  if (wasm?.isReady()) wasm.triggerParry();
  sound.playDash();
  weaponSystem.spawnParryVFX?.(p.x, p.z);
}

function tryDash() {
  const p = state.player;
  if (p.dashCooldown > 0) return;
  p.dashTimer = 0.22;
  p.dashCooldown = Math.max(0.65, 1.35 / p.moveSpeedMult);
  p.invulnTimer = Math.max(p.invulnTimer, 0.28);
  p.justDodgeWindow = 0.22;
  if (wasm?.isReady()) wasm.startDashWindow();
  sound.playDash();
  weaponSystem.spawnShockwave(p.x, p.z, 2.2, 0x38bdf8, 0.22);
}

function trySlam() {
  const p = state.player;
  if (p.grounded || p.slamming) return;
  p.slamming = true;
  p.vy = -30;
}

function tryInteract() {
  if (!activeInteractTarget) return;
  const target = activeInteractTarget;
  if (target.kind === 'owl') {
    state.mode = 'owl';
    input.resetAll();
    sound.playOwlChime();
    ui.setMode('owl', state);
  } else if (target.kind === 'lore') {
    target.ref.read = true;
    const loreKey = `lore_floor_${target.ref.lore.floor}`;
    recordCodex('lore', loreKey);
    state.score = (state.score || 0) + 200;
    if (wasm?.isReady()) wasm.recordLoreDiscovery(target.ref.floorIndex);
    state.mode = 'lore';
    input.resetAll();
    ui.showLoreModal(target.ref.lore);
    ui.setMode('lore', state);
  } else if (target.kind === 'secret_enter') {
    sound.playSecretPortal();
    const zone = target.ref;
    secretChamber.enter(
      state.stageIndex,
      zone.id,
      { x: state.player.x, z: state.player.z },
      arena.root,
      () => {
        state.inSecretChamber = true;
        state.player.x = 0;
        state.player.z = 11;
        enemySystem.clear();
        weaponSystem.clear();
        if (wasm?.isReady()) wasm.setArenaRadius(SECRET_CHAMBER_RADIUS);
        syncBgmState();
        ui.showToast('✨ Entered Hidden Secret Chamber!', 2400);
      }
    );
  } else if (target.kind === 'secret_relic') {
    const ped = secretChamber.pedestal;
    if (ped && !secretChamber.state.buffClaimed) {
      secretChamber.state.buffClaimed = true;
      const buff = ped.buff;
      state.secretBuffs = state.secretBuffs || [];
      if (!state.secretBuffs.includes(buff.id)) {
        state.secretBuffs.push(buff.id);
        buff.apply?.(state);
      }
      sound.playLevelUp();
      recordCodex('secrets', buff.id);
      state.score = (state.score || 0) + 450;
      if (wasm?.isReady()) wasm.recordSecretDiscovery(state.stageIndex);
      ui.showToast(`✨ Claimed Secret Relic: ${buff.name} — ${buff.desc}`, 3400);
    }
  } else if (target.kind === 'secret_exit') {
    sound.playSecretPortal();
    secretChamber.exit(arena.root, (returnPos, zoneId) => {
      state.inSecretChamber = false;
      state.player.x = returnPos.x;
      state.player.z = returnPos.z;
      const sz = arena.secretZones.find((z) => z.id === zoneId);
      if (sz) sz.cleared = true;
      if (wasm?.isReady()) wasm.setArenaRadius(ARENA_RADIUS);
      syncBgmState();
      ui.showToast('Returned to Main Arena!', 2000);
    });
  }
}

function updatePlayer(dt, time, moveInput) {
  const p = state.player;
  const move = safeNormalize2D(moveInput.x, moveInput.z);
  const moveSpeed = p.speed * p.moveSpeedMult * (p.dashTimer > 0 ? 2.65 : 1.0);

  if (p.dashTimer > 0) p.dashTimer -= dt;
  if (p.dashCooldown > 0) p.dashCooldown -= dt;
  if (p.invulnTimer > 0) p.invulnTimer -= dt;
  if (p.meleeCooldown > 0) p.meleeCooldown -= dt;
  if (p.parryTimer > 0) p.parryTimer -= dt;
  if (p.parryCooldown > 0) p.parryCooldown -= dt;
  if (p.justDodgeWindow > 0) p.justDodgeWindow -= dt;

  // Shield recharge
  if (p.shieldRegenDelay > 0) {
    p.shieldRegenDelay -= dt;
  } else if (p.shield < p.maxShield) {
    p.shield = Math.min(p.maxShield, p.shield + dt * 6.5);
  }

  // Horizontal velocity with crisp acceleration
  const targetVx = move.x * moveSpeed;
  const targetVz = move.z * moveSpeed;
  const accel = p.grounded ? 16 : 9;
  p.vx += (targetVx - p.vx) * Math.min(1, accel * dt);
  p.vz += (targetVz - p.vz) * Math.min(1, accel * dt);

  p.x += p.vx * dt;
  p.z += p.vz * dt;

  // Coyote time & jump buffer
  if (p.grounded) p.coyoteTimer = 0.12;
  else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);

  if (p.jumpBuffer > 0) p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
  if (p.jumpBuffer > 0 && p.coyoteTimer > 0) {
    p.vy = 13.8;
    p.grounded = false;
    p.coyoteTimer = 0;
    p.jumpBuffer = 0;
    sound.playJump();
  }

  // Vertical gravity & Air-Slam landing shockwave
  p.vy -= 34 * dt;
  p.y += p.vy * dt;
  if (p.y <= 0) {
    p.y = 0;
    if (!p.grounded && p.slamming) {
      p.slamming = false;
      sound.playSlam();
      shakeAmount = Math.max(shakeAmount, 0.75);
      const titanBonus = (state.secretBuffs || []).includes('titan_greaves') ? 1.45 : 1.0;
      const slamR = 7.4 * p.areaMult * titanBonus;
      weaponSystem.spawnShockwave(p.x, p.z, slamR, 0xf59e0b, 0.36);
      for (const e of enemySystem.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d <= slamR + e.radius) {
          const n = safeNormalize2D(e.x - p.x, e.z - p.z);
          const hit = computeDamage((38 + state.level * 5) * titanBonus, p);
          enemySystem.damageEnemy(e, hit, n.x * 16, n.z * 16, false, state, wasm, 18, 'slam');
          state.weaponDamage.slam = (state.weaponDamage.slam || 0) + hit.amount;
        }
      }
      if (!state.inSecretChamber) {
        for (const b of arena.breakables) {
          if (b.alive && Math.hypot(b.x - p.x, b.z - p.z) <= slamR + b.radius) {
            weaponSystem.onDamageBreakable(b, 50);
          }
        }
      }
    }
    p.vy = 0;
    p.grounded = true;
  }

  // Obstacle & Arena perimeter collisions
  const obstacles = state.inSecretChamber ? [] : arena.obstacles;
  for (const ob of obstacles) {
    const dx = p.x - ob.x;
    const dz = p.z - ob.z;
    const minD = ob.radius + 0.78;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < minD) {
      p.x = ob.x + (dx / d) * minD;
      p.z = ob.z + (dz / d) * minD;
    }
  }
  const boundR = activeArenaRadius() - 0.9;
  const rad = Math.hypot(p.x, p.z);
  if (rad > boundR) {
    p.x = (p.x / rad) * boundR;
    p.z = (p.z / rad) * boundR;
  }

  // Facing & Animation
  if (move.len > 0.1) {
    const targetYaw = Math.atan2(move.x, move.z);
    let diff = targetYaw - p.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.yaw += diff * Math.min(1, 14 * dt);
  }

  if (heroVisual) {
    heroVisual.group.position.set(p.x, p.y, p.z);
    heroVisual.group.rotation.y = p.yaw;
    if (heroVisual.mixer) {
      heroVisual.mixer.update(dt);
      if (!p.grounded) assets.playAnim(heroVisual, 'jump');
      else if (move.len > 0.12) assets.playAnim(heroVisual, 'run');
      else assets.playAnim(heroVisual, 'idle');
    } else if (heroVisual.modelRoot.userData.proceduralLegs) {
      const [lL, lR] = heroVisual.modelRoot.userData.proceduralLegs;
      const swing = move.len > 0.1 ? Math.sin(time * 12) * 0.55 : 0;
      lL.rotation.x = swing;
      lR.rotation.x = -swing;
    }
  }
}

function updateObjectives(dt) {
  const p = state.player;
  let activeShrine = null;
  activeInteractTarget = null;

  if (state.inSecretChamber) {
    secretChamber.update(dt, totalTime);
    const ped = secretChamber.pedestal;
    const ex = secretChamber.exitPortal;
    if (ped && !secretChamber.state.buffClaimed && Math.hypot(p.x - ped.x, p.z - ped.z) <= ped.radius) {
      activeInteractTarget = { kind: 'secret_relic', ref: ped, prompt: `[E] Claim ${ped.buff.name}` };
    } else if (ex && Math.hypot(p.x - ex.x, p.z - ex.z) <= ex.radius) {
      activeInteractTarget = { kind: 'secret_exit', ref: ex, prompt: '[E] Return to Main Arena' };
    }
    ui.setInteractPrompt(activeInteractTarget ? activeInteractTarget.prompt : null);
    return null;
  }

  // Interactive POIs (Owl Statues, Lore Tablets, Secret Loading Zones)
  for (const owl of arena.owlStatues || []) {
    if (Math.hypot(p.x - owl.x, p.z - owl.z) <= owl.radius) {
      activeInteractTarget = { kind: 'owl', ref: owl, prompt: '[E] Owl Statue · Save & Heal' };
      break;
    }
  }
  if (!activeInteractTarget) {
    for (const lt of arena.loreTablets || []) {
      if (Math.hypot(p.x - lt.x, p.z - lt.z) <= lt.radius) {
        activeInteractTarget = { kind: 'lore', ref: lt, prompt: `[E] Read ${lt.lore.title}` };
        break;
      }
    }
  }
  if (!activeInteractTarget) {
    for (const sz of arena.secretZones || []) {
      if (canEnterSecretZone(secretChamber.state, state.stageIndex, sz.id, state.cheatsUsed) &&
          Math.hypot(p.x - sz.x, p.z - sz.z) <= sz.radius) {
        activeInteractTarget = { kind: 'secret_enter', ref: sz, prompt: '[E] Enter Hidden Secret Chamber' };
        break;
      }
    }
  }
  ui.setInteractPrompt(activeInteractTarget ? activeInteractTarget.prompt : null);

  // Charge Shrines
  for (const sh of arena.shrines) {
    if (sh.completed) continue;
    if (Math.hypot(p.x - sh.x, p.z - sh.z) <= sh.radius) {
      activeShrine = sh;
      sh.progress = Math.min(1, sh.progress + dt * 0.28);
      if (sh.progress >= 1) {
        sh.completed = true;
        state.shrineCount += 1;
        state.floorShrines = (state.floorShrines || 0) + 1;
        state.score = (state.score || 0) + 300;
        sound.playChest();
        weaponSystem.spawnShockwave(sh.x, sh.z, 7.5, 0xfde047, 0.45);
        p.hp = Math.min(p.maxHp, p.hp + 25);
        openUpgradeModal(true);
      }
    }
  }

  // Boss Altar early summon or timed spawn
  if (!state.bossSpawned) {
    const touchedAltar = arena.bossAltar && !arena.bossAltar.triggered &&
      Math.hypot(p.x - arena.bossAltar.x, p.z - arena.bossAltar.z) <= arena.bossAltar.radius;
    if (touchedAltar || state.stageElapsed >= BOSS_SPAWN_TIME) {
      if (arena.bossAltar) arena.bossAltar.triggered = true;
      enemySystem.spawnBoss(state, wasm);
    }
  }

  // Stage Portal transition
  if (state.portalActive && arena.portal) {
    if (Math.hypot(p.x - arena.portal.x, p.z - arena.portal.z) <= arena.portal.radius) {
      advanceStage();
    }
  }

  return activeShrine;
}

// Resize handling per threejs-scene-setup
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// WebGL context loss/restore safety
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
});

// Initial Title Scene Setup
arena.build(assets, 0);
rebuildHeroVisual();
heroPreview.setHero(state.heroId, false);
heroPreview.setActive(true);
ui.setMode('title', state);

// Initialize Rust/WASM Simulation Core (non-blocking graceful fallback)
WasmBridge.init().then((bridge) => {
  wasm = bridge;
  const ok = Boolean(bridge?.isReady());
  window.wasmReady = ok;
  window.wasmBridge = bridge;
  if (ok) {
    bridge.createWorld(state.heroId, state.difficulty);
    bridge.setArenaRadius(ARENA_RADIUS);
    ui.setModelStatus(`Rust/WASM Core v${bridge.version} active · Streaming CC0 3D models...`);
  }
});

// Preload CC0 KayKit GLB models asynchronously (non-blocking)
assets.preloadAll((done, total) => {
  const coreLabel = wasm?.isReady() ? `WASM v${wasm.version}` : 'JS Core';
  if (done < total) {
    ui.setModelStatus(`${coreLabel} · Streaming 3D GLB models (${done}/${total})...`);
  } else {
    ui.setModelStatus(`${coreLabel} · All ${total} CC0 3D GLB models ready!`);
    if (state.mode === 'title') {
      arena.build(assets, 0);
      rebuildHeroVisual();
      heroPreview.setHero(state.heroId, customHeroActive);
    } else if (heroVisual && !heroVisual.isGLB) {
      rebuildHeroVisual();
    }
  }
});

// Render loop using r187 THREE.Timer
const timer = new THREE.Timer();
timer.connect(document);

renderer.setAnimationLoop(() => {
  if (contextLost) return;
  timer.update();
  const dt = Math.min(Math.max(timer.getDelta(), 0), 0.1);
  totalTime += dt;

  // Poll Keyboard + Touch + Gamepad
  const moveInput = input.poll(dt, ui.joyVec);

  // Rolling FPS & Adaptive DPR controller
  fpsFrames += 1;
  fpsAccum += dt;
  perfHudTimer += dt;
  if (fpsAccum >= 0.5) {
    currentFps = fpsFrames / fpsAccum;
    fpsFrames = 0;
    fpsAccum = 0;
    if (ui.highQuality && state.mode === 'playing') {
      if (currentFps < 44) {
        lowFpsStreak += 1;
        if (lowFpsStreak >= 3 && currentDpr > 1.0) {
          currentDpr = currentDpr > 1.25 ? 1.25 : 1.0;
          renderer.setPixelRatio(currentDpr);
          lowFpsStreak = 0;
        }
      } else {
        lowFpsStreak = 0;
      }
    }
  }

  arena.update(dt, totalTime);

  if (state.mode === 'title') {
    const orbitA = totalTime * 0.24;
    camera.position.set(Math.cos(orbitA) * 24, 13.5, Math.sin(orbitA) * 24);
    camera.lookAt(0, 1.5, 0);
    if (heroVisual?.mixer) heroVisual.mixer.update(dt);
    heroPreview.update(dt);
  } else if (state.mode === 'playing') {
    state.elapsed += dt;
    state.stageElapsed += dt;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    if (state.buffs.rage > 0) state.buffs.rage = Math.max(0, state.buffs.rage - dt);
    if (state.buffs.shield > 0) state.buffs.shield = Math.max(0, state.buffs.shield - dt);
    if (state.buffs.freeze > 0) state.buffs.freeze = Math.max(0, state.buffs.freeze - dt);

    // Coarse single WASM step per frame
    if (wasm?.isReady()) {
      const t0 = performance.now();
      wasm.syncPlayerStats(state.player, state.buffs.rage > 0);
      wasm.step(dt, state.player.x, state.player.z);
      lastWasmMs = performance.now() - t0;
    }

    updatePlayer(dt, totalTime, moveInput);
    const activeShrine = updateObjectives(dt);

    if (!state.inSecretChamber) {
      arena.updateSunShadowAnchor(state.player.x, state.player.z);
      weaponSystem.update(dt, state, enemySystem.enemies, arena.breakables, wasm);
      enemySystem.update(dt, totalTime, state, arena.obstacles, wasm);
    } else {
      weaponSystem.update(dt, state, [], [], wasm);
    }

    // Top-down 2.5D follow camera + micro-shake
    shakeAmount = Math.max(0, shakeAmount - dt * 3.8);
    const sx = (Math.random() - 0.5) * shakeAmount;
    const sy = (Math.random() - 0.5) * shakeAmount;
    const desiredCamX = state.player.x + sx;
    const desiredCamY = 18.5 + state.player.y * 0.45 + sy;
    const desiredCamZ = state.player.z + 19.5;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, 7.5 * dt);
    camera.position.y += (desiredCamY - camera.position.y) * Math.min(1, 7.5 * dt);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, 7.5 * dt);
    camera.lookAt(state.player.x, state.player.y + 1.1, state.player.z - 0.8);

    ui.updateHUD(
      dt,
      state,
      enemySystem.boss,
      activeShrine,
      camera,
      arena,
      enemySystem.enemies,
      activeArenaRadius()
    );
  }

  renderer.render(scene, camera);

  if (perfHudTimer >= 0.25) {
    perfHudTimer = 0;
    ui.updatePerfHud(currentFps, renderer.info.render.calls, lastWasmMs, currentDpr);
  }
});
