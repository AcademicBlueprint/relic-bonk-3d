// Relic Bonk 3D v2.5.0 — Zero-Copy JS <-> WASM Bridge with Detached-Buffer Guard

const HERO_NAME_TO_ID = {
  knight: 0,
  mage: 1,
  barbarian: 2,
  rogue: 3,
};

const DIFF_NAME_TO_ID = {
  pilgrim: 0,
  vanguard: 1,
  relic_hunter: 2,
  eternal_nightmare: 3,
};

const WEAPON_NAME_TO_ID = {
  sword: 0,
  lightning: 1,
  firestaff: 2,
  crags: 3,
  bone: 4,
  bow: 5,
  frost: 6,
};

/**
 * Guards zero-copy Float32Array views over WASM linear memory so that any
 * `memory.grow()` detachment automatically re-creates a valid view.
 */
export function createBufferViewGuard(getBuffer) {
  let cachedBuffer = null;
  let cachedPtr = -1;
  let cachedLen = -1;
  let cachedView = new Float32Array(0);

  return {
    getFloat32View(ptr, len) {
      if (!len || len <= 0) {
        cachedLen = 0;
        cachedView = new Float32Array(0);
        return cachedView;
      }
      const buf = getBuffer();
      if (!buf) return new Float32Array(0);
      if (cachedBuffer !== buf || cachedPtr !== ptr || cachedLen !== len) {
        cachedBuffer = buf;
        cachedPtr = ptr;
        cachedLen = len;
        cachedView = new Float32Array(buf, ptr, len);
      }
      return cachedView;
    },
    reset() {
      cachedBuffer = null;
      cachedPtr = -1;
      cachedLen = -1;
      cachedView = new Float32Array(0);
    },
  };
}

export class WasmBridge {
  constructor(mod, wasmExports) {
    this.mod = mod;
    this.wasm = wasmExports;
    this.world = null;
    this.ready = Boolean(mod && wasmExports);
    this._enemyGuard = createBufferViewGuard(() => this.wasm?.memory?.buffer || null);
    this._projGuard = createBufferViewGuard(() => this.wasm?.memory?.buffer || null);
    this._pickupGuard = createBufferViewGuard(() => this.wasm?.memory?.buffer || null);
    this._scratchEnemies = new Float32Array(256 * 8);
  }

  static async init() {
    try {
      const mod = await import('../pkg/relic_bonk_core.js');
      const wasmExports = await mod.default();
      if (typeof mod.init_panic_hook === 'function') {
        mod.init_panic_hook();
      }
      if (typeof window !== 'undefined') {
        window.wasmReady = true;
        window.wasmVersion = typeof mod.core_version === 'function' ? mod.core_version() : '2.5.0';
      }
      return new WasmBridge(mod, wasmExports);
    } catch (err) {
      console.warn('[WasmBridge] Falling back to JS simulation:', err?.message || err);
      if (typeof window !== 'undefined') {
        window.wasmReady = false;
      }
      return new WasmBridge(null, null);
    }
  }

  isReady() {
    return this.ready && Boolean(this.mod);
  }

  createWorld(heroId = 'knight', difficulty = 'vanguard') {
    if (!this.isReady()) return null;
    if (this.world && typeof this.world.free === 'function') {
      this.world.free();
    }
    const hid = HERO_NAME_TO_ID[heroId] ?? 0;
    const did = DIFF_NAME_TO_ID[difficulty] ?? 1;
    this.world = new this.mod.GameWorld(hid, did);
    this._enemyGuard.reset();
    this._projGuard.reset();
    this._pickupGuard.reset();
    return this.world;
  }

  step(dt, playerX, playerZ) {
    if (!this.world) return;
    this.world.step(dt, playerX, playerZ);
  }

  syncPlayerStats(player, rageActive = false) {
    if (!this.world || !player) return;
    this.world.sync_player_stats(
      player.damageMult,
      player.attackSpeedMult,
      player.moveSpeedMult,
      player.areaMult,
      player.critChance,
      player.critDamage,
      Boolean(rageActive)
    );
  }

