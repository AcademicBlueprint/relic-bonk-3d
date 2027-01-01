// Relic Bonk 3D — 3D Rotating Hero Preview Pedestal Stage for Title Screen

import * as THREE from 'three';
import { HEROES } from './config.js';
import { disposeObject } from './dispose.js';

export class HeroPreviewStage {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.assets = assets;
    this.active = false;
    this.heroVisual = null;
    this.currentHeroId = null;
    this.dragActive = false;
    this.lastPointerX = 0;
    this.userYaw = 0.35;
    this.autoSpinSpeed = 0.55;
    this.disposed = false;

    if (!canvas) return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.setSize(canvas.clientWidth || 220, canvas.clientHeight || 220, false);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
    } catch {
      this.renderer = null;
      return;
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
    this.camera.position.set(0, 2.35, 5.1);
    this.camera.lookAt(0, 1.1, 0);

    // 3-point hero showcase lighting
    const hemi = new THREE.HemisphereLight(0xfff3d6, 0x2a1f3d, 1.25);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe0b2, 1.8);
    key.position.set(3.5, 6.0, 4.5);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rim.position.set(-4.0, 3.2, -3.5);
    this.scene.add(rim);

    // Pedestal plinth
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.38, 0.38, 24),
      new THREE.MeshStandardMaterial({ color: 0x261d38, roughness: 0.55, metalness: 0.35 })
    );
    plinth.position.y = -0.19;
    this.scene.add(plinth);

    this.accentRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.045, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    this.accentRing.rotation.x = Math.PI / 2;
    this.accentRing.position.y = 0.02;
    this.scene.add(this.accentRing);

    this._bindPointer();
  }

  _bindPointer() {
    if (!this.canvas) return;
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragActive = true;
      this.lastPointerX = e.clientX;
      this.canvas.setPointerCapture?.(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragActive) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.userYaw += dx * 0.014;
    });
    const endDrag = () => {
      this.dragActive = false;
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
  }

  setHero(heroId, customHeroActive = false) {
    if (!this.renderer) return;
    if (this.heroVisual) {
      this.scene.remove(this.heroVisual.group);
      disposeObject(this.heroVisual.group, this.assets?.sharedResources);
      this.heroVisual = null;
    }
    const hero = HEROES[heroId] || HEROES.knight;
    this.currentHeroId = hero.id;
    this.accentRing.material.color.set(hero.accent);

    this.heroVisual = this.assets.createCharacterInstance(hero.modelKey, 1.15, customHeroActive);
    this.heroVisual.group.position.set(0, 0, 0);
    this.heroVisual.group.rotation.y = this.userYaw;
    this.scene.add(this.heroVisual.group);
  }

  setActive(active) {
    this.active = Boolean(active);
  }

  update(dt) {
    if (!this.renderer || !this.active || this.disposed) return;
    const w = this.canvas.clientWidth || 220;
    const h = this.canvas.clientHeight || 220;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio()) ||
        this.canvas.height !== Math.round(h * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }

    if (!this.dragActive) {
      this.userYaw += dt * this.autoSpinSpeed;
    }
    if (this.heroVisual) {
      this.heroVisual.group.rotation.y = this.userYaw;
      if (this.heroVisual.mixer) {
        this.heroVisual.mixer.update(dt);
        this.assets.playAnim(this.heroVisual, 'idle');
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.heroVisual) {
      this.scene.remove(this.heroVisual.group);
      disposeObject(this.heroVisual.group, this.assets?.sharedResources);
      this.heroVisual = null;
    }
    if (this.scene) disposeObject(this.scene, this.assets?.sharedResources);
    if (this.renderer) this.renderer.dispose();
  }
}
