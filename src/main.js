// Relic Bonk 3D — Main Three.js r187 Entry Point, 8-Floor Loop & Save Manager

import * as THREE from 'three';
import { ARENA_RADIUS, BOSS_SPAWN_TIME, HEROES, STAGES } from './config.js';
import {
  createInitialState,
  xpForLevel,
  rollUpgrades,
  applyUpgrade,
  safeNormalize2D,
  computeDamage,
  loadProfile,
  saveBestStats,
  buyMetaUpgrade,
  saveActiveRun,
  loadActiveRun,
  clearActiveRun,
  restoreStateFromSave,
  exportSaveData,
  importSaveData,
} from './state.js';
import { SoundEngine } from './audio.js';
import { AssetManager } from './assets.js';
import { ArenaBuilder } from './arena.js';
import { WeaponSystem } from './weapons.js';
import { EnemySystem } from './enemies.js';
import { UIManager } from './ui.js';

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.2, 320);
camera.position.set(0, 18, 22);
camera.lookAt(0, 1, 0);

// Expose for smoke testing & debugging per threejs-scene-setup
Object.assign(window, { renderer, scene, camera });

const sound = new SoundEngine();
const assets = new AssetManager();
const arena = new ArenaBuilder(scene);

let state = createInitialState('knight');
let heroVisual = null;
let heroRing = null;
let shakeAmount = 0;
let totalTime = 0;
let contextLost = false;
let customHeroActive = false;

const keys = new Set();

function bankUnbankedGold() {
  const unbanked = Math.max(0, state.gold - (state.bankedGold || 0));
  state.bankedGold = state.gold;
  saveBestStats(state, unbanked);
}

const ui = new UIManager({
  onSelectHero(heroId) {
    state.heroId = heroId;
    rebuildHeroVisual();
  },
  onStart(heroId) {
    sound.unlock();
    clearActiveRun();
    startNewRun(heroId);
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
    weaponSystem.clear();
    enemySystem.clear();
    arena.build(assets, state.stageIndex);
    rebuildHeroVisual();
    ui.setMode('playing', state);
    const st = STAGES[state.stageIndex % STAGES.length];
    ui.showToast(`Resumed Floor ${state.stageIndex + 1}/${STAGES.length}: ${st.name}`, 2500);
  },
  onDiscardSave() {
    clearActiveRun();
    ui.refreshTitleMeta();
    ui.showToast('Saved run discarded.');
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
      a.download = 'relic_bonk_3d_save.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      ui.showToast('Save exported as relic_bonk_3d_save.json');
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
    startNewRun(state.heroId);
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
      ui.setMode('paused', state);
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      ui.setMode('playing', state);
    }
  },
  onMuteToggle(muted) {
    sound.setMuted(muted);
  },
  onQualityToggle(high) {
    renderer.shadowMap.enabled = high;
    arena.setShadowsEnabled(high);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1.0));
  },
  onPickUpgrade(idx) {
    if (state.mode !== 'levelup' && state.mode !== 'chest') return;
    const choice = state.pendingChoices[idx];
    if (!choice) return;
    applyUpgrade(state, choice);
    state.pendingChoices = [];
    state.mode = 'playing';
    saveActiveRun(state);
    ui.setMode('playing', state);
    ui.showToast(`Equipped ${choice.name}!`, 1700);
  },
  async onUploadCustomGLB(file) {
    try {
      ui.setModelStatus(`Loading ${file.name}...`);
      await assets.loadCustomHeroGLB(file);
      customHeroActive = true;
      rebuildHeroVisual();
      ui.setModelStatus(`Custom Sketchfab GLB active: ${file.name}`);
      ui.showToast(`Loaded custom 3D model: ${file.name}`);
    } catch {
      ui.setModelStatus('Could not parse GLB — using KayKit CC0 models.');
      ui.showToast('Invalid .glb file');
    }
  },
  onActionJump() {
    if (state.mode === 'playing') state.player.jumpBuffer = 0.14;
  },
  onActionDash() {
    if (state.mode === 'playing') tryDash();
  },
  onActionSlam() {
    if (state.mode === 'playing') trySlam();
  },
});