  packEnemies(enemies) {
    if (!this.world) return;
    const count = Math.min(enemies.length, 256);
    const needed = count * 8;
    if (this._scratchEnemies.length < needed) {
      this._scratchEnemies = new Float32Array(needed);
    }
    const buf = this._scratchEnemies;
    for (let i = 0; i < count; i++) {
      const e = enemies[i];
      const base = i * 8;
      buf[base] = e.id || i + 1;
      buf[base + 1] = e.isBoss ? 4 : e.isElite ? 3 : e.type === 'mage' ? 2 : e.type === 'rogue' ? 1 : 0;
      buf[base + 2] = e.x;
      buf[base + 3] = e.y || 0;
      buf[base + 4] = e.z;
      buf[base + 5] = e.yaw || 0;
      buf[base + 6] = e.maxHp > 0 ? Math.max(0, e.hp / e.maxHp) : 0;
      buf[base + 7] = (e.isBoss ? 1 : 0) | (e.isElite ? 2 : 0) | (e.slowTimer > 0 ? 4 : 0);
    }
    this.world.pack_enemies(buf.subarray(0, needed));
  }

  getEnemyView() {
    if (!this.world) return new Float32Array(0);
    return this._enemyGuard.getFloat32View(this.world.enemy_ptr(), this.world.enemy_len());
  }

  getProjectileView() {
    if (!this.world) return new Float32Array(0);
    return this._projGuard.getFloat32View(this.world.proj_ptr(), this.world.proj_len());
  }

  getPickupView() {
    if (!this.world) return new Float32Array(0);
    return this._pickupGuard.getFloat32View(this.world.pickup_ptr(), this.world.pickup_len());
  }

  tryWeaponHit(weaponName, targetId) {
    if (!this.world) return true;
    const wid = WEAPON_NAME_TO_ID[weaponName] ?? 0;
    return this.world.try_weapon_hit(wid, targetId >>> 0);
  }

  computeDamage(baseDamage, bonusCrit = 0) {
    if (!this.world) return null;
    const res = this.world.compute_damage(baseDamage, bonusCrit);
    return {
      amount: res[0],
      critTier: res[1],
      isCrit: res[1] >= 1,
      isSuperCrit: res[1] >= 2,
    };
  }

  spawnBoss(floor1Based) {
    if (!this.world) return null;
    return this.world.spawn_boss(floor1Based);
  }

  applyBossHit(rawDmg, postureDmg = 8) {
    if (!this.world) return null;
    const out = this.world.apply_boss_hit(rawDmg, postureDmg);
    return {
      appliedDmg: out[0],
      phaseChanged: out[1] > 0 ? Math.round(out[1]) : 0,
      staggeredNow: out[2] > 0.5,
      blockedByPhaseShield: out[3] > 0.5,
      killed: out[4] > 0.5,
    };
  }

  triggerMeleeCombo() {
    return this.world ? this.world.trigger_melee_combo() : 0;
  }

  triggerParry() {
    return this.world ? this.world.trigger_parry() : false;
  }

  isParryActive() {
    return this.world ? this.world.is_parry_active() : false;
  }

  startDashWindow() {
    if (this.world) this.world.start_dash_window();
  }

  confirmJustDodge() {
    return this.world ? this.world.confirm_just_dodge() : false;
  }

  recordParrySuccess() {
    if (this.world) this.world.record_parry_success();
  }

  recordKill(isElite, isBoss, combo) {
    if (this.world) this.world.record_kill(Boolean(isElite), Boolean(isBoss), combo >>> 0);
  }

  recordFloorClear(stageElapsed, tookDamage) {
    if (this.world) this.world.record_floor_clear(stageElapsed, Boolean(tookDamage));
  }

  recordSecretDiscovery(floorIndex) {
    return this.world ? this.world.record_secret_discovery(floorIndex) : false;
  }

  recordLoreDiscovery(floorIndex) {
    return this.world ? this.world.record_lore_discovery(floorIndex) : false;
  }

  setFloor(stageIndex) {
    if (this.world) this.world.set_floor(stageIndex);
  }

  setArenaRadius(radius) {
    if (this.world) this.world.set_arena_radius(radius);
  }

  setCheat(name, value) {
    return this.world ? this.world.set_cheat(name, value) : false;
  }

  saveAtOwlStatue(statueId, x, z) {
    if (!this.world) return null;
    return this.world.save_at_owl_statue(statueId, x, z);
  }

  getHudSnapshot() {
    if (!this.world) return null;
    try {
      return JSON.parse(this.world.hud_snapshot_json());
    } catch {
      return null;
    }
  }
}
