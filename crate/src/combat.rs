use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::types::WeaponId;

/// Hard ceiling on player attack speed multiplier to prevent frame-rate-breaking spam.
pub const MAX_ATTACK_SPEED_MULT: f32 = 2.75;
/// Soft-cap knee where raw damage multiplier enters diminishing returns.
pub const DAMAGE_SOFT_CAP: f32 = 2.5;
/// Maximum Super-Crit tier (Tier 2 = 2.25x cap).
pub const MAX_CRIT_TIER: u8 = 2;
/// Minimum internal cooldown (seconds) per `(weapon, target)` pair to stop double-dip hits.
pub const WEAPON_HIT_ICD: f32 = 0.18;

/// Core combat stats for the player character.
#[derive(Copy, Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct PlayerStats {
    pub damage_mult: f32,
    pub attack_speed_mult: f32,
    pub move_speed_mult: f32,
    pub area_mult: f32,
    pub crit_chance: f32,
    pub crit_damage: f32,
    pub rage_active: bool,
    pub counter_crit_timer: f32,
}

impl Default for PlayerStats {
    fn default() -> Self {
        Self {
            damage_mult: 1.0,
            attack_speed_mult: 1.0,
            move_speed_mult: 1.0,
            area_mult: 1.0,
            crit_chance: 0.12,
            crit_damage: 1.75,
            rage_active: false,
            counter_crit_timer: 0.0,
        }
    }
}

/// Output of a balanced damage calculation.
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct DamageResult {
    pub amount: f32,
    pub effective_damage_mult: f32,
    pub crit_tier: u8,
    pub is_crit: bool,
    pub is_super_crit: bool,
}

/// Steeper v2.5.0 XP curve preventing runaway early-floor over-leveling.
#[must_use]
pub fn xp_for_level(level: u32) -> u32 {
    let lv = level.max(1);
    let n = f64::from(lv - 1);
    let xp = 22.0 + n * 18.0 + n.powf(1.62) * 9.0;
    xp.round().max(1.0) as u32
}

/// Soft-caps `damage_mult` past `2.5x` using diminishing returns.
#[inline]
#[must_use]
pub fn effective_damage_mult(raw_mult: f32) -> f32 {
    let m = raw_mult.max(0.25);
    if m <= DAMAGE_SOFT_CAP {
        m
    } else {
        DAMAGE_SOFT_CAP + (1.0 + (m - DAMAGE_SOFT_CAP)).powf(0.6) - 1.0
    }
}

/// Clamps attack speed multiplier to `[0.4, MAX_ATTACK_SPEED_MULT]`.
#[inline]
#[must_use]
pub fn effective_attack_speed(raw_mult: f32) -> f32 {
    raw_mult.clamp(0.4, MAX_ATTACK_SPEED_MULT)
}

/// Computes balanced hit damage with diminishing returns and capped Tier-2 Super-Crits.
#[must_use]
pub fn compute_balanced_damage(
    base_damage: f32,
    stats: &PlayerStats,
    bonus_crit: f32,
    roll_0_to_1: f32,
) -> DamageResult {
    let eff_mult = effective_damage_mult(stats.damage_mult);
    let rage_mult = if stats.rage_active { 1.35 } else { 1.0 };
    let counter_bonus = if stats.counter_crit_timer > 0.0 {
        0.35
    } else {
        0.0
    };

    let total_crit = (stats.crit_chance + bonus_crit + counter_bonus).max(0.0);
    let guaranteed = total_crit.floor() as u32;
    let frac = total_crit - total_crit.floor();
    let extra = u32::from(roll_0_to_1.clamp(0.0, 0.999_999) < frac);
    let crit_tier = guaranteed
        .saturating_add(extra)
        .min(u32::from(MAX_CRIT_TIER)) as u8;

    let crit_mult = match crit_tier {
        0 => 1.0,
        1 => stats.crit_damage.clamp(1.25, 2.0),
        _ => (1.0 + 2.0 * (stats.crit_damage.clamp(1.25, 2.0) - 1.0)).min(2.25),
    };

    let amount = (base_damage.max(1.0) * eff_mult * rage_mult * crit_mult)
        .round()
        .max(1.0);

    DamageResult {
        amount,
        effective_damage_mult: eff_mult,
        crit_tier,
        is_crit: crit_tier >= 1,
        is_super_crit: crit_tier >= 2,
    }
}

/// Active 3-hit melee combo step.
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum ComboStep {
    Light1,
    Light2,
    HeavyFinisher,
}

impl ComboStep {
    #[must_use]
    pub const fn damage_mult(self) -> f32 {
        match self {
            Self::Light1 => 1.0,
            Self::Light2 => 1.18,
            Self::HeavyFinisher => 1.65,
        }
    }

    #[must_use]
    pub const fn posture_damage(self) -> f32 {
        match self {
            Self::Light1 => 12.0,
            Self::Light2 => 16.0,
            Self::HeavyFinisher => 32.0,
        }
    }
}

/// Tracks active 3-hit melee combo progression and reset window.
#[derive(Copy, Clone, Debug, Default)]
pub struct ComboState {
    step_index: u8,
    last_attack_time: f32,
    cooldown: f32,
}

