// Relic Bonk 3D v2.5.0 — 130m Multi-Sector Instanced Arenas, Owl Statues, Lore Tablets & Secret Loading Zones

import * as THREE from 'three';
import { ARENA_RADIUS, STAGES, FLOOR_LORE } from './config.js';
import { disposeObject } from './dispose.js';

function createCarvedFloorTexture(stage) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = stage.floorBase;
  ctx.fillRect(0, 0, size, size);

  const tiles = 12;
  const step = size / tiles;
  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const shade = ((gx * 37 + gy * 17) % 11) - 5;
      ctx.fillStyle = shade > 0 ? stage.floorAccent : stage.floorBase;
      ctx.globalAlpha = 0.28 + Math.abs(shade) * 0.04;
      ctx.fillRect(gx * step + 4, gy * step + 4, step - 8, step - 8);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#140f12';
      ctx.lineWidth = 3;
      ctx.strokeRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 900; i++) {
    const rx = (i * 197) % size;
    const ry = (i * 353) % size;
    ctx.fillStyle = i % 2 === 0 ? '#000000' : '#ffffff';
    ctx.fillRect(rx, ry, 3, 3);
  }

  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = stage.runeGlow;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.32;
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(size / 2 + Math.cos(ang) * size * 0.15, size / 2 + Math.sin(ang) * size * 0.15);
    ctx.lineTo(size / 2 + Math.cos(ang) * size * 0.46, size / 2 + Math.sin(ang) * size * 0.46);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  return tex;
}

