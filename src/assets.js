// Relic Bonk 3D — GLB Asset Manager, SkeletonUtils Cloning, Procedural Fallbacks & Custom Sketchfab GLB Loader

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ASSET_URLS } from './config.js';

function normalizeModelToHeight(root, targetHeight = 2.1) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const h = Math.max(size.y, 0.001);
  const scale = targetHeight / h;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  root.position.y -= box2.min.y;
  root.position.x -= (box2.min.x + box2.max.x) * 0.5;
  root.position.z -= (box2.min.z + box2.max.z) * 0.5;
}

function findClip(clips, patterns) {
  if (!clips || !clips.length) return null;
  for (const pat of patterns) {
    const re = new RegExp(pat, 'i');
    const found = clips.find(c => re.test(c.name));
    if (found) return found;
  }
  return clips[0];
}

function createProceduralCharacter(fallbackType) {
  const g = new THREE.Group();
  const palettes = {
    hero_knight: { body: 0xd97706, trim: 0xfde68a, head: 0xe2e8f0, eye: 0x38bdf8, cape: 0xb91c1c },
    hero_mage: { body: 0x1d4ed8, trim: 0x38bdf8, head: 0xfde68a, eye: 0x67e8f9, cape: 0x312e81 },
    hero_barbarian: { body: 0x991b1b, trim: 0xf59e0b, head: 0xfdba74, eye: 0xfef08a, cape: 0x451a03 },
    hero_rogue: { body: 0x4c1d95, trim: 0xc084fc, head: 0x1e1b4b, eye: 0xe879f9, cape: 0x3b0764 },
    enemy_minion: { body: 0xd6d3d1, trim: 0x78716c, head: 0xf5f5f4, eye: 0xef4444, cape: null },
    enemy_rogue: { body: 0xa8a29e, trim: 0x22c55e, head: 0xe7e5e4, eye: 0x4ade80, cape: 0x14532d },
    enemy_mage: { body: 0x6b21a8, trim: 0xc084fc, head: 0xf5f5f4, eye: 0x38bdf8, cape: 0x3b0764 },
    enemy_warrior: { body: 0x57534e, trim: 0xf97316, head: 0xf5f5f4, eye: 0xf97316, cape: 0x7f1d1d },
  };
  const pal = palettes[fallbackType] || palettes.enemy_minion;
  const matBody = new THREE.MeshStandardMaterial({ color: pal.body, roughness: 0.55, metalness: 0.2 });
  const matTrim = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.35, metalness: 0.5 });
  const matHead = new THREE.MeshStandardMaterial({ color: pal.head, roughness: 0.5, metalness: 0.1 });
  const matEye = new THREE.MeshStandardMaterial({
    color: pal.eye,
    emissive: pal.eye,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  // Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.95, 7), matBody);
  torso.position.y = 0.95;
  g.add(torso);

  // Pauldrons
  const pauldronGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const pL = new THREE.Mesh(pauldronGeo, matTrim);
  pL.position.set(-0.46, 1.32, 0);
  const pR = new THREE.Mesh(pauldronGeo, matTrim);
  pR.position.set(0.46, 1.32, 0);
  g.add(pL, pR);

  // Head
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), matHead);
  head.position.y = 1.72;
  g.add(head);

  // Glowing Eyes
  const eyeGeo = new THREE.BoxGeometry(0.11, 0.07, 0.08);
  const eL = new THREE.Mesh(eyeGeo, matEye);
  eL.position.set(-0.13, 1.74, 0.31);
  const eR = new THREE.Mesh(eyeGeo, matEye);
  eR.position.set(0.13, 1.74, 0.31);
  g.add(eL, eR);

  // Legs
  const legGeo = new THREE.BoxGeometry(0.2, 0.55, 0.22);
  const legL = new THREE.Mesh(legGeo, matTrim);
  legL.position.set(-0.18, 0.28, 0);
  const legR = new THREE.Mesh(legGeo, matTrim);
  legR.position.set(0.18, 0.28, 0);
  g.add(legL, legR);

  if (pal.cape) {
    const cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.9, 0.08),
      new THREE.MeshStandardMaterial({ color: pal.cape, roughness: 0.8 })
    );
    cape.position.set(0, 0.95, -0.36);
    cape.rotation.x = 0.16;
    g.add(cape);
  }

  g.userData.proceduralLegs = [legL, legR];
  return g;
}

function createProceduralProp(fallbackType) {
  const g = new THREE.Group();
  if (fallbackType === 'prop_pillar') {
    const stone = new THREE.MeshStandardMaterial({ color: 0x574c47, roughness: 0.82 });
    const rune = new THREE.MeshStandardMaterial({ color: 0xfb923c, emissive: 0xfb923c, emissiveIntensity: 1.4 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.8, 6), stone);
    base.position.y = 0.4;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.95, 5.2, 6), stone);
    shaft.position.y = 3.2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.25, 6), rune);
    band.position.y = 3.6;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.95, 0.65, 6), stone);
    cap.position.y = 6.0;
    g.add(base, shaft, band, cap);
  } else if (fallbackType === 'prop_chest') {
    const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xb45309, emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.25 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.85), wood);
    box.position.y = 0.4;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.18, 0.9), gold);
    rim.position.y = 0.75;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.12), gold);
    lock.position.set(0, 0.52, 0.44);
    g.add(box, rim, lock);
  } else if (fallbackType === 'prop_barrel') {
    const wood = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.78 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.48, 1.15, 8), wood);
    body.position.y = 0.58;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 8), iron);
    ring.position.y = 0.85;
    g.add(body, ring);
  } else {
    const wood = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 1.05), wood);
    crate.position.y = 0.53;
    g.add(crate);
  }
  return g;
}

