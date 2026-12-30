// Relic Bonk 3D — Shared Game State Contract, Persistent Profile, Mid-Run Save & Export/Import

import { HEROES, WEAPONS, TOMES, RARITIES, MAX_WEAPON_SLOTS, META_UPGRADES, STAGES } from './config.js';

const PROFILE_KEY = 'relic_bonk_3d_profile_v2';
const LEGACY_BEST_KEY = 'relic_bonk_3d_best_v1';
const RUN_SAVE_KEY = 'relic_bonk_3d_run_save_v2';

export function safeNormalize2D(dx, dz) {
  const len = Math.hypot(dx, dz);
  if (!Number.isFinite(len) || len < 1e-6) return { x: 0, z: 0, len: 0 };
  return { x: dx / len, z: dz / len, len };
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function xpForLevel(level) {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(14 + (lv - 1) * 11 + Math.pow(lv - 1, 1.48) * 5);
}

export function createDefaultProfile() {
  return {
    bestKills: 0,
    bestTime: 0,
    bestStage: 1,
    vaultGold: 0,
    totalRuns: 0,
    meta: {
      vitality: 0,
      aegis: 0,
      might: 0,
      swift: 0,
      precision: 0,
    },
  };
}

export function sanitizeProfile(raw) {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  base.bestKills = Math.max(0, Math.floor(Number(raw.bestKills) || 0));
  base.bestTime = Math.max(0, Math.floor(Number(raw.bestTime) || 0));
  base.bestStage = clamp(Math.floor(Number(raw.bestStage) || 1), 1, STAGES.length);
  base.vaultGold = Math.max(0, Math.floor(Number(raw.vaultGold) || 0));
  base.totalRuns = Math.max(0, Math.floor(Number(raw.totalRuns) || 0));
  if (raw.meta && typeof raw.meta === 'object') {
    for (const [id, def] of Object.entries(META_UPGRADES)) {
      base.meta[id] = clamp(Math.floor(Number(raw.meta[id]) || 0), 0, def.maxRank);
    }
  }
  return base;
}

export function loadProfile() {
  try {
    const raw = window.localStorage?.getItem(PROFILE_KEY);
    if (raw) return sanitizeProfile(JSON.parse(raw));
    const legacy = window.localStorage?.getItem(LEGACY_BEST_KEY);
    if (legacy) return sanitizeProfile(JSON.parse(legacy));
  } catch {
    // Ignore storage failures in restricted contexts
  }
  return createDefaultProfile();
}

export function saveProfile(profile) {
  const clean = sanitizeProfile(profile);
  try {
    window.localStorage?.setItem(PROFILE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private-mode errors
  }
  return clean;
}

export function loadBestStats() {
  return loadProfile();
}

export function saveBestStats(state, goldToBank = 0) {
  const prev = loadProfile();
  const next = {
    ...prev,
    bestKills: Math.max(prev.bestKills, state.kills),
    bestTime: Math.max(prev.bestTime, Math.floor(state.elapsed)),
    bestStage: Math.max(prev.bestStage, state.stageIndex + 1),
    vaultGold: prev.vaultGold + Math.max(0, Math.floor(goldToBank)),
    totalRuns: prev.totalRuns + (goldToBank > 0 || state.mode === 'gameover' || state.mode === 'victory' ? 1 : 0),
  };
  return saveProfile(next);
}

export function getMetaUpgradeCost(upgradeId, currentRank) {
  const def = META_UPGRADES[upgradeId];
  if (!def) return Infinity;
  return def.baseCost + currentRank * def.costStep;
}

export function buyMetaUpgrade(profile, upgradeId) {
  const def = META_UPGRADES[upgradeId];
  if (!def) return { ok: false, profile };
  const clean = sanitizeProfile(profile);
  const rank = clean.meta[upgradeId] || 0;
  if (rank >= def.maxRank) return { ok: false, reason: 'Max rank reached', profile: clean };
  const cost = getMetaUpgradeCost(upgradeId, rank);
  if (clean.vaultGold < cost) return { ok: false, reason: 'Not enough Vault Gold', profile: clean };
  clean.vaultGold -= cost;
  clean.meta[upgradeId] = rank + 1;
  return { ok: true, profile: saveProfile(clean) };
}

export function createWeaponInstance(weaponId) {
  const def = WEAPONS[weaponId];
  if (!def) throw new Error(`Unknown weapon: ${weaponId}`);
  return {
    id: def.id,
    level: 1,
    damage: def.baseDamage,
    cooldown: def.baseCooldown,
    count: def.baseCount,
    size: def.baseSize,
    knockback: def.baseKnockback,
    timer: 0.15,
  };
}

export function createInitialState(heroId = 'knight', profile = null) {
  const hero = HEROES[heroId] || HEROES.knight;
  const prof = sanitizeProfile(profile || (typeof window !== 'undefined' ? loadProfile() : null));
  const m = prof.meta;

  const maxHp = hero.baseHp + m.vitality * 15;
  const maxShield = hero.baseShield + m.aegis * 10;
  const damageMult = +(hero.baseDamage + m.might * 0.10).toFixed(3);
  const moveSpeedMult = +(1.0 + m.swift * 0.06).toFixed(3);
  const critChance = +(hero.baseCrit + m.precision * 0.05).toFixed(3);

  return {
    mode: 'title', // 'title' | 'playing' | 'paused' | 'levelup' | 'chest' | 'gameover' | 'victory'
    heroId: hero.id,
    stageIndex: 0,
    stageElapsed: 0,
    elapsed: 0,
    kills: 0,
    gold: 0,
    bankedGold: 0,
    combo: 0,
    comboTimer: 0,
    level: 1,
    xp: 0,
    xpNeeded: xpForLevel(1),
    bossSpawned: false,
    bossDefeated: false,
    portalActive: false,

    player: {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBuffer: 0,
      slamming: false,
      dashTimer: 0,
      dashCooldown: 0,
      invulnTimer: 0,
      hp: maxHp,
      maxHp,
      shield: maxShield,
      maxShield,
      shieldRegenDelay: 0,
      speed: hero.baseSpeed,
      damageMult,
      attackSpeedMult: 1.0,
      moveSpeedMult,
      areaMult: hero.baseArea,
      critChance,
      critDamage: 1.75,
      pickupRadius: 6.2,
    },

    buffs: {
      rage: 0,
      shield: 0,
      freeze: 0,
    },

    weapons: [createWeaponInstance(hero.startWeapon)],
    tomes: {},
    pendingChoices: [],
    shrineCount: 0,
  };
}

export function serializeActiveRun(state) {
  return {
    version: 2,
    savedAt: Date.now(),
    heroId: state.heroId,
    stageIndex: state.stageIndex,
    stageElapsed: Math.floor(state.stageElapsed),
    elapsed: Math.floor(state.elapsed),
    kills: state.kills,
    gold: state.gold,
    bankedGold: state.bankedGold || 0,
    level: state.level,
    xp: state.xp,
    xpNeeded: state.xpNeeded,
    shrineCount: state.shrineCount,
    player: {
      hp: Math.max(1, Math.ceil(state.player.hp)),
      maxHp: state.player.maxHp,
      shield: Math.ceil(state.player.shield),
      maxShield: state.player.maxShield,
      speed: state.player.speed,
      damageMult: state.player.damageMult,
      attackSpeedMult: state.player.attackSpeedMult,
      moveSpeedMult: state.player.moveSpeedMult,
      areaMult: state.player.areaMult,
      critChance: state.player.critChance,
      critDamage: state.player.critDamage,
      pickupRadius: state.player.pickupRadius,
    },
    weapons: state.weapons.map(w => ({
      id: w.id,
      level: w.level,
      damage: w.damage,
      cooldown: w.cooldown,
      count: w.count,
      size: w.size,
      knockback: w.knockback,
    })),
    tomes: { ...state.tomes },
  };
}

export function restoreStateFromSave(saved) {
  if (!saved || typeof saved !== 'object' || !HEROES[saved.heroId]) return null;
  const state = createInitialState(saved.heroId, createDefaultProfile());
  state.mode = 'playing';
  state.stageIndex = clamp(Math.floor(Number(saved.stageIndex) || 0), 0, STAGES.length - 1);
  state.stageElapsed = Math.max(0, Number(saved.stageElapsed) || 0);
  state.elapsed = Math.max(0, Number(saved.elapsed) || 0);
  state.kills = Math.max(0, Math.floor(Number(saved.kills) || 0));
  state.gold = Math.max(0, Math.floor(Number(saved.gold) || 0));
  state.bankedGold = Math.max(0, Math.floor(Number(saved.bankedGold) || 0));
  state.level = Math.max(1, Math.floor(Number(saved.level) || 1));
  state.xp = Math.max(0, Number(saved.xp) || 0);
  state.xpNeeded = xpForLevel(state.level);
  state.shrineCount = Math.max(0, Math.floor(Number(saved.shrineCount) || 0));

  if (saved.player && typeof saved.player === 'object') {
    const sp = saved.player;
    state.player.maxHp = Math.max(40, Number(sp.maxHp) || state.player.maxHp);
    state.player.hp = clamp(Number(sp.hp) || state.player.maxHp, 1, state.player.maxHp);
    state.player.maxShield = Math.max(0, Number(sp.maxShield) || state.player.maxShield);
    state.player.shield = clamp(Number(sp.shield) || state.player.maxShield, 0, state.player.maxShield);
    state.player.speed = Math.max(6, Number(sp.speed) || state.player.speed);
    state.player.damageMult = Math.max(0.5, Number(sp.damageMult) || state.player.damageMult);
    state.player.attackSpeedMult = Math.max(0.5, Number(sp.attackSpeedMult) || 1.0);
    state.player.moveSpeedMult = Math.max(0.5, Number(sp.moveSpeedMult) || 1.0);
    state.player.areaMult = Math.max(0.5, Number(sp.areaMult) || 1.0);
    state.player.critChance = Math.max(0, Number(sp.critChance) || 0.12);
    state.player.critDamage = Math.max(1.2, Number(sp.critDamage) || 1.75);
    state.player.pickupRadius = Math.max(4, Number(sp.pickupRadius) || 6.2);
  }
  state.player.x = 0;
  state.player.y = 0;
  state.player.z = 10;

  if (Array.isArray(saved.weapons) && saved.weapons.length > 0) {
    const validWeapons = saved.weapons
      .filter(w => w && WEAPONS[w.id])
      .slice(0, MAX_WEAPON_SLOTS)
      .map(w => ({
        id: w.id,
        level: Math.max(1, Math.floor(Number(w.level) || 1)),
        damage: Math.max(5, Number(w.damage) || WEAPONS[w.id].baseDamage),
        cooldown: clamp(Number(w.cooldown) || WEAPONS[w.id].baseCooldown, 0.22, 4.0),
        count: clamp(Math.floor(Number(w.count) || 1), 1, 8),
        size: clamp(Number(w.size) || 1.0, 0.5, 2.6),
        knockback: Math.max(1, Number(w.knockback) || WEAPONS[w.id].baseKnockback),
        timer: 0.2,
      }));
    if (validWeapons.length > 0) state.weapons = validWeapons;
  }

  if (saved.tomes && typeof saved.tomes === 'object') {
    state.tomes = {};
    for (const [tid, lv] of Object.entries(saved.tomes)) {
      if (TOMES[tid]) state.tomes[tid] = Math.max(0, Math.floor(Number(lv) || 0));
    }
  }
  return state;
}

export function saveActiveRun(state) {
  if (!state || state.mode === 'gameover' || state.mode === 'victory') return null;
  const snapshot = serializeActiveRun(state);
  try {
    window.localStorage?.setItem(RUN_SAVE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage errors
  }
  return snapshot;
}

export function loadActiveRun() {
  try {
    const raw = window.localStorage?.getItem(RUN_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !HEROES[parsed.heroId]) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearActiveRun() {
  try {
    window.localStorage?.removeItem(RUN_SAVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function exportSaveData() {
  return JSON.stringify(
    {
      game: 'Relic Bonk 3D',
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: loadProfile(),
      activeRun: loadActiveRun(),
    },
    null,
    2
  );
}

export function importSaveData(jsonText) {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
      return { ok: false, error: 'Invalid Relic Bonk save file.' };
    }
    const profile = saveProfile(parsed.profile);
    let activeRun = null;
    if (parsed.activeRun && restoreStateFromSave(parsed.activeRun)) {
      activeRun = parsed.activeRun;
      try {
        window.localStorage?.setItem(RUN_SAVE_KEY, JSON.stringify(activeRun));
      } catch {
        // Ignore storage errors
      }
    } else {
      clearActiveRun();
    }
    return { ok: true, profile, activeRun };
  } catch {
    return { ok: false, error: 'Could not parse save file JSON.' };
  }
}

export function rollRarity(rng = Math.random) {
  const total = RARITIES.reduce((s, r) => s + r.weight, 0);
  let r = rng() * total;
  for (const rar of RARITIES) {
    r -= rar.weight;
    if (r <= 0) return rar;
  }
  return RARITIES[0];
}

export function rollUpgrades(state, count = 3, rng = Math.random) {
  const ownedWeaponIds = new Set(state.weapons.map(w => w.id));
  const canAddWeapon = state.weapons.length < MAX_WEAPON_SLOTS;
  const pool = [];

  for (const w of Object.values(WEAPONS)) {
    if (ownedWeaponIds.has(w.id)) {
      const inst = state.weapons.find(x => x.id === w.id);
      const rarity = rollRarity(rng);
      const dmgGain = Math.round(w.baseDamage * 0.24 * rarity.mult);
      const addProj = rarity.id === 'rare' || rarity.id === 'legendary' || inst.level % 2 === 1;
      const sizeGain = +(0.10 * rarity.mult).toFixed(2);
      pool.push({
        kind: 'weapon_upgrade',
        id: w.id,
        name: w.name,
        levelNext: inst.level + 1,
        rarity,
        color: w.color,
        tag: `Lv.${inst.level + 1} ${w.tag}`,
        summary: `+${dmgGain} DMG${addProj ? ', +1 Projectile' : ''}, +${Math.round(sizeGain * 100)}% Size`,
        deltas: { damage: dmgGain, count: addProj ? 1 : 0, size: sizeGain, cooldownMult: 0.94 },
      });
    } else if (canAddWeapon) {
      pool.push({
        kind: 'weapon_new',
        id: w.id,
        name: w.name,
        levelNext: 1,
        rarity: RARITIES[1],
        color: w.color,
        tag: `NEW WEAPON · ${w.tag}`,
        summary: w.desc,
        deltas: {},
      });
    }
  }

  for (const t of Object.values(TOMES)) {
    const curLv = state.tomes[t.id] || 0;
    const rarity = rollRarity(rng);
    const amount = +(t.step * rarity.mult).toFixed(2);
    const displayAmt = t.stat === 'pickupRadius' || t.stat === 'maxShield'
      ? Math.round(amount)
      : Math.round(amount * 100);
    pool.push({
      kind: 'tome',
      id: t.id,
      name: t.name,
      levelNext: curLv + 1,
      rarity,
      color: t.color,
      tag: `TOME Lv.${curLv + 1}`,
      summary: `+${displayAmt}${t.unit}`,
      deltas: { stat: t.stat, amount },
    });
  }

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, Math.min(count, pool.length));
}

export function applyUpgrade(state, choice) {
  if (!choice) return;
  if (choice.kind === 'weapon_new') {
    if (state.weapons.length < MAX_WEAPON_SLOTS && !state.weapons.some(w => w.id === choice.id)) {
      state.weapons.push(createWeaponInstance(choice.id));
    }
    return;
  }
  if (choice.kind === 'weapon_upgrade') {
    const inst = state.weapons.find(w => w.id === choice.id);
    if (!inst) return;
    inst.level += 1;
    inst.damage += choice.deltas.damage || 0;
    inst.count = Math.min(8, inst.count + (choice.deltas.count || 0));
    inst.size = Math.min(2.6, +(inst.size + (choice.deltas.size || 0)).toFixed(2));
    inst.cooldown = Math.max(0.22, +(inst.cooldown * (choice.deltas.cooldownMult || 0.95)).toFixed(3));
    return;
  }
  if (choice.kind === 'tome') {
    state.tomes[choice.id] = (state.tomes[choice.id] || 0) + 1;
    const { stat, amount } = choice.deltas;
    if (stat === 'maxShield') {
      const bonus = Math.round(amount);
      state.player.maxShield += bonus;
      state.player.shield = Math.min(state.player.maxShield, state.player.shield + bonus);
      state.player.maxHp += 15;
      state.player.hp = Math.min(state.player.maxHp, state.player.hp + 20);
    } else if (typeof state.player[stat] === 'number') {
      state.player[stat] = +(state.player[stat] + amount).toFixed(3);
    }
  }
}

export function computeDamage(baseDamage, player, bonusCrit = 0, rng = Math.random) {
  const raw = baseDamage * player.damageMult * (player.rageActive ? 1.45 : 1.0);
  const totalCrit = player.critChance + bonusCrit;
  const guaranteedTier = Math.floor(totalCrit);
  const extraRoll = rng() < (totalCrit - guaranteedTier) ? 1 : 0;
  const critTier = guaranteedTier + extraRoll;
  if (critTier <= 0) {
    return { amount: Math.max(1, Math.round(raw)), isCrit: false, isSuperCrit: false };
  }
  const mult = 1 + critTier * (player.critDamage - 1);
  return {
    amount: Math.max(1, Math.round(raw * mult)),
    isCrit: true,
    isSuperCrit: critTier >= 2,
  };
}