function createSkyDome(topHex, horizonHex) {
  const geo = new THREE.SphereGeometry(320, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(topHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y * 1.45, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.65));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export class ArenaBuilder {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.obstacles = [];
    this.breakables = [];
    this.shrines = [];
    this.owlStatues = [];
    this.loreTablets = [];
    this.secretZones = [];
    this.flameInstanced = null;
    this.flameBases = [];
    this.portal = null;
    this.bossAltar = null;
    this.skyDome = null;
    this._dummy = new THREE.Object3D();
    this._sharedResources = null;

    // Persistent lights tuned per stage
    this.hemiLight = new THREE.HemisphereLight(0xffb36b, 0x261d33, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd29d, 2.4);
    this.sunLight.position.set(28, 48, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 150;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x5c7cfa, 0.95);
    this.rimLight.position.set(-34, 22, -28);
    this.scene.add(this.rimLight);
  }

  setShadowsEnabled(enabled) {
    this.sunLight.castShadow = Boolean(enabled);
  }

  /**
   * Keeps the directional shadow frustum centered on the player across 130m arenas
   * with texel-grid snapping to prevent shadow shimmer (fixes Bug B7).
   */
  updateSunShadowAnchor(playerX, playerZ) {
    const texelSize = (44 * 2) / 1024;
    const snapX = Math.round(playerX / texelSize) * texelSize;
    const snapZ = Math.round(playerZ / texelSize) * texelSize;
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(snapX + 28, 48, snapZ + 22);
  }

  clear() {
    disposeObject(this.root, this._sharedResources);
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.obstacles = [];
    this.breakables = [];
    this.shrines = [];
    this.owlStatues = [];
    this.loreTablets = [];
    this.secretZones = [];
    this.flameInstanced = null;
    this.flameBases = [];
    this.portal = null;
    this.bossAltar = null;
  }

  build(assets, stageIndex = 0) {
    this._sharedResources = assets?.sharedResources || null;
    this.clear();
    const stage = STAGES[stageIndex % STAGES.length];

    // Atmosphere & Lighting
    this.scene.fog = new THREE.FogExp2(stage.fogColor, stage.fogDensity);
    this.scene.background = new THREE.Color(stage.fogColor);
    this.hemiLight.color.setHex(stage.hemiSky);
    this.hemiLight.groundColor.setHex(stage.hemiGround);
    this.sunLight.color.setHex(stage.sunColor);
    this.sunLight.intensity = stage.sunIntensity;
    this.rimLight.color.setHex(stage.rimColor);

    this.skyDome = createSkyDome(stage.skyTop, stage.skyHorizon);
    this.root.add(this.skyDome);

    // 130m Carved Relic Arena Floor
    const floorTex = createCarvedFloorTexture(stage);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.84,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 6, ARENA_RADIUS + 10, 2, 64),
      floorMat
    );
    floor.position.y = -1;
    floor.receiveShadow = true;
    this.root.add(floor);

    // Glowing Arena Boundary Ring + Inner Sector Roadway Ring
    const ringMat = new THREE.MeshStandardMaterial({
      color: stage.runeGlow,
      emissive: stage.runeGlow,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const boundaryRing = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS, 0.38, 10, 84), ringMat);
    boundaryRing.rotation.x = Math.PI / 2;
    boundaryRing.position.y = 0.14;
    this.root.add(boundaryRing);

    const midRing = new THREE.Mesh(new THREE.TorusGeometry(62, 0.18, 8, 64), ringMat);
    midRing.rotation.x = Math.PI / 2;
    midRing.position.y = 0.08;
    this.root.add(midRing);

    // Instanced Perimeter & Sector Monolith Pillars (1 draw call for all 44 pillars!)
    const pillarPositions = [];
    const rimCount = 24;
    for (let i = 0; i < rimCount; i++) {
      const ang = (i / rimCount) * Math.PI * 2;
      pillarPositions.push({
        x: Math.cos(ang) * (ARENA_RADIUS + 1.5),
        z: Math.sin(ang) * (ARENA_RADIUS + 1.5),
        h: 9.2,
        rot: -ang,
        collider: false,
      });
    }
    // Inner courtyard ring (8 monoliths)
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.35;
      const px = Math.cos(ang) * 34;
      const pz = Math.sin(ang) * 34;
      pillarPositions.push({ x: px, z: pz, h: 6.4, rot: ang, collider: true });
      this.obstacles.push({ x: px, z: pz, radius: 1.7 });
    }
    // Outer ruins ring (12 monoliths)
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + 0.18;
      const px = Math.cos(ang) * 86;
      const pz = Math.sin(ang) * 86;
      pillarPositions.push({ x: px, z: pz, h: 7.4, rot: ang, collider: true });
      this.obstacles.push({ x: px, z: pz, radius: 1.8 });
    }

    const pillarGeo = new THREE.CylinderGeometry(1.0, 1.32, 1.0, 6);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(stage.floorAccent).multiplyScalar(1.2),
      roughness: 0.78,
      metalness: 0.15,
    });
    const instPillars = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarPositions.length);
    instPillars.castShadow = true;
    instPillars.receiveShadow = true;
    pillarPositions.forEach((p, idx) => {
      this._dummy.position.set(p.x, p.h * 0.5, p.z);
      this._dummy.rotation.set(0, p.rot, 0);
      this._dummy.scale.set(1, p.h, 1);
      this._dummy.updateMatrix();
      instPillars.setMatrixAt(idx, this._dummy.matrix);
    });
    instPillars.instanceMatrix.needsUpdate = true;
    this.root.add(instPillars);

    // Instanced Torches & Animated Flames (2 draw calls total for 24 torches!)
    const torchPositions = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      torchPositions.push({ x: Math.cos(ang) * (ARENA_RADIUS - 2.4), z: Math.sin(ang) * (ARENA_RADIUS - 2.4) });
    }
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      torchPositions.push({ x: Math.cos(ang) * 58, z: Math.sin(ang) * 58 });
    }

    const sconceGeo = new THREE.CylinderGeometry(0.24, 0.34, 2.5, 6);
    const sconceMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.75, metalness: 0.35 });
    const instSconces = new THREE.InstancedMesh(sconceGeo, sconceMat, torchPositions.length);
    torchPositions.forEach((t, idx) => {
      this._dummy.position.set(t.x, 1.25, t.z);
      this._dummy.rotation.set(0, 0, 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      instSconces.setMatrixAt(idx, this._dummy.matrix);
    });
    instSconces.instanceMatrix.needsUpdate = true;
    this.root.add(instSconces);

    const flameGeo = new THREE.OctahedronGeometry(0.46, 0);
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    this.flameInstanced = new THREE.InstancedMesh(flameGeo, flameMat, torchPositions.length);
    this.flameBases = torchPositions.map((t, idx) => ({ x: t.x, y: 2.75, z: t.z, phase: idx * 0.9 }));
    this.root.add(this.flameInstanced);

    // Breakable Barrels & Crates scattered across sectors
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + 0.17;
      const dist = 20 + (i % 4) * 24;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const key = i % 2 === 0 ? 'prop_barrel' : 'prop_crates';
      const mesh = assets.createPropInstance(key, key === 'prop_barrel' ? 1.55 : 1.8);
      mesh.position.set(bx, 0, bz);
      mesh.rotation.y = i * 0.9;
      this.root.add(mesh);
      this.breakables.push({
        mesh,
        x: bx,
        z: bz,
        radius: 1.1,
        hp: 25,
        alive: true,
      });
    }

    // 3 Charge Shrines across distinct sectors
    this.spawnShrine(-32, -26, stage.runeGlow);
    this.spawnShrine(38, 28, stage.runeGlow);
    this.spawnShrine(-54, 62, stage.runeGlow);

    // 2 Owl Save Statues per floor (Majora's Mask inspired checkpoints)
    this.spawnOwlStatue(`owl_${stageIndex}_west`, -46, 8);
    this.spawnOwlStatue(`owl_${stageIndex}_east`, 64, -52);

    // 1 Lore Tablet Obelisk per floor
    const lore = FLOOR_LORE[stageIndex % FLOOR_LORE.length];
    this.spawnLoreTablet(stageIndex, lore, 26, -18, stage.runeGlow);

    // 2 Secret Loading Zones (cracked glowing rune archways along outer rim)
    this.spawnSecretZone(`secret_${stageIndex}_nw`, -84, -76, stageIndex);
    this.spawnSecretZone(`secret_${stageIndex}_se`, 88, 70, stageIndex);

    // Boss Altar at north sector
    this.spawnBossAltar(0, -74);
  }

  spawnOwlStatue(id, x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75, metalness: 0.15 });
    const wingMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.2 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 1.0, 8), stoneMat);
    plinth.position.y = 0.5;
    group.add(plinth);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 1.7, 7), stoneMat);
    body.position.y = 1.85;
    group.add(body);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), stoneMat);
    head.position.y = 3.0;
    group.add(head);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 0.75), wingMat);
    wingL.position.set(-0.78, 1.9, 0);
    wingL.rotation.z = 0.18;
    const wingR = wingL.clone();
    wingR.position.x = 0.78;
    wingR.rotation.z = -0.18;
    group.add(wingL, wingR);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), eyeMat);
    eyeL.position.set(-0.22, 3.08, 0.52);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.22;
    group.add(eyeL, eyeR);

    const beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.12, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.65 })
    );
    beaconRing.rotation.x = Math.PI / 2;
    beaconRing.position.y = 0.09;
    group.add(beaconRing);

    this.root.add(group);
    this.owlStatues.push({
      id,
      group,
      beaconRing,
      x,
      z,
      radius: 4.2,
      activated: false,
    });
  }

  spawnLoreTablet(floorIndex, lore, x, z, glowColor) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 3.2, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.25 })
    );
    slab.position.y = 1.6;
    group.add(slab);

    const rune = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 2.2),
      new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    rune.position.set(0, 1.65, 0.25);
    group.add(rune);

    this.root.add(group);
    this.loreTablets.push({
      floorIndex,
      lore,
      group,
      rune,
      x,
      z,
      radius: 3.8,
      read: false,
    });
  }

  spawnSecretZone(id, x, z, stageIndex) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.lookAt(0, 0, 0);

    const archMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.32, 10, 28, Math.PI), archMat);
    arch.position.y = 0.2;
    group.add(arch);

    const veil = new THREE.Mesh(
      new THREE.CircleGeometry(2.3, 24, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    veil.position.y = 0.2;
    group.add(veil);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.8, 0.12, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xc084fc })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);

    this.root.add(group);
    this.secretZones.push({
      id,
      stageIndex,
      group,
      veil,
      ring,
      x,
      z,
      radius: 4.2,
      cleared: false,
    });
  }

  spawnShrine(x, z, glowColor) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.14, 8, 40),
      new THREE.MeshBasicMaterial({ color: glowColor })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(4.1, 32),
      new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.12, side: THREE.DoubleSide })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.04;
    group.add(fill);

    const obelisk = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: glowColor, emissiveIntensity: 1.2, roughness: 0.25 })
    );
    obelisk.position.y = 2.1;
    group.add(obelisk);

    this.root.add(group);
    this.shrines.push({
      group,
      ring,
      fill,
      obelisk,
      x,
      z,
      radius: 4.2,
      progress: 0,
      completed: false,
    });
  }

  spawnBossAltar(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const skull = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.35, 0),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    skull.position.y = 2.4;
    group.add(skull);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.0, 0.18, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);

    this.root.add(group);
    this.bossAltar = { group, skull, x, z, radius: 4.2, triggered: false };
  }

  spawnPortal(x, z) {
    if (this.portal) {
      disposeObject(this.portal.group, this._sharedResources);
      this.root.remove(this.portal.group);
    }
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.28, 12, 36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 2.0 })
    );
    torus.position.y = 2.6;
    group.add(torus);

    const core = new THREE.Mesh(
      new THREE.CircleGeometry(2.15, 28),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
    );
    core.position.y = 2.6;
    group.add(core);

    this.root.add(group);
    this.portal = { group, torus, core, x, z, radius: 3.4 };
  }

  update(dt, time) {
    if (this.flameInstanced && this.flameBases.length > 0) {
      for (let i = 0; i < this.flameBases.length; i++) {
        const f = this.flameBases[i];
        const flick = Math.sin(time * 9 + f.phase) * 0.12;
        this._dummy.position.set(f.x, f.y + flick, f.z);
        this._dummy.rotation.set(0, time * 3.2 + f.phase, 0);
        const sc = 1 + flick * 1.4;
        this._dummy.scale.set(sc, sc, sc);
        this._dummy.updateMatrix();
        this.flameInstanced.setMatrixAt(i, this._dummy.matrix);
      }
      this.flameInstanced.instanceMatrix.needsUpdate = true;
    }

    for (const sh of this.shrines) {
      sh.obelisk.rotation.y += dt * (sh.completed ? 0.4 : 1.6);
      sh.obelisk.position.y = 2.05 + Math.sin(time * 2.5 + sh.x) * 0.22;
      sh.fill.material.opacity = sh.completed ? 0.04 : 0.12 + sh.progress * 0.35;
    }
    for (const owl of this.owlStatues) {
      owl.beaconRing.material.opacity = owl.activated ? 0.85 : 0.4 + Math.sin(time * 3.2) * 0.2;
    }
    for (const sz of this.secretZones) {
      sz.veil.material.opacity = sz.cleared ? 0.08 : 0.35 + Math.sin(time * 4.0) * 0.16;
    }
    if (this.bossAltar && !this.bossAltar.triggered) {
      this.bossAltar.skull.rotation.y += dt * 1.4;
      this.bossAltar.skull.position.y = 2.4 + Math.sin(time * 3) * 0.25;
    }
    if (this.portal) {
      this.portal.torus.rotation.z += dt * 1.8;
      this.portal.group.rotation.y += dt * 0.6;
    }
  }
}
