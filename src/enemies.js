// Relic Bonk 3D v2.5.0 — Instanced Drops/Particles, Anti-One-Shot 3-Phase Bosses, Parry & Just-Dodge

import * as THREE from 'three';
import { ARENA_RADIUS, STAGES, DIFFICULTIES } from './config.js';
import { safeNormalize2D } from './state.js';
import { disposeObject } from './dispose.js';

const ARCHETYPES = {
  minion: { key: 'enemy_minion', hp: 38, speed: 5.4, dmg: 9, radius: 0.78, scale: 0.95, xp: 5 },
  rogue: { key: 'enemy_rogue', hp: 32, speed: 7.4, dmg: 11, radius: 0.75, scale: 0.92, xp: 7 },
  mage: { key: 'enemy_mage', hp: 48, speed: 4.3, dmg: 13, radius: 0.82, scale: 1.0, xp: 10, ranged: true },
  warrior: { key: 'enemy_warrior', hp: 104, speed: 4.2, dmg: 17, radius: 1.05, scale: 1.2, xp: 16 },
};

const MAX_PARTICLES = 256;
const MAX_SHARDS = 256;

export class EnemySystem {
  constructor(scene, assets, sound, callbacks) {
    this.scene = scene;
    this.assets = assets;
    this.sound = sound;
    this.callbacks = callbacks;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.enemies = [];
    this.enemyProjectiles = [];
    this.telegraphs = [];
    this.pickups = [];
    this.particles = [];

    this.nextId = 1;
    this.spawnTimer = 0.6;
    this.boss = null;
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();

    // Shared geometries & cached materials (zero per-hit allocation)
    this.geoShard = new THREE.OctahedronGeometry(0.32, 0);
    this.geoOrb = new THREE.IcosahedronGeometry(0.36, 0);
    this.geoParticle = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    this.geoTelegraph = new THREE.RingGeometry(0.2, 1.0, 28);
    this.geoTelegraph.rotateX(-Math.PI / 2);
    this.geoCircle = new THREE.CircleGeometry(1, 24);
    this.geoCircle.rotateX(-Math.PI / 2);

    this._matCache = new Map();
    this._sharedSet = new Set([
      this.geoShard,
      this.geoOrb,
      this.geoParticle,
      this.geoTelegraph,
      this.geoCircle,
    ]);

    this._initInstancedPools();
  }

