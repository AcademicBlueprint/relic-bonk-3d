// Relic Bonk 3D — Stylized Sun-Baked Terracotta & Obsidian Relic-Forge Arena

import * as THREE from 'three';
import { ARENA_RADIUS, STAGES } from './config.js';

function createCarvedFloorTexture(stage) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = stage.floorBase;
  ctx.fillRect(0, 0, size, size);

  // Flagstone grid with warm variation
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

  // Subtle weathered speckles
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 900; i++) {
    const rx = (i * 197) % size;
    const ry = (i * 353) % size;
    ctx.fillStyle = i % 2 === 0 ? '#000000' : '#ffffff';
    ctx.fillRect(rx, ry, 3, 3);
  }

  // Inlaid glowing relic circles at center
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

  // Radial compass spokes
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
  tex.repeat.set(3, 3);
  return tex;
}

function createSkyDome(topHex, horizonHex) {
  const geo = new THREE.SphereGeometry(220, 24, 16);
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
    this.torchFlames = [];
    this.portal = null;
    this.bossAltar = null;
    this.skyDome = null;

    // Persistent lights tuned per stage
    this.hemiLight = new THREE.HemisphereLight(0xffb36b, 0x261d33, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd29d, 2.4);
    this.sunLight.position.set(28, 48, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x5c7cfa, 0.95);
    this.rimLight.position.set(-34, 22, -28);
    this.scene.add(this.rimLight);
  }

  setShadowsEnabled(enabled) {
    this.sunLight.castShadow = Boolean(enabled);
  }

  clear() {
    while (this.root.children.length > 0) {
      const child = this.root.children[0];
      this.root.remove(child);
    }
    this.obstacles = [];
    this.breakables = [];
    this.shrines = [];
    this.torchFlames = [];
    this.portal = null;
    this.bossAltar = null;
  }

  build(assets, stageIndex = 0) {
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

    // Carved Relic Arena Floor
    const floorTex = createCarvedFloorTexture(stage);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.84,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 4, ARENA_RADIUS + 7, 2, 48), floorMat);
    floor.position.y = -1;
    floor.receiveShadow = true;
    this.root.add(floor);

    // Glowing Arena Boundary Ring
    const ringMat = new THREE.MeshStandardMaterial({
      color: stage.runeGlow,
      emissive: stage.runeGlow,
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const boundaryRing = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS, 0.28, 10, 64), ringMat);
    boundaryRing.rotation.x = Math.PI / 2;
    boundaryRing.position.y = 0.12;
    this.root.add(boundaryRing);

    // Perimeter Monolith Pillars & Torches
    const rimCount = 16;
    for (let i = 0; i < rimCount; i++) {
      const ang = (i / rimCount) * Math.PI * 2;
      const px = Math.cos(ang) * (ARENA_RADIUS + 1.2);
      const pz = Math.sin(ang) * (ARENA_RADIUS + 1.2);
      const pillar = assets.createPropInstance('prop_pillar', 7.5);
      pillar.position.set(px, 0, pz);
      pillar.rotation.y = -ang;
      this.root.add(pillar);

      if (i % 2 === 0) {
        const tx = Math.cos(ang) * (ARENA_RADIUS - 1.2);
        const tz = Math.sin(ang) * (ARENA_RADIUS - 1.2);
        const torch = assets.createPropInstance('prop_torch', 2.4);
        torch.position.set(tx, 0, tz);
        this.root.add(torch);

        const flame = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshBasicMaterial({ color: 0xffb703 })
        );
        flame.position.set(tx, 2.55, tz);
        this.root.add(flame);
        this.torchFlames.push({ mesh: flame, baseY: 2.55, phase: i * 1.1 });
      }
    }

    // Interior Cover Monoliths (symmetrical ring so sightlines stay clean)
    const innerPillars = 6;
    for (let i = 0; i < innerPillars; i++) {
      const ang = (i / innerPillars) * Math.PI * 2 + 0.35;
      const dist = 24;
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      const pillar = assets.createPropInstance('prop_pillar', 5.8);
      pillar.position.set(px, 0, pz);
      pillar.rotation.y = ang;
      this.root.add(pillar);
      this.obstacles.push({ x: px, z: pz, radius: 1.55 });
    }

    // Breakable Barrels & Crates scattered around arena
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.17;
      const dist = 14 + (i % 3) * 11;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const key = i % 2 === 0 ? 'prop_barrel' : 'prop_crates';
      const mesh = assets.createPropInstance(key, key === 'prop_barrel' ? 1.45 : 1.7);
      mesh.position.set(bx, 0, bz);
      mesh.rotation.y = i * 0.9;
      this.root.add(mesh);
      this.breakables.push({
        mesh,
        x: bx,
        z: bz,
        radius: 1.05,
        hp: 25,
        alive: true,
      });
    }

    // Spawn 2 Charge Shrines (Megabonk-style stat altars)
    this.spawnShrine(-18, -16, stage.runeGlow);
    this.spawnShrine(19, 17, stage.runeGlow);

    // Boss Altar at north edge
    this.spawnBossAltar(0, -34);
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
      new THREE.DodecahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.4, roughness: 0.3 })
    );
    skull.position.y = 2.2;
    group.add(skull);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.4, 0.16, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);

    this.root.add(group);
    this.bossAltar = { group, skull, x, z, radius: 3.4, triggered: false };
  }

  spawnPortal(x, z) {
    if (this.portal) this.root.remove(this.portal.group);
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
    this.portal = { group, torus, core, x, z, radius: 3.1 };
  }

  update(dt, time) {
    for (const f of this.torchFlames) {
      const flick = Math.sin(time * 9 + f.phase) * 0.12;
      f.mesh.position.y = f.baseY + flick;
      f.mesh.rotation.y += dt * 3.2;
      f.mesh.scale.setScalar(1 + flick * 1.4);
    }
    for (const sh of this.shrines) {
      sh.obelisk.rotation.y += dt * (sh.completed ? 0.4 : 1.6);
      sh.obelisk.position.y = 2.05 + Math.sin(time * 2.5 + sh.x) * 0.22;
      sh.fill.material.opacity = sh.completed ? 0.04 : 0.12 + sh.progress * 0.35;
    }
    if (this.bossAltar && !this.bossAltar.triggered) {
      this.bossAltar.skull.rotation.y += dt * 1.4;
      this.bossAltar.skull.position.y = 2.2 + Math.sin(time * 3) * 0.25;
    }
    if (this.portal) {
      this.portal.torus.rotation.z += dt * 1.8;
      this.portal.group.rotation.y += dt * 0.6;
    }
  }
}
