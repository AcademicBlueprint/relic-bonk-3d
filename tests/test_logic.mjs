import assert from 'node:assert/strict';
import {
  createInitialState,
  createDefaultProfile,
  xpForLevel,
  rollUpgrades,
  applyUpgrade,
  safeNormalize2D,
  computeDamage,
  effectiveDamageMult,
  buyMetaUpgrade,
  serializeActiveRun,
  restoreStateFromSave,
  checkWeaponEvolutions,
} from '../src/state.js';
import {
  ARENA_RADIUS,
  MAX_WEAPON_SLOTS,
  HEROES,
  STAGES,
  DIFFICULTIES,
  SECRET_BUFFS,
  FLOOR_LORE,
  WEAPON_EVOLUTIONS,
} from '../src/config.js';
import { createBufferViewGuard } from '../src/wasm_bridge.js';
import { createSecretZoneState, canEnterSecretZone } from '../src/secret_zone_logic.js';
import { createModalQueue } from '../src/input.js';

// 1. Verify all 8 floors exist, expanded to 130m, and strictly escalate in difficulty
assert.equal(ARENA_RADIUS, 130);
assert.equal(STAGES.length, 8);
assert.equal(SECRET_BUFFS.length, 8);
assert.equal(FLOOR_LORE.length, 8);
assert.equal(Object.keys(DIFFICULTIES).length, 4);
assert.equal(Object.keys(WEAPON_EVOLUTIONS).length, 7);

for (let i = 1; i < STAGES.length; i++) {
  assert.ok(STAGES[i].enemyScale > STAGES[i - 1].enemyScale, `Floor ${i + 1} enemyScale must increase`);
  assert.ok(STAGES[i].bossHpMult > STAGES[i - 1].bossHpMult, `Floor ${i + 1} bossHpMult must increase`);
  assert.ok(STAGES[i].spawnRateMult > STAGES[i - 1].spawnRateMult, `Floor ${i + 1} spawnRateMult must increase`);
  assert.ok(STAGES[i].eliteChance > STAGES[i - 1].eliteChance, `Floor ${i + 1} eliteChance must increase`);
  assert.ok(STAGES[i].bossName && STAGES[i].name, `Floor ${i + 1} must have name and bossName`);
}

// 2. Hero initialization + Relic Vault meta-upgrade bonus application
const baseProfile = createDefaultProfile();
baseProfile.vaultGold = 500;
const buyRes = buyMetaUpgrade(baseProfile, 'vitality');
assert.equal(buyRes.ok, true);
assert.equal(buyRes.profile.meta.vitality, 1);
assert.ok(buyRes.profile.vaultGold < 500);

for (const heroId of Object.keys(HEROES)) {
  const s = createInitialState(heroId, buyRes.profile, 'relic_hunter');
  assert.equal(s.heroId, heroId);
  assert.equal(s.difficulty, 'relic_hunter');
  assert.equal(s.weapons.length, 1);
  assert.equal(s.player.maxHp, HEROES[heroId].baseHp + 15);
  assert.ok(s.xpNeeded > 0);
}

// 3. Zero-vector normalization guard
const zero = safeNormalize2D(0, 0);
assert.deepEqual(zero, { x: 0, z: 0, len: 0 });
const diag = safeNormalize2D(3, 4);
assert.ok(Math.abs(diag.x - 0.6) < 1e-6 && Math.abs(diag.z - 0.8) < 1e-6);

// 4. XP curve strictly increasing
for (let lv = 1; lv < 20; lv++) {
  assert.ok(xpForLevel(lv + 1) > xpForLevel(lv));
}

// 5. Upgrade rolling respects MAX_WEAPON_SLOTS & attackSpeed cap
const s = createInitialState('knight', createDefaultProfile());
let seed = 42;
const rng = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