  _getBasicMat(hex) {
    let m = this._matCache.get(hex);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: hex });
      this._matCache.set(hex, m);
      this._sharedSet.add(m);
    }
    return m;
  }

  _initInstancedPools() {
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this._sharedSet.add(pMat);
    this.particleInstanced = new THREE.InstancedMesh(this.geoParticle, pMat, MAX_PARTICLES);
    this.particleInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleInstanced.count = 0;
    this.particleInstanced.frustumCulled = false;
    this.root.add(this.particleInstanced);

    const sMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this._sharedSet.add(sMat);
    this.shardInstanced = new THREE.InstancedMesh(this.geoShard, sMat, MAX_SHARDS);
    this.shardInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardInstanced.count = 0;
    this.shardInstanced.frustumCulled = false;
    this.root.add(this.shardInstanced);
  }

  clear() {
    for (const e of this.enemies) {
      if (e.visual?.mixer) {
        e.visual.mixer.stopAllAction();
        e.visual.mixer.uncacheRoot(e.visual.modelRoot);
      }
    }
    const preserve = new Set([...this._sharedSet, ...(this.assets?.sharedResources || [])]);
    for (let i = this.root.children.length - 1; i >= 0; i--) {
      const child = this.root.children[i];
      if (child === this.particleInstanced || child === this.shardInstanced) continue;
      disposeObject(child, preserve);
      this.root.remove(child);
    }
    this.enemies = [];
    this.enemyProjectiles = [];
    this.telegraphs = [];
    this.pickups = [];
    this.particles = [];
    this.particleInstanced.count = 0;
    this.shardInstanced.count = 0;
    this.boss = null;
    this.spawnTimer = 0.6;
  }

  spawnParticles(x, y, z, colorHex, count = 7) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: 3.5 + Math.random() * 4.5,
        vz: Math.sin(ang) * spd,
        color: colorHex,
        life: 0.42 + Math.random() * 0.2,
      });
    }
  }

  spawnPickup(x, z, type, value = 5) {
    if (type === 'xp' || type === 'gold') {
      const col = type === 'gold'
        ? 0xfbbf24
        : value >= 14 ? 0xe879f9 : value >= 9 ? 0x38bdf8 : 0x4ade80;
      this.pickups.push({ mesh: null, instanced: true, color: col, x, z, type, value, age: 0, collected: false });
      return;
    }

    let mesh;
    if (type === 'chest') {
      mesh = this.assets.createPropInstance('prop_chest', 1.45);
    } else {
      const pCols = {
        magnet: 0x38bdf8,
        rage: 0xef4444,
        shield: 0x22c55e,
        freeze: 0x67e8f9,
        nuke: 0xfbbf24,
      };
      mesh = new THREE.Mesh(this.geoShard, this._getBasicMat(pCols[type] || 0xfbbf24));
      mesh.scale.setScalar(1.65);
    }
    mesh.position.set(x, type === 'chest' ? 0 : 0.75, z);
    this.root.add(mesh);
    this.pickups.push({ mesh, instanced: false, x, z, type, value, age: 0, collected: false });
  }

  spawnEnemy(typeName, state, isElite = false) {
    const cap = Math.min(82, 62 + state.stageIndex * 3);
    if (this.enemies.length >= cap) return null;
    const arch = ARCHETYPES[typeName] || ARCHETYPES.minion;
    const stage = STAGES[state.stageIndex % STAGES.length];
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.vanguard;
    const stageScale = stage.enemyScale;
    const timeScale = 1 + state.stageElapsed * 0.014;
    const floorSpeedBoost = 1 + state.stageIndex * 0.045;

    const ang = Math.random() * Math.PI * 2;
    const dist = 22 + Math.random() * 16;
    let sx = state.player.x + Math.cos(ang) * dist;
    let sz = state.player.z + Math.sin(ang) * dist;
    const rad = Math.hypot(sx, sz);
    if (rad > ARENA_RADIUS - 4) {
      sx = (sx / rad) * (ARENA_RADIUS - 4);
      sz = (sz / rad) * (ARENA_RADIUS - 4);
    }

    const scale = arch.scale * (isElite ? 1.42 : 1.0);
    const visual = this.assets.createCharacterInstance(arch.key, scale);
    visual.group.position.set(sx, 0, sz);
    this.assets.playAnim(visual, 'run');

    if (isElite) {
      const aura = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.1, 6, 20),
        this._getBasicMat(0xfbbf24)
      );
      aura.rotation.x = Math.PI / 2;
      aura.position.y = 0.12;
      visual.group.add(aura);
    }

    this.root.add(visual.group);

    const maxHp = Math.round(arch.hp * stageScale * timeScale * diff.enemyHpMult * (isElite ? 4.2 : 1.0));
    const dmgScale = (1 + (stageScale - 1) * 0.55) * diff.enemyDmgMult;
    const enemy = {
      id: this.nextId++,
      type: typeName,
      isElite,
      isBoss: false,
      visual,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      yaw: 0,
      radius: arch.radius * (isElite ? 1.3 : 1.0),
      speed: arch.speed * floorSpeedBoost * (isElite ? 1.08 : 1.0),
      damage: Math.max(4, Math.round(arch.dmg * dmgScale)),
      hp: maxHp,
      maxHp,
      xp: Math.round(arch.xp * (1 + state.stageIndex * 0.25) * (isElite ? 4 : 1)),
      ranged: Boolean(arch.ranged),
      shootTimer: Math.max(1.4, 2.5 - state.stageIndex * 0.12) + Math.random() * 1.1,
      chillTimer: 0,
      alive: true,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  spawnBoss(state, wasm = null) {
    if (this.boss && this.boss.alive) return;
    const stage = STAGES[state.stageIndex % STAGES.length];
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.vanguard;
    const bossScale = 2.35 + Math.min(0.65, state.stageIndex * 0.08);
    const visual = this.assets.createCharacterInstance('enemy_warrior', bossScale);
    const sx = state.player.x;
    const sz = Math.max(-ARENA_RADIUS + 12, state.player.z - 28);
    visual.group.position.set(sx, 0, sz);
    this.assets.playAnim(visual, 'run');

    const crown = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.2, 8, 28),
      this._getBasicMat(stage.runeGlow)
    );
    crown.rotation.x = Math.PI / 2;
    crown.position.y = 0.2;
    visual.group.add(crown);

    const staggerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.14, 6, 24),
      this._getBasicMat(0xfde047)
    );
    staggerHalo.rotation.x = Math.PI / 2;
    staggerHalo.position.y = 4.9;
    staggerHalo.visible = false;
    visual.group.add(staggerHalo);

    this.root.add(visual.group);

    const wasmMaxHp = wasm?.spawnBoss?.(stage.floor);
    const maxHp = wasmMaxHp || Math.round(2400 * (stage.bossHpMult || stage.enemyScale) * diff.enemyHpMult);
    const dmgScale = (1 + (stage.enemyScale - 1) * 0.48) * diff.enemyDmgMult;

    this.boss = {
      id: this.nextId++,
      type: 'boss',
      name: stage.bossName || 'Bone Warlord',
      isElite: true,
      isBoss: true,
      visual,
      crown,
      staggerHalo,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      yaw: 0,
      radius: 2.35,
      speed: 5.2 + state.stageIndex * 0.32,
      damage: Math.round(24 * dmgScale),
      hp: maxHp,
      maxHp,
      phase: 1,
      staggered: false,
      invuln: false,
      xp: 120 + state.stageIndex * 45,
      slamTimer: 3.4,
      novaTimer: 5.0,
      bossBolts: stage.bossBolts || 10,
      bossSlamCount: stage.bossSlamCount || 1,
      chillTimer: 0,
      alive: true,
    };
    this.enemies.push(this.boss);
    state.bossSpawned = true;
    state.bossPhase = 1;
    this.sound.playBossSpawn();
    this.callbacks.onBossSpawn?.(this.boss);
  }

  damageEnemy(enemy, hit, kbX = 0, kbZ = 0, isFrost = false, state = null, wasm = null, postureDmg = 8, weaponId = 'melee') {
    if (!enemy || !enemy.alive) return;

    let applied = hit.amount;
    let blockedByShield = false;
    let killed = false;

    if (enemy.isBoss) {
      const postureMult = state?.postureBonusMult || 1.0;
      const bossRes = wasm?.applyBossHit?.(hit.amount, postureDmg * postureMult);
      if (bossRes) {
        applied = Math.round(bossRes.appliedDmg);
        blockedByShield = bossRes.blockedByPhaseShield;
        killed = bossRes.killed;
        enemy.hp = killed ? 0 : Math.max(1, enemy.hp - applied);
        if (bossRes.phaseChanged > 0) {
          enemy.phase = bossRes.phaseChanged;
          if (state) state.bossPhase = bossRes.phaseChanged;
          this.sound.playBossPhase?.();
          this.spawnParticles(enemy.x, 2.2, enemy.z, 0xef4444, 28);
          this.callbacks.onBossPhaseChange?.(enemy, bossRes.phaseChanged);
        }
        if (bossRes.staggeredNow) {
          this.sound.playParry?.();
          this.spawnParticles(enemy.x, 4.2, enemy.z, 0xfde047, 18);
          this.callbacks.onBossStagger?.(enemy);
        }
      } else {
        // JS fallback anti-one-shot cap (8% max HP per hit unless 1-Hit Kill cheat)
        const cap = state?.cheats?.oneHitKill ? enemy.maxHp : Math.round(enemy.maxHp * 0.08);
        applied = Math.min(hit.amount, cap);
        enemy.hp -= applied;
        killed = enemy.hp <= 0;
      }
    } else {
      if (state?.cheats?.oneHitKill) applied = enemy.maxHp + 999;
      enemy.hp -= applied;
      killed = enemy.hp <= 0;
    }

    if (state && applied > 0) {
      state.damageByWeapon[weaponId] = (state.damageByWeapon[weaponId] || 0) + applied;
    }

    if (blockedByShield) {
      this.callbacks.onDamageNumber?.(enemy.x, 4.5, enemy.z, 0, false, false, false, 'PHASE SHIELD');
      return;
    }

    const kbResist = enemy.isBoss ? 0.06 : enemy.isElite ? 0.35 : 1.0;
    enemy.vx += kbX * kbResist;
    enemy.vz += kbZ * kbResist;
    enemy.visual.hitFlashTimer = 0.12;

    this.sound.playBonk(hit.isCrit);
    this.callbacks.onDamageNumber?.(enemy.x, enemy.isBoss ? 4.2 : 2.1, enemy.z, applied, hit.isCrit, hit.isSuperCrit, isFrost);

    if (killed) {
      enemy.alive = false;
      if (enemy.visual?.mixer) {
        enemy.visual.mixer.stopAllAction();
        enemy.visual.mixer.uncacheRoot(enemy.visual.modelRoot);
      }
      const preserve = new Set([...this._sharedSet, ...(this.assets?.sharedResources || [])]);
      disposeObject(enemy.visual.group, preserve);
      this.root.remove(enemy.visual.group);
      this.spawnParticles(enemy.x, 1.2, enemy.z, enemy.isBoss ? 0xef4444 : 0xfbbf24, enemy.isBoss ? 28 : 7);

      this.spawnPickup(enemy.x, enemy.z, 'xp', enemy.xp);
      const goldVal = Math.round((enemy.isBoss ? 45 : enemy.isElite ? 18 : 6) * (1 + (enemy.isBoss ? 0.3 : 0)));
      if (Math.random() < 0.28 || enemy.isElite || enemy.isBoss) {
        this.spawnPickup(enemy.x + 0.6, enemy.z - 0.5, 'gold', goldVal);
      }
      if (enemy.isElite || enemy.isBoss) {
        this.spawnPickup(enemy.x - 0.8, enemy.z + 0.8, 'chest', 1);
      }

      this.callbacks.onEnemyKilled?.(enemy);
    }
  }

  triggerNuke(state, wasm = null) {
    for (const e of this.enemies) {
      if (!e.alive || e.isBoss) continue;
      this.damageEnemy(e, { amount: e.maxHp + 999, isCrit: true, isSuperCrit: true }, 0, 0, false, state, wasm, 0, 'nuke');
    }
  }

  update(dt, time, state, obstacles, wasm = null) {
    const p = state.player;
    const frozen = state.buffs.freeze > 0;
    const stage = STAGES[state.stageIndex % STAGES.length];
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.vanguard;

    // 1. Wave Spawner (paused inside Secret Chamber)
    if (!frozen && !state.inSecretChamber) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const baseRate = Math.max(0.24, (1.32 - state.stageElapsed * 0.009) / (stage.spawnRateMult || 1));
        this.spawnTimer = baseRate;
        const batch = state.stageIndex >= 5 ? 4 : state.stageElapsed > 36 || state.stageIndex >= 2 ? 3 : 2;
        const floorBonus = state.stageIndex * 9;
        for (let i = 0; i < batch; i++) {
          const r = Math.random();
          let type = 'minion';
          if (state.stageElapsed + floorBonus > 16 && r > 0.62) type = 'rogue';
          if (state.stageElapsed + floorBonus > 30 && r > 0.78) type = 'mage';
          if (state.stageElapsed + floorBonus > 44 && r > 0.88) type = 'warrior';
          const eliteChance = stage.eliteChance || 0.05;
          const isElite = (state.stageElapsed > 20 || state.stageIndex >= 3) && Math.random() < eliteChance;
          this.spawnEnemy(type, state, isElite);
        }
      }
    }

    // 2. Update enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.isBoss && e.staggerHalo) {
        e.staggerHalo.visible = Boolean(state.bossStaggered);
        e.staggerHalo.rotation.z += dt * 4.2;
      }

      const bossStaggerFreeze = e.isBoss && state.bossStaggered;
      if (e.visual.mixer && !frozen && !bossStaggerFreeze) {
        e.visual.mixer.update(dt * (e.chillTimer > 0 ? 0.55 : 1.0));
      }

      if (e.visual.hitFlashTimer > 0) {
        e.visual.hitFlashTimer -= dt;
        const s = 1 + (e.visual.hitFlashTimer / 0.12) * 0.16;
        e.visual.group.scale.set(s, 1 / s * 0.95 + 0.05, s);
      } else {
        e.visual.group.scale.set(1, 1, 1);
      }

      if (e.chillTimer > 0) e.chillTimer -= dt;

      const toP = safeNormalize2D(p.x - e.x, p.z - e.z);
      const speedMult = (frozen || bossStaggerFreeze) ? 0 : e.chillTimer > 0 ? 0.55 : 1.0;

      let moveFactor = 1.0;
      if (e.ranged && toP.len < 13) moveFactor = 0.2;

      e.vx *= Math.exp(-8 * dt);
      e.vz *= Math.exp(-8 * dt);

      e.x += (toP.x * e.speed * speedMult * moveFactor + e.vx) * dt;
      e.z += (toP.z * e.speed * speedMult * moveFactor + e.vz) * dt;

      for (let j = i - 1; j >= Math.max(0, i - 10); j--) {
        const o = this.enemies[j];
        if (!o.alive) continue;
        const dx = e.x - o.x;
        const dz = e.z - o.z;
        const minDist = e.radius + o.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-4 && dSq < minDist * minDist) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) * 0.45;
          e.x += (dx / d) * push;
          e.z += (dz / d) * push;
        }
      }

      for (const ob of obstacles) {
        const dx = e.x - ob.x;
        const dz = e.z - ob.z;
        const minD = e.radius + ob.radius;
        const d = Math.hypot(dx, dz);
        if (d > 1e-4 && d < minD) {
          e.x = ob.x + (dx / d) * minD;
          e.z = ob.z + (dz / d) * minD;
        }
      }
      const distCenter = Math.hypot(e.x, e.z);
      if (distCenter > ARENA_RADIUS - e.radius) {
        e.x = (e.x / distCenter) * (ARENA_RADIUS - e.radius);
        e.z = (e.z / distCenter) * (ARENA_RADIUS - e.radius);
      }

      e.visual.group.position.set(e.x, 0, e.z);
      if (toP.len > 0.1) {
        e.yaw = Math.atan2(toP.x, toP.z);
        e.visual.group.rotation.y = e.yaw;
      }

      if (!e.visual.isGLB && e.visual.modelRoot.userData.proceduralLegs && !frozen && !bossStaggerFreeze) {
        const [lL, lR] = e.visual.modelRoot.userData.proceduralLegs;
        const swing = Math.sin(time * 9 + e.id) * 0.45;
        lL.rotation.x = swing;
        lR.rotation.x = -swing;
      }

      // Mage ranged attack
      if (e.ranged && !frozen) {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && toP.len < 26) {
          e.shootTimer = Math.max(1.8, 3.1 - state.stageIndex * 0.14);
          const orbSpd = (11.5 + state.stageIndex * 0.55) * diff.bossTelegraphSpeed;
          this._spawnEnemyOrb(e.x, e.z, toP.x * orbSpd, toP.z * orbSpd, e.damage, 0xc084fc);
        }
      }

      // Boss special attacks (phase 2 & 3 escalate cadence)
      if (e.isBoss && !frozen && !bossStaggerFreeze && !state.bossInvuln) {
        const phaseSpeed = e.phase === 3 ? 1.32 : e.phase === 2 ? 1.15 : 1.0;
        e.slamTimer -= dt * phaseSpeed;
        if (e.slamTimer <= 0) {
          e.slamTimer = Math.max(2.5, 4.7 - state.stageIndex * 0.24);
          const slamCount = (e.bossSlamCount || 1) + (e.phase >= 3 ? 1 : 0);
          const baseDelay = Math.max(0.75, (1.15 - state.stageIndex * 0.04) / diff.bossTelegraphSpeed);
          for (let s = 0; s < slamCount; s++) {
            const ang = (s / Math.max(1, slamCount - 1)) * Math.PI * 2 + time;
            const offR = s === 0 ? 0 : 6.2;
            const tx = p.x + Math.cos(ang) * offR;
            const tz = p.z + Math.sin(ang) * offR;
            this._spawnBossTelegraph(tx, tz, 5.2 + state.stageIndex * 0.12, baseDelay + s * 0.18, e.damage * 1.35);
          }
        }
        e.novaTimer -= dt * phaseSpeed;
        if (e.novaTimer <= 0) {
          e.novaTimer = Math.max(3.3, 6.0 - state.stageIndex * 0.28);
          const bolts = (e.bossBolts || 10) + (e.phase - 1) * 3;
          const orbSpd = (12.2 + state.stageIndex * 0.65) * diff.bossTelegraphSpeed;
          for (let b = 0; b < bolts; b++) {
            const a = (b / bolts) * Math.PI * 2 + time;
            this._spawnEnemyOrb(e.x, e.z, Math.cos(a) * orbSpd, Math.sin(a) * orbSpd, e.damage, 0xef4444);
          }
        }
      }

      // Contact damage or Just-Dodge graze
      if (p.y < 1.35 && toP.len < e.radius + 0.85) {
        if (p.dashTimer > 0 && wasm?.confirmJustDodge?.()) {
          this.callbacks.onJustDodge?.();
        } else {
          this.callbacks.onPlayerHit?.(e.damage, -toP.x, -toP.z);
        }
      }
    }

    // 3. Enemy & Reflected Projectiles (with Parry Deflect!)
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life -= dt;
      ep.x += ep.vx * dt;
      ep.z += ep.vz * dt;
      ep.mesh.position.set(ep.x, 1.1, ep.z);
      let remove = ep.life <= 0;

      if (!remove && ep.reflected) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ep.x, e.z - ep.z) < e.radius + 0.9) {
            this.damageEnemy(e, { amount: Math.round(ep.damage * 2.2), isCrit: true, isSuperCrit: false }, ep.vx * 0.2, ep.vz * 0.2, false, state, wasm, 35, 'parry');
            remove = true;
            break;
          }
        }
      } else if (!remove && p.y < 1.6 && Math.hypot(ep.x - p.x, ep.z - p.z) < (p.parryActive ? 2.4 : 0.98)) {
        if (p.parryActive) {
          ep.reflected = true;
          ep.vx = -ep.vx * 1.55;
          ep.vz = -ep.vz * 1.55;
          ep.life = 2.4;
          ep.mesh.material = this._getBasicMat(0x38bdf8);
          this.callbacks.onParrySuccess?.(ep.x, ep.z);
        } else if (p.dashTimer > 0 && wasm?.confirmJustDodge?.()) {
          this.callbacks.onJustDodge?.();
          remove = true;
        } else {
          this.callbacks.onPlayerHit?.(ep.damage, ep.vx * 0.1, ep.vz * 0.1);
          remove = true;
        }
      }

      if (remove) {
        this.root.remove(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }

    // 4. Boss Telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tg = this.telegraphs[i];
      tg.age += dt;
      const pct = Math.min(1, tg.age / tg.delay);
      tg.fill.scale.setScalar(Math.max(0.05, pct * tg.radius));
      if (tg.age >= tg.delay) {
        this.sound.playSlam();
        this.spawnParticles(tg.x, 0.5, tg.z, 0xef4444, 14);
        if (p.y < 1.8 && Math.hypot(p.x - tg.x, p.z - tg.z) <= tg.radius) {
          if (p.dashTimer > 0 && wasm?.confirmJustDodge?.()) {
            this.callbacks.onJustDodge?.();
          } else {
            const n = safeNormalize2D(p.x - tg.x, p.z - tg.z);
            this.callbacks.onPlayerHit?.(tg.damage, n.x, n.z);
          }
        }
        const preserve = new Set([...this._sharedSet, ...(this.assets?.sharedResources || [])]);
        disposeObject(tg.group, preserve);
        this.root.remove(tg.group);
        this.telegraphs.splice(i, 1);
      }
    }

    // 5. Pickups & Instanced Shards/Coins
    let shardCount = 0;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;

      const dx = p.x - pk.x;
      const dz = p.z - pk.z;
      const dist = Math.hypot(dx, dz);
      const pullRadius = pk.type === 'chest' ? 1.8 : p.pickupRadius;

      if (pk.type !== 'chest' && (dist < pullRadius || pk.magnetized)) {
        pk.magnetized = true;
        const n = safeNormalize2D(dx, dz);
        const pullSpeed = 22 + pk.age * 4;
        pk.x += n.x * pullSpeed * dt;
        pk.z += n.z * pullSpeed * dt;
      }

      if (dist < (pk.type === 'chest' ? 1.85 : 1.25)) {
        if (pk.mesh) this.root.remove(pk.mesh);
        this.pickups.splice(i, 1);
        this.callbacks.onPickup?.(pk);
        continue;
      }

      if (pk.instanced) {
        if (shardCount < MAX_SHARDS) {
          const y = 0.72 + Math.sin(time * 4 + pk.x) * 0.16;
          this._dummy.position.set(pk.x, y, pk.z);
          this._dummy.rotation.set(0, time * 2.6 + pk.x, 0);
          this._dummy.scale.setScalar(pk.type === 'gold' ? 0.95 : 1.0);
          this._dummy.updateMatrix();
          this.shardInstanced.setMatrixAt(shardCount, this._dummy.matrix);
          this._color.setHex(pk.color);
          this.shardInstanced.setColorAt(shardCount, this._color);
          shardCount += 1;
        }
      } else if (pk.mesh) {
        pk.mesh.rotation.y += dt * (pk.type === 'chest' ? 0.6 : 2.6);
        pk.mesh.position.x = pk.x;
        pk.mesh.position.z = pk.z;
        if (pk.type !== 'chest') {
          pk.mesh.position.y = 0.72 + Math.sin(time * 4 + pk.x) * 0.16;
        }
      }
    }
    this.shardInstanced.count = shardCount;
    this.shardInstanced.instanceMatrix.needsUpdate = true;
    if (this.shardInstanced.instanceColor) this.shardInstanced.instanceColor.needsUpdate = true;

    // 6. Instanced Particles
    let pCount = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 18 * dt;
      pt.x += pt.vx * dt;
      pt.y = Math.max(0.08, pt.y + pt.vy * dt);
      pt.z += pt.vz * dt;
      if (pCount < MAX_PARTICLES) {
        this._dummy.position.set(pt.x, pt.y, pt.z);
        this._dummy.rotation.set(pt.life * 6, pt.life * 4, 0);
        this._dummy.scale.setScalar(Math.max(0.05, pt.life * 2.2));
        this._dummy.updateMatrix();
        this.particleInstanced.setMatrixAt(pCount, this._dummy.matrix);
        this._color.setHex(pt.color);
        this.particleInstanced.setColorAt(pCount, this._color);
        pCount += 1;
      }
    }
    this.particleInstanced.count = pCount;
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;

    // Sync active enemy coordinates into WASM zero-copy buffers for spatial indexing
    if (wasm) {
      wasm.packEnemies(this.enemies);
    }
  }

  magnetizeAllXP() {
    for (const pk of this.pickups) {
      if (pk.type === 'xp' || pk.type === 'gold') pk.magnetized = true;
    }
  }

  _spawnEnemyOrb(x, z, vx, vz, damage, colorHex) {
    const mesh = new THREE.Mesh(this.geoOrb, this._getBasicMat(colorHex));
    mesh.position.set(x, 1.1, z);
    this.root.add(mesh);
    this.enemyProjectiles.push({ mesh, x, z, vx, vz, damage, reflected: false, life: 3.4 });
  }

  _spawnBossTelegraph(x, z, radius, delay, damage) {
    const group = new THREE.Group();
    group.position.set(x, 0.08, z);

    const outer = new THREE.Mesh(
      this.geoTelegraph,
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    outer.scale.setScalar(radius);

    const fill = new THREE.Mesh(
      this.geoCircle,
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.25 })
    );
    fill.scale.setScalar(0.1);

    group.add(outer, fill);
    this.root.add(group);
    this.telegraphs.push({ group, fill, x, z, radius, delay, age: 0, damage });
  }
}