const enemySystem = new EnemySystem(scene, assets, sound, {
  onDamageNumber(x, y, z, amount, isCrit, isSuperCrit, isFrost) {
    ui.spawnDamageNumber(x, y, z, amount, isCrit, isSuperCrit, isFrost, camera);
  },
  onBossSpawn(boss) {
    shakeAmount = Math.max(shakeAmount, 0.9);
    ui.showToast(`⚠️ ${boss.name} has entered Floor ${state.stageIndex + 1}!`, 3000);
  },
  onEnemyKilled(enemy) {
    state.kills += 1;
    state.combo += 1;
    state.comboTimer = 3.0;
    if (enemy.isBoss) {
      state.bossDefeated = true;
      state.portalActive = true;
      enemySystem.magnetizeAllXP();
      arena.spawnPortal(enemy.x, enemy.z);
      shakeAmount = 1.2;
      const nextMsg = state.stageIndex + 1 >= STAGES.length
        ? '🏆 Eternal Bonklord Defeated! Enter the Portal for Victory!'
        : `🏆 Boss Defeated! Enter the Blue Portal to Floor ${state.stageIndex + 2}!`;
      ui.showToast(nextMsg, 3600);
    }
  },
  onPlayerHit(damage, pushX, pushZ) {
    const p = state.player;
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
      p.hp = 0;
      state.mode = 'gameover';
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
      enemySystem.triggerNuke(state);
      ui.showToast('💥 NUCLEAR BONK!');
    }
  },
});