impl ComboState {
    pub fn tick(&mut self, dt: f32) {
        self.cooldown = (self.cooldown - dt).max(0.0);
    }

    /// Triggers the next melee step if off cooldown, resetting after 1.15s of inactivity.
    pub fn trigger_attack(&mut self, now: f32) -> Option<ComboStep> {
        if self.cooldown > 0.0 {
            return None;
        }
        if now - self.last_attack_time > 1.15 {
            self.step_index = 0;
        }
        let step = match self.step_index {
            0 => ComboStep::Light1,
            1 => ComboStep::Light2,
            _ => ComboStep::HeavyFinisher,
        };
        self.step_index = (self.step_index + 1) % 3;
        self.last_attack_time = now;
        self.cooldown = match step {
            ComboStep::Light1 => 0.24,
            ComboStep::Light2 => 0.26,
            ComboStep::HeavyFinisher => 0.42,
        };
        Some(step)
    }
}

/// Active parry window (`0.22s`) that deflects enemy projectiles at `2.2x` damage.
#[derive(Copy, Clone, Debug, Default)]
pub struct ParryWindow {
    pub active_timer: f32,
    pub cooldown_timer: f32,
}

impl ParryWindow {
    pub const ACTIVE_DURATION: f32 = 0.22;
    pub const COOLDOWN_DURATION: f32 = 0.90;
    pub const REFLECT_DAMAGE_MULT: f32 = 2.2;
    pub const BOSS_POSTURE_BONUS: f32 = 35.0;

    pub fn tick(&mut self, dt: f32) {
        self.active_timer = (self.active_timer - dt).max(0.0);
        self.cooldown_timer = (self.cooldown_timer - dt).max(0.0);
    }

    pub fn trigger(&mut self) -> bool {
        if self.cooldown_timer > 0.0 {
            return false;
        }
        self.active_timer = Self::ACTIVE_DURATION;
        self.cooldown_timer = Self::COOLDOWN_DURATION;
        true
    }

    #[must_use]
    pub fn is_active(&self) -> bool {
        self.active_timer > 0.0
    }
}

/// Just-Dodge (`0.18s` dash-through-hazard window) granting `3.0s` of +35% Counter-Crit.
#[derive(Copy, Clone, Debug, Default)]
pub struct JustDodge {
    pub window_timer: f32,
}

impl JustDodge {
    pub const WINDOW_DURATION: f32 = 0.18;
    pub const COUNTER_CRIT_DURATION: f32 = 3.0;

    pub fn tick(&mut self, dt: f32) {
        self.window_timer = (self.window_timer - dt).max(0.0);
    }

    pub fn start_dash_window(&mut self) {
        self.window_timer = Self::WINDOW_DURATION;
    }

    #[must_use]
    pub fn is_active(&self) -> bool {
        self.window_timer > 0.0
    }
}

/// Per-weapon target ICD table preventing same-tick cleave + wave double-hits.
#[derive(Debug, Default)]
pub struct HitIcdTable {
    last_hit: HashMap<(WeaponId, u32), f32>,
}

impl HitIcdTable {
    /// Returns `true` if `weapon` can hit `target_id` at timestamp `now`, recording the hit.
    pub fn try_register_hit(&mut self, weapon: WeaponId, target_id: u32, now: f32) -> bool {
        let key = (weapon, target_id);
        if let Some(&prev) = self.last_hit.get(&key)
            && now - prev < WEAPON_HIT_ICD
        {
            return false;
        }
        self.last_hit.insert(key, now);
        true
    }

    pub fn clear(&mut self) {
        self.last_hit.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crit_scaling_caps_at_tier_two_and_sword_icd_prevents_double_dip() {
        let stats = PlayerStats {
            damage_mult: 3.5,
            crit_chance: 4.5,
            crit_damage: 1.75,
            ..Default::default()
        };
        let res = compute_balanced_damage(100.0, &stats, 0.0, 0.0);
        assert_eq!(res.crit_tier, 2);
        assert!(res.is_super_crit);
        assert!(res.effective_damage_mult < 3.5);

        let mut icd = HitIcdTable::default();
        assert!(icd.try_register_hit(WeaponId::Sword, 7, 1.0));
        assert!(!icd.try_register_hit(WeaponId::Sword, 7, 1.05));
        assert!(icd.try_register_hit(WeaponId::Sword, 7, 1.25));
    }

    #[test]
    fn combo_cycles_through_three_steps_and_resets_after_pause() {
        let mut combo = ComboState::default();
        assert_eq!(combo.trigger_attack(0.0), Some(ComboStep::Light1));
        combo.tick(0.3);
        assert_eq!(combo.trigger_attack(0.3), Some(ComboStep::Light2));
        combo.tick(0.3);
        assert_eq!(combo.trigger_attack(0.6), Some(ComboStep::HeavyFinisher));
        combo.tick(1.5);
        assert_eq!(combo.trigger_attack(2.1), Some(ComboStep::Light1));
    }

    #[test]
    fn xp_curve_is_strictly_increasing() {
        for lv in 1..25 {
            assert!(xp_for_level(lv + 1) > xp_for_level(lv));
        }
    }
}
