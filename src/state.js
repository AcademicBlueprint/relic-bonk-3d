// Relic Bonk 3D v2.5.0 — Shared Game State Contract, v3 Save Migration, Owl Anchors & Balanced Scaling

import {
  HEROES,
  WEAPONS,
  TOMES,
  RARITIES,
  MAX_WEAPON_SLOTS,
  META_UPGRADES,
  STAGES,
  DIFFICULTIES,
  SECRET_BUFFS,
  WEAPON_EVOLUTIONS,
} from './config.js';

const PROFILE_KEY = 'relic_bonk_3d_profile_v3';
const LEGACY_PROFILE_V2_KEY = 'relic_bonk_3d_profile_v2';
const LEGACY_BEST_KEY = 'relic_bonk_3d_best_v1';
const RUN_SAVE_KEY = 'relic_bonk_3d_run_save_v3';
const LEGACY_RUN_SAVE_V2_KEY = 'relic_bonk_3d_run_save_v2';

export function safeNormalize2D(dx, dz) {
  const len = Math.hypot(dx, dz);
  if (!Number.isFinite(len) || len < 1e-6) return { x: 0, z: 0, len: 0 };
  return { x: dx / len, z: dz / len, len };
}

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// v2.5.0 steeper XP curve prevents runaway early-floor over-leveling
export function xpForLevel(level) {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(22 + (lv - 1) * 18 + Math.pow(lv - 1, 1.62) * 9);
}

export function effectiveDamageMult(rawMult) {
  const m = Math.max(0.25, Number(rawMult) || 1.0);
  if (m <= 2.5) return m;
  return 2.5 + Math.pow(1.0 + (m - 2.5), 0.6) - 1.0;
}

