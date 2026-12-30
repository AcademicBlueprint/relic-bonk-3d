// Relic Bonk 3D — Shared Game State Contract & Pure Simulation Helpers

import { HEROES, WEAPONS, TOMES, RARITIES, MAX_WEAPON_SLOTS } from './config.js';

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

export function loadBestStats() {
  try {
    const raw = window.localStorage?.getItem('relic_bonk_3d_best_v1');
    if (!raw) return { bestKills: 0, bestTime: 0, bestStage: 1 };
    const parsed = JSON.parse(raw);
    return {
      bestKills: Number(parsed.bestKills) || 0,
      bestTime: Number(parsed.bestTime) || 0,
      bestStage: Number(parsed.bestStage) || 1,
    };
  } catch {
    return { bestKills: 0, bestTime: 0, bestStage: 1 };
  }
}

export function saveBestStats(state) {
  try {
    const prev = loadBestStats();
    const next = {
      bestKills: Math.max(prev.bestKills, state.kills),
      bestTime: Math.max(prev.bestTime, Math.floor(state.elapsed)),
      bestStage: Math.max(prev.bestStage, state.stageIndex + 1),
    };
    window.localStorage?.setItem('relic_bonk_3d_best_v1', JSON.stringify(next));
    return next;
  } catch {
    return { bestKills: state.kills, bestTime: Math.floor(state.elapsed), bestStage: state.stageIndex + 1 };
  }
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

export function createInitialState(heroId = 'knight') {
  const hero = HEROES[heroId] || HEROES.knight;
  return {
    mode: 'title', // 'title' | 'playing' | 'paused' | 'levelup' | 'chest' | 'gameover' | 'victory'
    heroId: hero.id,
    stageIndex: 0,
    stageElapsed: 0,
    elapsed: 0,
    kills: 0,
    gold: 0,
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
      hp: hero.baseHp,
      maxHp: hero.baseHp,
      shield: hero.baseShield,
      maxShield: hero.baseShield,
      shieldRegenDelay: 0,
      speed: hero.baseSpeed,
      damageMult: hero.baseDamage,
      attackSpeedMult: 1.0,
      moveSpeedMult: 1.0,
      areaMult: hero.baseArea,
      critChance: hero.baseCrit,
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
