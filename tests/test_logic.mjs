import assert from 'node:assert/strict';
import {
  createInitialState,
  xpForLevel,
  rollUpgrades,
  applyUpgrade,
  safeNormalize2D,
  computeDamage,
} from '../src/state.js';
import { MAX_WEAPON_SLOTS, HEROES } from '../src/config.js';

// 1. Hero initialization
for (const heroId of Object.keys(HEROES)) {
  const s = createInitialState(heroId);
  assert.equal(s.heroId, heroId);
  assert.equal(s.weapons.length, 1);
  assert.ok(s.player.maxHp > 0 && s.player.hp === s.player.maxHp);
  assert.ok(s.xpNeeded > 0);
}

// 2. Zero-vector normalization guard
const zero = safeNormalize2D(0, 0);
assert.deepEqual(zero, { x: 0, z: 0, len: 0 });
const diag = safeNormalize2D(3, 4);
assert.ok(Math.abs(diag.x - 0.6) < 1e-6 && Math.abs(diag.z - 0.8) < 1e-6);

// 3. XP curve strictly increasing
for (let lv = 1; lv < 20; lv++) {
  assert.ok(xpForLevel(lv + 1) > xpForLevel(lv));
}

// 4. Upgrade rolling respects MAX_WEAPON_SLOTS
const s = createInitialState('knight');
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

// 5. Super crit overflow past 100%
const critRes = computeDamage(20, { damageMult: 1, critChance: 2.0, critDamage: 1.75 }, 0, () => 0.5);
assert.equal(critRes.isCrit, true);
assert.equal(critRes.isSuperCrit, true);
assert.equal(critRes.amount, 50);

console.log('ALL LOGIC TESTS PASSED');
