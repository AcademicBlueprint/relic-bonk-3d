// Relic Bonk 3D v2.5.0 — Balanced Auto-Weapons, Active 3-Hit Combo, Parry/Dodge VFX & Pooled Materials

import * as THREE from 'three';
import { computeDamage, safeNormalize2D } from './state.js';
import { disposeObject } from './dispose.js';

export class WeaponSystem {
  constructor(scene, sound, onHitEnemy, onDamageBreakable) {
    this.scene = scene;
    this.sound = sound;
    this.onHitEnemy = onHitEnemy;
    this.onDamageBreakable = onDamageBreakable;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.projectiles = [];
    this.vfx = [];
    this.orbitals = [];
    this.orbitAngle = 0;

    // Shared geometries & cached materials
    this.geoSphere = new THREE.IcosahedronGeometry(0.42, 1);
    this.geoBone = new THREE.BoxGeometry(0.24, 0.24, 1.05);
    this.geoArrow = new THREE.ConeGeometry(0.18, 1.35, 6);
    this.geoArrow.rotateX(Math.PI / 2);
    this.geoCrag = new THREE.DodecahedronGeometry(0.55, 0);
    this.geoRing = new THREE.RingGeometry(0.6, 1.0, 28);
    this.geoRing.rotateX(-Math.PI / 2);
    this.geoWave = new THREE.TorusGeometry(0.95, 0.14, 6, 14, Math.PI);

    this.matWave = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.matFire = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this.matBone = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x94a3b8, emissiveIntensity: 0.4 });
    this.matArrow = new THREE.MeshBasicMaterial({ color: 0xd8b4fe });
    this.matCrag = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.45,
    });

    this._sharedSet = new Set([
      this.geoSphere,
      this.geoBone,
      this.geoArrow,
      this.geoCrag,
      this.geoRing,
      this.geoWave,
      this.matWave,
      this.matFire,
      this.matBone,
      this.matArrow,
      this.matCrag,
    ]);
  }

  clear() {
    disposeObject(this.root, this._sharedSet);
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.projectiles = [];
    this.vfx = [];
    this.orbitals = [];
    this.orbitAngle = 0;
  }

  spawnShockwave(x, z, radius, colorHex = 0xfbbf24, duration = 0.35) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.geoRing, mat);
    mesh.position.set(x, 0.14, z);
    mesh.scale.setScalar(0.5);
    this.root.add(mesh);
    this.vfx.push({
      mesh,
      age: 0,
      duration,
      kind: 'ring',
      targetScale: radius,
    });
  }

  spawnParryFlash(x, z) {
    this.spawnShockwave(x, z, 4.6, 0x38bdf8, 0.28);
    this.spawnShockwave(x, z, 3.2, 0xfde047, 0.22);
  }

  spawnJustDodgeRing(x, z) {
    this.spawnShockwave(x, z, 3.8, 0xc084fc, 0.30);
  }

  spawnLightningBeam(p1, p2) {
    const points = [];
    const segs = 6;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : 0.45;
      points.push(new THREE.Vector3(
        THREE.MathUtils.lerp(p1.x, p2.x, t) + (Math.random() - 0.5) * jitter,
        THREE.MathUtils.lerp(p1.y, p2.y, t) + (Math.random() - 0.5) * jitter * 0.7,
        THREE.MathUtils.lerp(p1.z, p2.z, t) + (Math.random() - 0.5) * jitter
      ));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.root.add(line);
    this.vfx.push({
      mesh: line,
      age: 0,
      duration: 0.18,
      kind: 'line',
      disposeGeo: true,
    });
  }

  /**
   * Executes active player-triggered 3-hit melee combo (Light 1 -> Light 2 -> Heavy Finisher).
   */
  triggerActiveMelee(step, state, enemies, breakables, wasm = null) {
    const p = state.player;
    const isFinisher = step === 3;
    const mult = isFinisher ? 1.65 : step === 2 ? 1.18 : 1.0;
    const posture = isFinisher ? 32 : step === 2 ? 16 : 12;
    const radius = (isFinisher ? 6.6 : 4.8) * p.areaMult;
    const dirX = Math.sin(p.yaw);
    const dirZ = Math.cos(p.yaw);

    if (isFinisher) this.sound.playComboFinisher?.();
    else this.sound.playSlash();

    this.spawnShockwave(
      p.x + dirX * (isFinisher ? 2.0 : 1.4),
      p.z + dirZ * (isFinisher ? 2.0 : 1.4),
      radius,
      isFinisher ? 0xf97316 : 0xfde047,
      isFinisher ? 0.34 : 0.22
    );

    const baseDmg = Math.round(30 * mult);
    let hitAny = false;
    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + e.radius) {
        const n = safeNormalize2D(dx, dz);
        const dot = n.x * dirX + n.z * dirZ;
        if (isFinisher || dot > -0.25 || dist < 2.4) {
          const hit = wasm?.computeDamage?.(baseDmg, isFinisher ? 0.25 : 0.08) || computeDamage(baseDmg, p, isFinisher ? 0.25 : 0.08);
          this.onHitEnemy(e, hit, n.x * (isFinisher ? 14 : 8), n.z * (isFinisher ? 14 : 8), false, posture, 'combo');
          hitAny = true;
        }
      }
    }
    for (const b of breakables) {
      if (!b.alive) continue;
      if (Math.hypot(b.x - p.x, b.z - p.z) <= radius + b.radius) {
        this.onDamageBreakable(b, 35);
      }
    }
    return hitAny;
  }

  _findNearestEnemies(px, pz, enemies, count = 1, maxDist = 38) {
    const scored = [];
    for (const e of enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - px, e.z - pz);
      if (d <= maxDist) scored.push({ e, d });
    }
    scored.sort((a, b) => a.d - b.d);
    return scored.slice(0, count).map(s => s.e);
  }

  _syncOrbitals(cragWeapon) {
    const desired = cragWeapon ? cragWeapon.count : 0;
    while (this.orbitals.length < desired) {
      const mesh = new THREE.Mesh(this.geoCrag, this.matCrag);
      this.root.add(mesh);
      this.orbitals.push({ mesh, hitCooldowns: new Map() });
    }
    while (this.orbitals.length > desired) {
      const rem = this.orbitals.pop();
      this.root.remove(rem.mesh);
    }
  }

  update(dt, state, enemies, breakables, wasm = null) {
    const p = state.player;
    const cappedAspd = Math.min(2.75, p.attackSpeedMult);
    const rageBonus = state.buffs.rage > 0 ? 1.35 : 1.0;
    p.rageActive = state.buffs.rage > 0;

    // 1. Sync & update Orbiting Crags
    const cragWep = state.weapons.find(w => w.id === 'crags');
    this._syncOrbitals(cragWep);
    if (cragWep && this.orbitals.length > 0) {
      const evoBoost = cragWep.evolved ? 1.35 : 1.0;
      this.orbitAngle += dt * (2.6 + cragWep.level * 0.16) * cappedAspd * evoBoost;
      const orbitR = 3.2 * cragWep.size * p.areaMult;
      const rockScale = 0.78 * cragWep.size;
      for (let i = 0; i < this.orbitals.length; i++) {
        const orb = this.orbitals[i];
        const ang = this.orbitAngle + (i / this.orbitals.length) * Math.PI * 2;
        const ox = p.x + Math.cos(ang) * orbitR;
        const oz = p.z + Math.sin(ang) * orbitR;
        orb.mesh.position.set(ox, p.y + 1.15, oz);
        orb.mesh.rotation.x += dt * 4.5;
        orb.mesh.rotation.y += dt * 3.1;
        orb.mesh.scale.setScalar(rockScale);

        for (const [id, cd] of orb.hitCooldowns.entries()) {
          if (cd - dt <= 0) orb.hitCooldowns.delete(id);
          else orb.hitCooldowns.set(id, cd - dt);
        }

        for (const e of enemies) {
          if (!e.alive || orb.hitCooldowns.has(e.id)) continue;
          const dist = Math.hypot(e.x - ox, e.z - oz);
          if (dist < e.radius + 0.8 * rockScale) {
            orb.hitCooldowns.set(e.id, 0.36);
            const hit = wasm?.computeDamage?.(cragWep.damage, 0) || computeDamage(cragWep.damage, p);
            const dir = safeNormalize2D(e.x - p.x, e.z - p.z);
            this.onHitEnemy(e, hit, dir.x * cragWep.knockback, dir.z * cragWep.knockback, false, 6, 'crags');
          }
        }
        for (const b of breakables) {
          if (!b.alive) continue;
          if (Math.hypot(b.x - ox, b.z - oz) < b.radius + 0.8) {
            this.onDamageBreakable(b, 20);
          }
        }
      }
    }

    // 2. Auto-fire all other weapons
    for (const w of state.weapons) {
      if (w.id === 'crags') continue;
      w.timer -= dt * cappedAspd * rageBonus;
      if (w.timer > 0) continue;
      w.timer = w.cooldown;

      const area = w.size * p.areaMult;

      if (w.id === 'sword') {
        this.sound.playSlash();
        const nearest = this._findNearestEnemies(p.x, p.z, enemies, 1, 14)[0];
        let dirX = Math.sin(p.yaw);
        let dirZ = Math.cos(p.yaw);
        if (nearest) {
          const n = safeNormalize2D(nearest.x - p.x, nearest.z - p.z);
          if (n.len > 0) { dirX = n.x; dirZ = n.z; }
        }
        const slashRadius = 5.4 * area;
        this.spawnShockwave(p.x + dirX * 1.4, p.z + dirZ * 1.4, slashRadius, w.evolved ? 0xfde047 : 0xfbbf24, 0.24);

        for (const e of enemies) {
          if (!e.alive) continue;
          const dx = e.x - p.x;
          const dz = e.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= slashRadius + e.radius) {
            const n = safeNormalize2D(dx, dz);
            const dot = n.x * dirX + n.z * dirZ;
            if ((dot > -0.25 || dist < 2.2) && (!wasm || wasm.tryWeaponHit('sword', e.id))) {
              const hit = wasm?.computeDamage?.(w.damage, 0) || computeDamage(w.damage, p);
              this.onHitEnemy(e, hit, n.x * w.knockback, n.z * w.knockback, false, w.evolved ? 14 : 8, 'sword');
            }
          }
        }
        for (const b of breakables) {
          if (!b.alive) continue;
          if (Math.hypot(b.x - p.x, b.z - p.z) <= slashRadius + b.radius) {
            this.onDamageBreakable(b, 30);
          }
        }

        const waveCount = w.count + (w.evolved ? 1 : 0);
        for (let i = 0; i < waveCount; i++) {
          const spread = (i - (waveCount - 1) / 2) * 0.24;
          const cos = Math.cos(spread);
          const sin = Math.sin(spread);
          const vx = (dirX * cos - dirZ * sin) * 20;
          const vz = (dirX * sin + dirZ * cos) * 20;
          const mesh = new THREE.Mesh(this.geoWave, this.matWave);
          mesh.scale.setScalar(area);
          mesh.rotation.x = Math.PI / 2;
          mesh.rotation.z = -Math.atan2(vx, vz);
          mesh.position.set(p.x, p.y + 1.15, p.z);
          this.root.add(mesh);
          this.projectiles.push({
            kind: 'wave',
            weaponId: 'sword',
            mesh,
            x: p.x,
            y: p.y + 1.15,
            z: p.z,
            vx,
            vz,
            radius: 1.25 * area,
            damage: Math.round(w.damage * 0.68),
            knockback: w.knockback * 0.65,
            pierce: 4,
            bounces: 0,
            hitIds: new Set(),
            life: 0.75,
          });
        }
      } else if (w.id === 'lightning') {
        const chainCount = w.count + (w.evolved ? 3 : 1);
        const targets = this._findNearestEnemies(p.x, p.z, enemies, chainCount, 24 * area);
        if (targets.length > 0) {
          this.sound.playLightning();
          let prevPos = new THREE.Vector3(p.x, p.y + 2.0, p.z);
          for (const t of targets) {
            const targetPos = new THREE.Vector3(t.x, 1.4, t.z);
            this.spawnLightningBeam(prevPos, targetPos);
            this.spawnShockwave(t.x, t.z, 2.2 * area, 0x38bdf8, 0.22);
            const hit = wasm?.computeDamage?.(w.damage, 0) || computeDamage(w.damage, p);
            const n = safeNormalize2D(t.x - p.x, t.z - p.z);
            this.onHitEnemy(t, hit, n.x * w.knockback, n.z * w.knockback, false, 7, 'lightning');
            prevPos = targetPos;
          }
        }
      } else if (w.id === 'firestaff') {
        const targets = this._findNearestEnemies(p.x, p.z, enemies, w.count, 34);
        if (targets.length > 0) {
          this.sound.playFireball();
          for (const t of targets) {
            const n = safeNormalize2D(t.x - p.x, t.z - p.z);
            const mesh = new THREE.Mesh(this.geoSphere, this.matFire);
            mesh.scale.setScalar(1.05 * area);
            mesh.position.set(p.x, p.y + 1.35, p.z);
            this.root.add(mesh);
            this.projectiles.push({
              kind: 'fireball',
              weaponId: 'firestaff',
              mesh,
              x: p.x,
              y: p.y + 1.35,
              z: p.z,
              vx: n.x * 22,
              vz: n.z * 22,
              radius: 0.75 * area,
              blastRadius: (w.evolved ? 6.0 : 4.5) * area,
              damage: w.damage,
              knockback: w.knockback,
              pierce: 1,
              bounces: 0,
              hitIds: new Set(),
              life: 1.8,
            });
          }
        }
      } else if (w.id === 'bone') {
        const targets = this._findNearestEnemies(p.x, p.z, enemies, w.count, 28);
        if (targets.length > 0) {
          this.sound.playBonk(false);
          for (const t of targets) {
            const n = safeNormalize2D(t.x - p.x, t.z - p.z);
            const mesh = new THREE.Mesh(this.geoBone, this.matBone);
            mesh.scale.setScalar(area);
            mesh.position.set(p.x, p.y + 1.2, p.z);
            this.root.add(mesh);
            this.projectiles.push({
              kind: 'bone',
              weaponId: 'bone',
              mesh,
              x: p.x,
              y: p.y + 1.2,
              z: p.z,
              vx: n.x * 23,
              vz: n.z * 23,
              radius: 0.65 * area,
              damage: w.damage,
              knockback: w.knockback,
              pierce: 1,
              bounces: (w.evolved ? 6 : 2) + Math.floor(w.level / 2),
              hitIds: new Set(),
              life: 2.2,
            });
          }
        }
      } else if (w.id === 'bow') {
        const targets = this._findNearestEnemies(p.x, p.z, enemies, w.count, 38);
        if (targets.length > 0) {
          this.sound.playSlash();
          for (const t of targets) {
            const n = safeNormalize2D(t.x - p.x, t.z - p.z);
            const mesh = new THREE.Mesh(this.geoArrow, this.matArrow);
            mesh.scale.setScalar(area);
            mesh.position.set(p.x, p.y + 1.25, p.z);
            mesh.rotation.y = Math.atan2(n.x, n.z);
            this.root.add(mesh);
            this.projectiles.push({
              kind: 'arrow',
              weaponId: 'bow',
              mesh,
              x: p.x,
              y: p.y + 1.25,
              z: p.z,
              vx: n.x * 34,
              vz: n.z * 34,
              radius: 0.55 * area,
              damage: w.damage,
              knockback: w.knockback,
              pierce: (w.evolved ? 7 : 3) + Math.floor(w.level / 2),
              bounces: 0,
              bonusCrit: w.evolved ? 0.35 : 0.22,
              hitIds: new Set(),
              life: 1.5,
            });
          }
        }
      } else if (w.id === 'frost') {
        const novaR = (w.evolved ? 8.0 : 6.2) * area;
        this.spawnShockwave(p.x, p.z, novaR, 0x67e8f9, 0.42);
        for (const e of enemies) {
          if (!e.alive) continue;
          const dist = Math.hypot(e.x - p.x, e.z - p.z);
          if (dist <= novaR + e.radius) {
            e.chillTimer = Math.max(e.chillTimer || 0, 2.4);
            const hit = wasm?.computeDamage?.(w.damage, 0) || computeDamage(w.damage, p);
            const n = safeNormalize2D(e.x - p.x, e.z - p.z);
            this.onHitEnemy(e, hit, n.x * w.knockback, n.z * w.knockback, true, 6, 'frost');
          }
        }
      }
    }

    // 3. Advance active projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      if (pr.kind === 'bone') pr.mesh.rotation.y += dt * 15;
      if (pr.kind === 'fireball') pr.mesh.rotation.x += dt * 8;

      let remove = pr.life <= 0;

      if (!remove) {
        for (const b of breakables) {
          if (!b.alive) continue;
          if (Math.hypot(b.x - pr.x, b.z - pr.z) < b.radius + pr.radius) {
            this.onDamageBreakable(b, pr.damage);
          }
        }

        for (const e of enemies) {
          if (!e.alive || pr.hitIds.has(e.id)) continue;
          if (Math.hypot(e.x - pr.x, e.z - pr.z) < e.radius + pr.radius) {
            if (pr.kind === 'wave' && wasm && !wasm.tryWeaponHit('sword', e.id)) {
              pr.hitIds.add(e.id);
              continue;
            }
            pr.hitIds.add(e.id);
            const hit = wasm?.computeDamage?.(pr.damage, pr.bonusCrit || 0) || computeDamage(pr.damage, p, pr.bonusCrit || 0);
            const n = safeNormalize2D(pr.vx, pr.vz);

            if (pr.kind === 'fireball') {
              this.spawnShockwave(pr.x, pr.z, pr.blastRadius, 0xf97316, 0.32);
              for (const aoE of enemies) {
                if (!aoE.alive) continue;
                if (Math.hypot(aoE.x - pr.x, aoE.z - pr.z) <= pr.blastRadius + aoE.radius) {
                  const dir = safeNormalize2D(aoE.x - pr.x, aoE.z - pr.z);
                  const aoHit = wasm?.computeDamage?.(pr.damage, 0) || computeDamage(pr.damage, p);
                  this.onHitEnemy(aoE, aoHit, dir.x * pr.knockback, dir.z * pr.knockback, false, 9, pr.weaponId);
                }
              }
              remove = true;
              break;
            } else {
              this.onHitEnemy(e, hit, n.x * pr.knockback, n.z * pr.knockback, false, 7, pr.weaponId);
              if (pr.bounces > 0) {
                pr.bounces -= 1;
                const nextTarget = this._findNearestEnemies(pr.x, pr.z, enemies.filter(x => x.alive && !pr.hitIds.has(x.id)), 1, 18)[0];
                if (nextTarget) {
                  const bn = safeNormalize2D(nextTarget.x - pr.x, nextTarget.z - pr.z);
                  const speed = Math.hypot(pr.vx, pr.vz);
                  pr.vx = bn.x * speed;
                  pr.vz = bn.z * speed;
                } else {
                  remove = true;
                  break;
                }
              } else {
                pr.pierce -= 1;
                if (pr.pierce <= 0) {
                  remove = true;
                  break;
                }
              }
            }
          }
        }
      }

      if (remove) {
        this.root.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 4. Advance VFX
    for (let i = this.vfx.length - 1; i >= 0; i--) {
      const fx = this.vfx[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      if (fx.kind === 'ring') {
        fx.mesh.scale.setScalar(0.5 + t * fx.targetScale);
        fx.mesh.material.opacity = (1 - t) * 0.85;
      } else if (fx.kind === 'line') {
        fx.mesh.material.opacity = 1 - t;
      }
      if (fx.age >= fx.duration) {
        this.root.remove(fx.mesh);
        if (fx.disposeGeo && fx.mesh.geometry) fx.mesh.geometry.dispose();
        if (fx.mesh.material) fx.mesh.material.dispose();
        this.vfx.splice(i, 1);
      }
    }
  }
}
