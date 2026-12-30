import assert from 'node:assert/strict';
import {
  createInitialState,
  createDefaultProfile,
  xpForLevel,
  rollUpgrades,
  applyUpgrade,
  safeNormalize2D,
  computeDamage,
  buyMetaUpgrade,
  serializeActiveRun,
  restoreStateFromSave,
} from '../src/state.js';
import { MAX_WEAPON_SLOTS, HEROES, STAGES } from '../src/config.js';

// 1. Verify all 8 floors exist and strictly escalate in difficulty
assert.equal(STAGES.length, 8);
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
  const s = createInitialState(heroId, buyRes.profile);
  assert.equal(s.heroId, heroId);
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

// 5. Upgrade rolling respects MAX_WEAPON_SLOTS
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
}

// 6. Active run serialization & restore round-trip
s.stageIndex = 5; // Floor 6
s.level = 11;
s.gold = 340;
s.kills = 215;
const snap = serializeActiveRun(s);
const restored = restoreStateFromSave(snap);
assert.ok(restored);
assert.equal(restored.stageIndex, 5);
assert.equal(restored.level, 11);
assert.equal(restored.gold, 340);
assert.equal(restored.kills, 215);
assert.equal(restored.weapons.length, s.weapons.length);
assert.equal(restoreStateFromSave({ invalid: true }), null);

// 7. Super crit overflow past 100%
const critRes = computeDamage(20, { damageMult: 1, critChance: 2.0, critDamage: 1.75 }, 0, () => 0.5);
assert.equal(critRes.isCrit, true);
assert.equal(critRes.isSuperCrit, true);
assert.equal(critRes.amount, 50);

console.log('ALL LOGIC TESTS PASSED (8 FLOORS + SAVE SYSTEM + RELIC VAULT)');