export function createDefaultProfile() {
  return {
    bestKills: 0,
    bestTime: 0,
    bestStage: 1,
    bestScore: 0,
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
  base.bestScore = Math.max(0, Math.floor(Number(raw.bestScore) || 0));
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
    const raw =
      window.localStorage?.getItem(PROFILE_KEY) ||
      window.localStorage?.getItem(LEGACY_PROFILE_V2_KEY) ||
      window.localStorage?.getItem(LEGACY_BEST_KEY);
    if (raw) return sanitizeProfile(JSON.parse(raw));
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

export function resetFullProfile() {
  try {
    window.localStorage?.removeItem(PROFILE_KEY);
    window.localStorage?.removeItem(LEGACY_PROFILE_V2_KEY);
    window.localStorage?.removeItem(LEGACY_BEST_KEY);
    window.localStorage?.removeItem(RUN_SAVE_KEY);
    window.localStorage?.removeItem(LEGACY_RUN_SAVE_V2_KEY);
  } catch {
    // Ignore storage errors
  }
  return createDefaultProfile();
}

export function loadBestStats() {
  return loadProfile();
}

export function saveBestStats(state, goldToBank = 0) {
  const prev = loadProfile();
  const diffDef = DIFFICULTIES[state.difficulty] || DIFFICULTIES.vanguard;
  const scaledVaultGold = Math.round(Math.max(0, Math.floor(goldToBank)) * diffDef.vaultGoldMult);
  const officialScore = state.cheatsUsed ? 0 : Math.max(0, Math.floor(state.score || 0));
  const next = {
    ...prev,
    bestKills: Math.max(prev.bestKills, state.kills),
    bestTime: Math.max(prev.bestTime, Math.floor(state.elapsed)),
    bestStage: Math.max(prev.bestStage, state.stageIndex + 1),
    bestScore: Math.max(prev.bestScore || 0, officialScore),
    vaultGold: prev.vaultGold + scaledVaultGold,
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
    evolved: false,
    evolutionName: null,
  };
}

export function createInitialState(heroId = 'knight', profile = null, difficulty = 'vanguard') {
  const hero = HEROES[heroId] || HEROES.knight;
  const diff = DIFFICULTIES[difficulty] ? difficulty : 'vanguard';
  const prof = sanitizeProfile(profile || (typeof window !== 'undefined' ? loadProfile() : null));
  const m = prof.meta;

  const maxHp = hero.baseHp + m.vitality * 15;
  const maxShield = hero.baseShield + m.aegis * 10;
  const damageMult = +(hero.baseDamage + m.might * 0.10).toFixed(3);
  const moveSpeedMult = +(1.0 + m.swift * 0.06).toFixed(3);
  const critChance = +(hero.baseCrit + m.precision * 0.05).toFixed(3);

  return {
    mode: 'title', // 'title' | 'playing' | 'paused' | 'levelup' | 'chest' | 'owl' | 'lore' | 'gameover' | 'victory'
    heroId: hero.id,
    difficulty: diff,
    stageIndex: 0,
    stageElapsed: 0,
    elapsed: 0,
    kills: 0,
    gold: 0,
    bankedGold: 0,
    score: 0,
    cheatsUsed: false,
    parries: 0,
    justDodges: 0,
    secretsFound: 0,
    floorTookDamage: false,
    combo: 0,
    comboTimer: 0,
    level: 1,
    xp: 0,
    xpNeeded: xpForLevel(1),
    bossSpawned: false,
    bossDefeated: false,
    bossPhase: 1,
    bossPostureRatio: 0,
    bossStaggered: false,
    bossInvuln: false,
    portalActive: false,
    inSecretChamber: false,
    secretReturnPos: null,
    secretZonesCleared: [],
    secretBuffs: [],
    loreDiscovered: [],
    owlAnchor: { statueId: 'spawn', x: 0, z: 10 },
    owlStatuesActivated: [],
    phoenixReviveAvailable: false,
    vampiricFang: false,
    postureBonusMult: 1.0,
    soulMirror: false,
    damageByWeapon: {},
    scoreBreakdown: {
      killPoints: 0,
      comboPoints: 0,
      parryPoints: 0,
      secretPoints: 0,
      floorClearPoints: 0,
      speedBonus: 0,
      noHitBonus: 0,
    },
    quests: null,
    cheats: {
      godMode: false,
      infDash: false,
      oneHitKill: false,
      unlockSecrets: false,
      speedMult: 1.0,
    },

    player: {
      x: 0,
      y: 0,
      z: 10,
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
      parryActive: false,
      parryCooldown: 0,
      counterCritTimer: 0,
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
    version: 3,
    savedAt: Date.now(),
    heroId: state.heroId,
    difficulty: state.difficulty || 'vanguard',
    stageIndex: state.stageIndex,
    stageElapsed: Math.floor(state.stageElapsed),
    elapsed: Math.floor(state.elapsed),
    kills: state.kills,
    gold: state.gold,
    bankedGold: state.bankedGold || 0,
    score: Math.floor(state.score || 0),
    cheatsUsed: Boolean(state.cheatsUsed),
    parries: state.parries || 0,
    justDodges: state.justDodges || 0,
    secretsFound: state.secretsFound || 0,
    level: state.level,
    xp: state.xp,
    xpNeeded: state.xpNeeded,
    shrineCount: state.shrineCount,
    bossSpawned: Boolean(state.bossSpawned),
    bossDefeated: Boolean(state.bossDefeated),
    portalActive: Boolean(state.portalActive),
    owlAnchor: {
      statueId: state.owlAnchor?.statueId || 'owl_checkpoint',
      x: Number(state.player.x.toFixed(2)),
      z: Number(state.player.z.toFixed(2)),
    },
    owlStatuesActivated: [...(state.owlStatuesActivated || [])],
    secretZonesCleared: [...(state.secretZonesCleared || [])],
    secretBuffs: [...(state.secretBuffs || [])],
    loreDiscovered: [...(state.loreDiscovered || [])],
    player: {
      x: Number(state.player.x.toFixed(2)),
      z: Number(state.player.z.toFixed(2)),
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
      evolved: Boolean(w.evolved),
      evolutionName: w.evolutionName || null,
    })),
    tomes: { ...state.tomes },
  };
}

export function restoreStateFromSave(saved) {
  if (!saved || typeof saved !== 'object' || !HEROES[saved.heroId]) return null;
  const diff = DIFFICULTIES[saved.difficulty] ? saved.difficulty : 'vanguard';
  const state = createInitialState(saved.heroId, createDefaultProfile(), diff);
  state.mode = 'playing';
  state.stageIndex = clamp(Math.floor(Number(saved.stageIndex) || 0), 0, STAGES.length - 1);
  state.stageElapsed = Math.max(0, Number(saved.stageElapsed) || 0);
  state.elapsed = Math.max(0, Number(saved.elapsed) || 0);
  state.kills = Math.max(0, Math.floor(Number(saved.kills) || 0));
  state.gold = Math.max(0, Math.floor(Number(saved.gold) || 0));
  state.bankedGold = Math.max(0, Math.floor(Number(saved.bankedGold) || 0));
  state.score = Math.max(0, Math.floor(Number(saved.score) || 0));
  state.cheatsUsed = Boolean(saved.cheatsUsed);
  state.parries = Math.max(0, Math.floor(Number(saved.parries) || 0));
  state.justDodges = Math.max(0, Math.floor(Number(saved.justDodges) || 0));
  state.secretsFound = Math.max(0, Math.floor(Number(saved.secretsFound) || 0));
  state.level = Math.max(1, Math.floor(Number(saved.level) || 1));
  state.xp = Math.max(0, Number(saved.xp) || 0);
  state.xpNeeded = xpForLevel(state.level);
  state.shrineCount = Math.max(0, Math.floor(Number(saved.shrineCount) || 0));
  state.bossSpawned = Boolean(saved.bossSpawned);
  state.bossDefeated = Boolean(saved.bossDefeated);
  state.portalActive = Boolean(saved.portalActive);

  if (Array.isArray(saved.owlStatuesActivated)) {
    state.owlStatuesActivated = saved.owlStatuesActivated.map(String);
  }
  if (Array.isArray(saved.secretZonesCleared)) {
    state.secretZonesCleared = saved.secretZonesCleared.map(String);
  }
  if (Array.isArray(saved.secretBuffs)) {
    state.secretBuffs = saved.secretBuffs.map(String);
    for (const buffId of state.secretBuffs) {
      const def = SECRET_BUFFS.find(b => b.id === buffId);
      if (def) {
        if (buffId === 'phoenix_ember') state.phoenixReviveAvailable = true;
        if (buffId === 'vampiric_fang') state.vampiricFang = true;
        if (buffId === 'titans_poise') state.postureBonusMult = 1.35;
        if (buffId === 'soul_mirror') state.soulMirror = true;
      }
    }
  }
  if (Array.isArray(saved.loreDiscovered)) {
    state.loreDiscovered = saved.loreDiscovered.map(n => clamp(Math.floor(Number(n) || 0), 0, 7));
  }

  if (saved.player && typeof saved.player === 'object') {
    const sp = saved.player;
    state.player.maxHp = Math.max(40, Number(sp.maxHp) || state.player.maxHp);
    state.player.hp = clamp(Number(sp.hp) || state.player.maxHp, 1, state.player.maxHp);
    state.player.maxShield = Math.max(0, Number(sp.maxShield) || state.player.maxShield);
    state.player.shield = clamp(Number(sp.shield) || state.player.maxShield, 0, state.player.maxShield);
    state.player.speed = Math.max(6, Number(sp.speed) || state.player.speed);
    state.player.damageMult = Math.max(0.5, Number(sp.damageMult) || state.player.damageMult);
    state.player.attackSpeedMult = clamp(Number(sp.attackSpeedMult) || 1.0, 0.5, 2.75);
    state.player.moveSpeedMult = Math.max(0.5, Number(sp.moveSpeedMult) || 1.0);
    state.player.areaMult = Math.max(0.5, Number(sp.areaMult) || 1.0);
    state.player.critChance = Math.max(0, Number(sp.critChance) || 0.12);
    state.player.critDamage = Math.max(1.2, Number(sp.critDamage) || 1.75);
    state.player.pickupRadius = Math.max(4, Number(sp.pickupRadius) || 6.2);
  }

  // Restore exact Owl Statue anchor coordinates (Bug B8 fix)
  const anchorX = Number(saved.owlAnchor?.x ?? saved.player?.x);
  const anchorZ = Number(saved.owlAnchor?.z ?? saved.player?.z);
  state.player.x = Number.isFinite(anchorX) ? clamp(anchorX, -120, 120) : 0;
  state.player.y = 0;
  state.player.z = Number.isFinite(anchorZ) ? clamp(anchorZ, -120, 120) : 10;
  state.owlAnchor = {
    statueId: saved.owlAnchor?.statueId || 'spawn',
    x: state.player.x,
    z: state.player.z,
  };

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
        evolved: Boolean(w.evolved),
        evolutionName: w.evolutionName || null,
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
    const raw =
      window.localStorage?.getItem(RUN_SAVE_KEY) ||
      window.localStorage?.getItem(LEGACY_RUN_SAVE_V2_KEY);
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
    window.localStorage?.removeItem(LEGACY_RUN_SAVE_V2_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function exportSaveData() {
  return JSON.stringify(
    {
      game: 'Relic Bonk 3D',
      version: 3,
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

export function checkWeaponEvolutions(state) {
  const evolvedNow = [];
  for (const w of state.weapons) {
    if (w.evolved) continue;
    const evo = WEAPON_EVOLUTIONS[w.id];
    if (!evo) continue;
    const tomeLv = state.tomes[evo.tomeId] || 0;
    if (w.level >= 5 && tomeLv >= 2) {
      w.evolved = true;
      w.evolutionName = evo.name;
      w.damage = Math.round(w.damage * evo.damageBonus);
      w.size = Math.min(2.8, +(w.size * evo.sizeBonus).toFixed(2));
      evolvedNow.push({ weapon: w, evolution: evo });
    }
  }
  return evolvedNow;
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
      const dmgGain = Math.round(w.baseDamage * 0.22 * rarity.mult);
      const addProj = rarity.id === 'rare' || rarity.id === 'legendary' || inst.level % 2 === 1;
      const sizeGain = +(0.09 * rarity.mult).toFixed(2);
      pool.push({
        kind: 'weapon_upgrade',
        id: w.id,
        name: inst.evolved ? inst.evolutionName : w.name,
        levelNext: inst.level + 1,
        rarity,
        color: w.color,
        tag: `Lv.${inst.level + 1} ${w.tag}`,
        summary: `+${dmgGain} DMG${addProj ? ', +1 Projectile' : ''}, +${Math.round(sizeGain * 100)}% Size`,
        deltas: { damage: dmgGain, count: addProj ? 1 : 0, size: sizeGain, cooldownMult: 0.95 },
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
  if (!choice) return [];
  if (choice.kind === 'weapon_new') {
    if (state.weapons.length < MAX_WEAPON_SLOTS && !state.weapons.some(w => w.id === choice.id)) {
      state.weapons.push(createWeaponInstance(choice.id));
    }
    return checkWeaponEvolutions(state);
  }
  if (choice.kind === 'weapon_upgrade') {
    const inst = state.weapons.find(w => w.id === choice.id);
    if (!inst) return [];
    inst.level += 1;
    inst.damage += choice.deltas.damage || 0;
    inst.count = Math.min(8, inst.count + (choice.deltas.count || 0));
    inst.size = Math.min(2.6, +(inst.size + (choice.deltas.size || 0)).toFixed(2));
    inst.cooldown = Math.max(0.22, +(inst.cooldown * (choice.deltas.cooldownMult || 0.95)).toFixed(3));
    return checkWeaponEvolutions(state);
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
    } else if (stat === 'attackSpeedMult') {
      state.player.attackSpeedMult = clamp(+(state.player.attackSpeedMult + amount).toFixed(3), 0.4, 2.75);
    } else if (typeof state.player[stat] === 'number') {
      state.player[stat] = +(state.player[stat] + amount).toFixed(3);
    }
    return checkWeaponEvolutions(state);
  }
  return [];
}

// Balanced v2.5.0 damage calculation matching Rust core (diminishing returns + Tier-2 Super-Crit cap)
export function computeDamage(baseDamage, player, bonusCrit = 0, rng = Math.random) {
  const effMult = effectiveDamageMult(player.damageMult);
  const raw = baseDamage * effMult * (player.rageActive ? 1.35 : 1.0);
  const counterBonus = player.counterCritTimer > 0 ? 0.35 : 0;
  const totalCrit = Math.max(0, (player.critChance || 0) + bonusCrit + counterBonus);
  const guaranteedTier = Math.floor(totalCrit);
  const extraRoll = rng() < (totalCrit - guaranteedTier) ? 1 : 0;
  const critTier = Math.min(2, guaranteedTier + extraRoll);
  if (critTier <= 0) {
    return { amount: Math.max(1, Math.round(raw)), isCrit: false, isSuperCrit: false };
  }
  const cd = clamp(player.critDamage || 1.75, 1.25, 2.0);
  const mult = critTier === 1 ? cd : Math.min(2.25, 1 + 2 * (cd - 1));
  return {
    amount: Math.max(1, Math.round(raw * mult)),
    isCrit: true,
    isSuperCrit: critTier >= 2,
  };
}