for (let i = 0; i < 15; i++) {
  const choices = rollUpgrades(s, 3, rng);
  assert.equal(choices.length, 3);
  applyUpgrade(s, choices[0]);
  assert.ok(s.weapons.length <= MAX_WEAPON_SLOTS);
  assert.ok(s.player.attackSpeedMult <= 2.75);
}

// 6. Active run v3 serialization & restore round-trip (preserving Owl Statue anchor & boss state)
s.stageIndex = 5;
s.level = 11;
s.gold = 340;
s.kills = 215;
s.score = 18500;
s.bossSpawned = true;
s.player.x = 42.5;
s.player.z = -71.25;
s.owlAnchor = { statueId: 'owl_5_north', x: 42.5, z: -71.25 };
const snap = serializeActiveRun(s);
assert.equal(snap.version, 3);
const restored = restoreStateFromSave(snap);
assert.ok(restored);
assert.equal(restored.stageIndex, 5);
assert.equal(restored.level, 11);
assert.equal(restored.gold, 340);
assert.equal(restored.kills, 215);
assert.equal(restored.score, 18500);
assert.equal(restored.bossSpawned, true);
assert.equal(restored.player.x, 42.5);
assert.equal(restored.player.z, -71.25);
assert.equal(restored.owlAnchor.statueId, 'owl_5_north');
assert.equal(restored.weapons.length, s.weapons.length);
assert.equal(restoreStateFromSave({ invalid: true }), null);

// 7. Balanced Super-Crit cap (Tier 2 = 2.25x) & damage soft-cap diminishing returns
assert.ok(effectiveDamageMult(4.0) < 4.0);
const critRes = computeDamage(20, { damageMult: 1, critChance: 4.0, critDamage: 1.75 }, 0, () => 0.5);
assert.equal(critRes.isCrit, true);
assert.equal(critRes.isSuperCrit, true);
assert.equal(critRes.amount, 45); // 20 * 2.25 = 45 (capped at Tier 2)

// 8. Weapon Evolution triggers at Lv.5 Weapon + Lv.2 matching Tome
const evoState = createInitialState('knight', createDefaultProfile());
evoState.weapons[0].level = 5;
evoState.tomes.might = 2;
const evos = checkWeaponEvolutions(evoState);
assert.equal(evos.length, 1);
assert.equal(evoState.weapons[0].evolved, true);
assert.equal(evoState.weapons[0].evolutionName, 'Solar Greatsword');

// 9. Detached WASM ArrayBuffer view guard automatically recovers on memory growth
let mem = { buffer: new ArrayBuffer(64) };
const guard = createBufferViewGuard(() => mem.buffer);
const v1 = guard.getFloat32View(0, 4);
mem.buffer = new ArrayBuffer(128);
const v2 = guard.getFloat32View(0, 4);
assert.notEqual(v1.buffer, v2.buffer);
assert.equal(v2.length, 4);

// 10. Secret Loading Zone re-entry prevention & cheat unlock override
const sz = createSecretZoneState();
assert.equal(canEnterSecretZone(sz, 0, 'secret_0_nw'), true);
sz.completedIds.add('secret_0_nw');
assert.equal(canEnterSecretZone(sz, 0, 'secret_0_nw'), false);
assert.equal(canEnterSecretZone(sz, 0, 'secret_0_nw', true), true);


// 11. Modal priority queue prevents overlapping level-up / chest modals
const mq = createModalQueue();
assert.equal(mq.length, 0);
mq.push({ type: 'upgrade', isChest: false });
mq.push({ type: 'upgrade', isChest: true });
assert.equal(mq.length, 2);
assert.equal(mq.peek().isChest, false);
assert.equal(mq.shift().isChest, false);
assert.equal(mq.shift().isChest, true);
assert.equal(mq.shift(), null);

console.log('ALL LOGIC TESTS PASSED (v2.5.0: 8 BIG FLOORS + WASM BRIDGE + BALANCED COMBAT + V3 SAVES + EVOLUTIONS)');
