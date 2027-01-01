// Relic Bonk 3D v2.5.0 — Secret Loading Zones & Secret Relic Chamber Manager

import * as THREE from 'three';
import { SECRET_CHAMBER_RADIUS, SECRET_BUFFS } from './config.js';
import { disposeObject } from './dispose.js';

export { createSecretZoneState, canEnterSecretZone } from './secret_zone_logic.js';
import { createSecretZoneState } from './secret_zone_logic.js';

export class SecretChamberManager {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.state = createSecretZoneState();
    this.pedestal = null;
    this.exitPortal = null;
    this.crystal = null;
    this.fadeEl = typeof document !== 'undefined' ? document.getElementById('chamber-fade') : null;
  }

  clearMesh() {
    disposeObject(this.root);
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.pedestal = null;
    this.exitPortal = null;
    this.crystal = null;
  }

  triggerFade(callback) {
    if (!this.fadeEl) {
      callback();
      return;
    }
    this.fadeEl.classList.add('active');
    setTimeout(() => {
      callback();
      setTimeout(() => {
        this.fadeEl.classList.remove('active');
      }, 120);
    }, 220);
  }

  enter(stageIndex, zoneId, returnPos, mainArenaRoot, onReady) {
    this.triggerFade(() => {
      this.clearMesh();
      this.state.active = true;
      this.state.stageIndex = stageIndex;
      this.state.currentZoneId = zoneId;
      this.state.returnPos = { x: returnPos.x, z: returnPos.z };
      this.state.buffClaimed = false;

      if (mainArenaRoot) mainArenaRoot.visible = false;
      this.root.visible = true;

      const buff = SECRET_BUFFS[stageIndex % SECRET_BUFFS.length];
      const accent = new THREE.Color(buff.color);

      // Obsidian floor disc (28m radius)
      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(SECRET_CHAMBER_RADIUS + 1.5, SECRET_CHAMBER_RADIUS + 3, 1.5, 40),
        new THREE.MeshStandardMaterial({ color: 0x161224, roughness: 0.72, metalness: 0.25 })
      );
      floor.position.y = -0.75;
      floor.receiveShadow = true;
      this.root.add(floor);

      // Glowing outer rune ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(SECRET_CHAMBER_RADIUS - 0.5, 0.25, 10, 56),
        new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.8 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.14;
      this.root.add(ring);

      // Instanced obsidian pillars around the secret chamber (1 draw call!)
      const pillarGeo = new THREE.CylinderGeometry(0.85, 1.05, 6.2, 6);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x261f3b, roughness: 0.65, metalness: 0.3 });
      const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, 8);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        dummy.position.set(Math.cos(ang) * (SECRET_CHAMBER_RADIUS - 2.2), 3.1, Math.sin(ang) * (SECRET_CHAMBER_RADIUS - 2.2));
        dummy.rotation.set(0, -ang, 0);
        dummy.updateMatrix();
        pillars.setMatrixAt(i, dummy.matrix);
      }
      pillars.instanceMatrix.needsUpdate = true;
      this.root.add(pillars);

      // Central Hidden Buff Pedestal
      const pedGroup = new THREE.Group();
      pedGroup.position.set(0, 0, -4);
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 2.0, 1.1, 8),
        new THREE.MeshStandardMaterial({ color: 0x31284a, roughness: 0.5, metalness: 0.4 })
      );
      plinth.position.y = 0.55;
      pedGroup.add(plinth);

      this.crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: accent, emissiveIntensity: 2.0, roughness: 0.15 })
      );
      this.crystal.position.y = 2.4;
      pedGroup.add(this.crystal);

      const pedRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.2, 0.12, 8, 36),
        new THREE.MeshBasicMaterial({ color: accent })
      );
      pedRing.rotation.x = Math.PI / 2;
      pedRing.position.y = 0.1;
      pedGroup.add(pedRing);

      this.root.add(pedGroup);
      this.pedestal = { group: pedGroup, x: 0, z: -4, radius: 3.4, buff };

      // Return Exit Portal at south side
      const exitGroup = new THREE.Group();
      exitGroup.position.set(0, 0, 16);
      const exitTorus = new THREE.Mesh(
        new THREE.TorusGeometry(2.1, 0.24, 10, 32),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.9 })
      );
      exitTorus.position.y = 2.2;
      exitGroup.add(exitTorus);
      const exitCore = new THREE.Mesh(
        new THREE.CircleGeometry(1.9, 24),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
      );
      exitCore.position.y = 2.2;
      exitGroup.add(exitCore);
      this.root.add(exitGroup);
      this.exitPortal = { group: exitGroup, torus: exitTorus, x: 0, z: 16, radius: 3.0 };

      if (onReady) onReady(buff);
    });
  }

  exit(mainArenaRoot, onExited) {
    const returnPos = { ...this.state.returnPos };
    const zoneId = this.state.currentZoneId;
    this.triggerFade(() => {
      if (zoneId) this.state.completedIds.add(zoneId);
      this.state.active = false;
      this.state.currentZoneId = null;
      this.root.visible = false;
      this.clearMesh();
      if (mainArenaRoot) mainArenaRoot.visible = true;
      if (onExited) onExited(returnPos, zoneId);
    });
  }

  update(dt, time) {
    if (!this.state.active) return;
    if (this.crystal) {
      this.crystal.visible = !this.state.buffClaimed;
      this.crystal.rotation.y += dt * 1.9;
      this.crystal.position.y = 2.4 + Math.sin(time * 3.0) * 0.24;
    }
    if (this.exitPortal) {
      this.exitPortal.torus.rotation.z += dt * 1.8;
    }
  }
}