export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.cache = new Map();
    this.sharedResources = new Set();
    this.customHeroGltf = null;
    this.loadedCount = 0;
    this.totalCount = Object.keys(ASSET_URLS).length;
    this.ready = false;
  }

  preloadAll(onProgress = () => {}) {
    const entries = Object.entries(ASSET_URLS);
    this.totalCount = entries.length;
    this.loadedCount = 0;

    const promises = entries.map(([key, url]) => new Promise(resolve => {
      this.loader.load(
        url,
        gltf => {
          // Optimize materials for stylized readability & shadows
          gltf.scene.traverse(obj => {
            if (obj.isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
              if (obj.material) {
                obj.material.roughness = Math.min(0.85, (obj.material.roughness ?? 0.65));
              }
            }
          });
          gltf.scene.traverse(obj => {
            if (obj.geometry) this.sharedResources.add(obj.geometry);
            if (obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                this.sharedResources.add(m);
                if (m.map) this.sharedResources.add(m.map);
              }
            }
          });
          this.cache.set(key, gltf);
          this.loadedCount += 1;
          onProgress(this.loadedCount, this.totalCount, key);
          resolve();
        },
        undefined,
        () => {
          // Graceful fallback if CDN is unreachable
          this.loadedCount += 1;
          onProgress(this.loadedCount, this.totalCount, key);
          resolve();
        }
      );
    }));

    return Promise.all(promises).then(() => {
      this.ready = true;
    });
  }

  loadCustomHeroGLB(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        const buffer = ev.target.result;
        this.loader.parse(
          buffer,
          '',
          gltf => {
            gltf.scene.traverse(obj => {
              if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            this.customHeroGltf = gltf;
            resolve(gltf);
          },
          err => reject(err)
        );
      };
      reader.onerror = () => reject(new Error('Failed to read GLB file'));
      reader.readAsArrayBuffer(file);
    });
  }

  clearCustomHeroGLB() {
    this.customHeroGltf = null;
  }

  createCharacterInstance(key, scale = 1.0, useCustomHero = false) {
    const wrapper = new THREE.Group();
    const gltf = useCustomHero && this.customHeroGltf ? this.customHeroGltf : this.cache.get(key);

    if (gltf) {
      const cloned = SkeletonUtils.clone(gltf.scene);
      normalizeModelToHeight(cloned, 2.15 * scale);
      wrapper.add(cloned);

      let mixer = null;
      const actions = {};
      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(cloned);
        const idleClip = findClip(gltf.animations, ['^Idle$', 'Idle', 'Stand']);
        const runClip = findClip(gltf.animations, ['Running_A', 'Run', 'Walking_A', 'Walk']);
        const jumpClip = findClip(gltf.animations, ['Jump_Full', 'Jump_Idle', 'Jump']);
        const attackClip = findClip(gltf.animations, ['1H_Melee_Attack', 'Spellcast', 'Attack', 'Slash']);

        if (idleClip) actions.idle = mixer.clipAction(idleClip);
        if (runClip) actions.run = mixer.clipAction(runClip);
        if (jumpClip) actions.jump = mixer.clipAction(jumpClip);
        if (attackClip) actions.attack = mixer.clipAction(attackClip);
        if (actions.idle) actions.idle.play();
      }
      return {
        group: wrapper,
        modelRoot: cloned,
        mixer,
        actions,
        activeAnim: 'idle',
        isGLB: true,
        hitFlashTimer: 0,
      };
    }

    const fallback = createProceduralCharacter(key);
    fallback.scale.setScalar(scale);
    wrapper.add(fallback);
    return {
      group: wrapper,
      modelRoot: fallback,
      mixer: null,
      actions: {},
      activeAnim: 'idle',
      isGLB: false,
      hitFlashTimer: 0,
    };
  }

  createPropInstance(key, targetHeight = 2.0) {
    const wrapper = new THREE.Group();
    const gltf = this.cache.get(key);
    if (gltf) {
      const cloned = gltf.scene.clone(true);
      normalizeModelToHeight(cloned, targetHeight);
      wrapper.add(cloned);
      return wrapper;
    }
    const fallback = createProceduralProp(key);
    normalizeModelToHeight(fallback, targetHeight);
    wrapper.add(fallback);
    return wrapper;
  }

  playAnim(inst, name) {
    if (!inst || !inst.mixer || inst.activeAnim === name) return;
    const next = inst.actions[name] || inst.actions.run || inst.actions.idle;
    const prev = inst.actions[inst.activeAnim];
    if (!next || next === prev) return;
    next.reset().fadeIn(0.12).play();
    if (prev) prev.fadeOut(0.12);
    inst.activeAnim = name;
  }
}