const weaponSystem = new WeaponSystem(
  scene,
  sound,
  (enemy, hit, kbX, kbZ, isFrost) => {
    enemySystem.damageEnemy(enemy, hit, kbX, kbZ, isFrost);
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

function returnToTitle() {
  weaponSystem.clear();
  enemySystem.clear();
  state = createInitialState(state.heroId);
  state.mode = 'title';
  arena.build(assets, 0);
  rebuildHeroVisual();
  ui.setMode('title', state);
}

function rebuildHeroVisual() {
  if (heroVisual) scene.remove(heroVisual.group);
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

function startNewRun(heroId) {
  state = createInitialState(heroId);
  state.mode = 'playing';
  weaponSystem.clear();
  enemySystem.clear();
  arena.build(assets, 0);
  rebuildHeroVisual();
  saveActiveRun(state);
  ui.setMode('playing', state);
  ui.showToast(`Floor 1/${STAGES.length}: ${STAGES[0].name}`, 2400);
}

function advanceStage() {
  if (state.stageIndex + 1 >= STAGES.length) {
    state.mode = 'victory';
    bankUnbankedGold();
    clearActiveRun();
    ui.setMode('victory', state);
    sound.playLevelUp();
    return;
  }
  state.stageIndex += 1;
  state.stageElapsed = 0;
  state.bossSpawned = false;
  state.bossDefeated = false;
  state.portalActive = false;
  state.player.x = 0;
  state.player.y = 0;
  state.player.z = 12;
  state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.round(state.player.maxHp * 0.45));
  state.player.shield = state.player.maxShield;

  weaponSystem.clear();
  enemySystem.clear();
  arena.build(assets, state.stageIndex);
  bankUnbankedGold();
  saveActiveRun(state);
  sound.playLevelUp();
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
  state.pendingChoices = rollUpgrades(state, 3);
  state.mode = isChest ? 'chest' : 'levelup';
  ui.showUpgradeModal(state.pendingChoices, isChest);
  ui.setMode(state.mode, state);
}

function tryDash() {
  const p = state.player;
  if (p.dashCooldown > 0) return;
  p.dashTimer = 0.22;
  p.dashCooldown = Math.max(0.65, 1.35 / p.moveSpeedMult);
  p.invulnTimer = Math.max(p.invulnTimer, 0.28);
  sound.playDash();
  weaponSystem.spawnShockwave(p.x, p.z, 2.2, 0x38bdf8, 0.22);
}

function trySlam() {
  const p = state.player;
  if (p.grounded || p.slamming) return;
  p.slamming = true;
  p.vy = -30;
}

function updatePlayer(dt, time) {
  const p = state.player;
  let ix = 0;
  let iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;

  // Add touch joystick input
  if (Math.hypot(ui.joyVec.x, ui.joyVec.y) > 0.08) {
    ix += ui.joyVec.x;
    iz += ui.joyVec.y;
  }

  const move = safeNormalize2D(ix, iz);
  const moveSpeed = p.speed * p.moveSpeedMult * (p.dashTimer > 0 ? 2.65 : 1.0);

  if (p.dashTimer > 0) p.dashTimer -= dt;
  if (p.dashCooldown > 0) p.dashCooldown -= dt;
  if (p.invulnTimer > 0) p.invulnTimer -= dt;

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
      const slamR = 7.2 * p.areaMult;
      weaponSystem.spawnShockwave(p.x, p.z, slamR, 0xf59e0b, 0.36);
      for (const e of enemySystem.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d <= slamR + e.radius) {
          const n = safeNormalize2D(e.x - p.x, e.z - p.z);
          const hit = computeDamage(36 + state.level * 5, p);
          enemySystem.damageEnemy(e, hit, n.x * 16, n.z * 16);
        }
      }
      for (const b of arena.breakables) {
        if (b.alive && Math.hypot(b.x - p.x, b.z - p.z) <= slamR + b.radius) {
          weaponSystem.onDamageBreakable(b, 50);
        }
      }
    }
    p.vy = 0;
    p.grounded = true;
  }

  // Obstacle & Arena perimeter collisions
  for (const ob of arena.obstacles) {
    const dx = p.x - ob.x;
    const dz = p.z - ob.z;
    const minD = ob.radius + 0.78;
    const d = Math.hypot(dx, dz);
    if (d > 1e-4 && d < minD) {
      p.x = ob.x + (dx / d) * minD;
      p.z = ob.z + (dz / d) * minD;
    }
  }
  const rad = Math.hypot(p.x, p.z);
  if (rad > ARENA_RADIUS - 0.9) {
    p.x = (p.x / rad) * (ARENA_RADIUS - 0.9);
    p.z = (p.z / rad) * (ARENA_RADIUS - 0.9);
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

  // Charge Shrines
  for (const sh of arena.shrines) {
    if (sh.completed) continue;
    if (Math.hypot(p.x - sh.x, p.z - sh.z) <= sh.radius) {
      activeShrine = sh;
      sh.progress = Math.min(1, sh.progress + dt * 0.28);
      if (sh.progress >= 1) {
        sh.completed = true;
        state.shrineCount += 1;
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
      enemySystem.spawnBoss(state);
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

// Keyboard Controls
window.addEventListener('keydown', e => {
  keys.add(e.code);
  if (state.mode === 'playing') {
    if (e.code === 'Space') { e.preventDefault(); state.player.jumpBuffer = 0.14; }
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') tryDash();
    else if (e.code === 'KeyC' || e.code === 'ControlLeft') trySlam();
    else if (e.code === 'KeyR') { clearActiveRun(); startNewRun(state.heroId); }
    else if (e.code === 'Escape' || e.code === 'KeyP') {
      state.mode = 'paused';
      ui.setMode('paused', state);
    }
  } else if (state.mode === 'paused') {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      state.mode = 'playing';
      ui.setMode('playing', state);
    }
  } else if (state.mode === 'levelup' || state.mode === 'chest') {
    if (e.code === 'Digit1') ui.handlers.onPickUpgrade(0);
    else if (e.code === 'Digit2') ui.handlers.onPickUpgrade(1);
    else if (e.code === 'Digit3') ui.handlers.onPickUpgrade(2);
  }
});

window.addEventListener('keyup', e => keys.delete(e.code));

// Resize handling per threejs-scene-setup
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// WebGL context loss/restore safety
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  contextLost = true;
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
});

// Initial Title Scene Setup
arena.build(assets, 0);
rebuildHeroVisual();
ui.setMode('title', state);

// Preload CC0 KayKit GLB models asynchronously (non-blocking)
assets.preloadAll((done, total) => {
  if (done < total) {
    ui.setModelStatus(`Streaming 3D GLB models (${done}/${total})...`);
  } else {
    ui.setModelStatus(`All ${total} CC0 3D GLB models ready! (Or upload custom Sketchfab .glb)`);
    if (state.mode === 'title') {
      arena.build(assets, 0);
      rebuildHeroVisual();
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

  arena.update(dt, totalTime);

  if (state.mode === 'title') {
    const orbitA = totalTime * 0.28;
    camera.position.set(Math.cos(orbitA) * 20, 11.5, Math.sin(orbitA) * 20);
    camera.lookAt(0, 1.5, 0);
    if (heroVisual?.mixer) heroVisual.mixer.update(dt);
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

    updatePlayer(dt, totalTime);
    const activeShrine = updateObjectives(dt);
    weaponSystem.update(dt, state, enemySystem.enemies, arena.breakables);
    enemySystem.update(dt, totalTime, state, arena.obstacles);

    // Smooth camera follow + micro-shake
    shakeAmount = Math.max(0, shakeAmount - dt * 3.8);
    const sx = (Math.random() - 0.5) * shakeAmount;
    const sy = (Math.random() - 0.5) * shakeAmount;
    const desiredCamX = state.player.x + sx;
    const desiredCamY = 17.5 + state.player.y * 0.45 + sy;
    const desiredCamZ = state.player.z + 18.5;
    camera.position.x += (desiredCamX - camera.position.x) * Math.min(1, 7.5 * dt);
    camera.position.y += (desiredCamY - camera.position.y) * Math.min(1, 7.5 * dt);
    camera.position.z += (desiredCamZ - camera.position.z) * Math.min(1, 7.5 * dt);
    camera.lookAt(state.player.x, state.player.y + 1.1, state.player.z - 0.8);

    ui.updateHUD(dt, state, enemySystem.boss, activeShrine, camera, arena, enemySystem.enemies);
  }

  renderer.render(scene, camera);
});
