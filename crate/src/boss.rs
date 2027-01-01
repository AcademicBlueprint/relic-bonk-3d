use serde::{Deserialize, Serialize};

use crate::difficulty::DifficultyMods;
use crate::types::Difficulty;

/// Boss combat phase with invulnerable transition gates at 60% and 25% HP.
#[repr(u8)]
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BossPhase {
    #[default]
    Phase1 = 1,
    Phase2 = 2,
    Phase3 = 3,
}

/// Result of applying a player hit to the active floor boss.
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct BossHitOutcome {
    pub applied_dmg: f32,
    pub phase_changed: Option<BossPhase>,
    pub staggered_now: bool,
    pub blocked_by_phase_shield: bool,
    pub killed: bool,
}

/// Floor boss state machine with single-hit damage cap, 3 phases, and posture/stagger gauge.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BossState {
    pub floor: u8,
    pub hp: f32,
    pub max_hp: f32,
    pub phase: BossPhase,
    pub phase_invuln_timer: f32,
    pub posture: f32,
    pub max_posture: f32,
    pub stagger_timer: f32,
    pub alive: bool,
}

impl BossState {
    /// Maximum fraction of `max_hp` a single normal hit can deal (prevents one-shotting).
    pub const MAX_HIT_FRACTION: f32 = 0.08;
    /// Invulnerable transition shield duration (seconds) when entering Phase 2 or 3.
    pub const PHASE_SHIELD_SECS: f32 = 1.2;
    /// Stagger vulnerability duration (seconds) when posture breaks.
    pub const STAGGER_DURATION_SECS: f32 = 2.5;
    /// Damage multiplier while staggered.
    pub const STAGGER_DMG_MULT: f32 = 1.5;

    /// Spawns a floor boss (`floor` 1..=8) scaled by floor tier and difficulty.
    #[must_use]
    pub fn new(floor: u8, difficulty: Difficulty) -> Self {
        let clamped_floor = floor.clamp(1, 8);
        let floor_mults = [1.0_f32, 1.55, 2.3, 3.3, 4.5, 6.0, 8.0, 10.5];
        let floor_mult = floor_mults[(clamped_floor - 1) as usize];
        let diff = DifficultyMods::for_difficulty(difficulty);
        let max_hp = (2400.0 * floor_mult * diff.enemy_hp_mult).round();
        Self {
            floor: clamped_floor,
            hp: max_hp,
            max_hp,
            phase: BossPhase::Phase1,
            phase_invuln_timer: 0.0,
            posture: 0.0,
            max_posture: 100.0,
            stagger_timer: 0.0,
            alive: true,
        }
    }

    /// Advances boss timers cleanly so invulnerability and stagger always expire.
    pub fn tick(&mut self, dt: f32) {
        let step = dt.max(0.0);
        if self.phase_invuln_timer > 0.0 {
            self.phase_invuln_timer = (self.phase_invuln_timer - step).max(0.0);
        }
        if self.stagger_timer > 0.0 {
            self.stagger_timer = (self.stagger_timer - step).max(0.0);
        } else if self.posture > 0.0 {
            // Gentle posture recovery when not staggered
            self.posture = (self.posture - 4.0 * step).max(0.0);
        }
    }

    /// Applies damage and posture damage, enforcing anti-one-shot cap and phase gates.
    pub fn apply_damage(
        &mut self,
        raw_dmg: f32,
        posture_dmg: f32,
        one_hit_cheat: bool,
    ) -> BossHitOutcome {
        if !self.alive {
            return BossHitOutcome {
                applied_dmg: 0.0,
                phase_changed: None,
                staggered_now: false,
                blocked_by_phase_shield: false,
                killed: false,
            };
        }

        if one_hit_cheat {
            let dealt = self.hp;
            self.hp = 0.0;
            self.alive = false;
            self.phase_invuln_timer = 0.0;
            return BossHitOutcome {
                applied_dmg: dealt,
                phase_changed: None,
                staggered_now: false,
                blocked_by_phase_shield: false,
                killed: true,
            };
        }

        if self.phase_invuln_timer > 0.0 {
            return BossHitOutcome {
                applied_dmg: 0.0,
                phase_changed: None,
                staggered_now: false,
                blocked_by_phase_shield: true,
                killed: false,
            };
        }

        let stagger_mult = if self.stagger_timer > 0.0 {
            Self::STAGGER_DMG_MULT
        } else {
            1.0
        };
        let cap = (self.max_hp * Self::MAX_HIT_FRACTION).max(1.0);
        let mut applied = (raw_dmg.max(0.0) * stagger_mult).min(cap);

        // Enforce phase gates at 60% and 25% HP so bosses cannot be skipped in one burst
        let mut phase_changed = None;
        let phase2_hp = self.max_hp * 0.60;
        let phase3_hp = self.max_hp * 0.25;

        if self.phase == BossPhase::Phase1 && (self.hp - applied) <= phase2_hp {
            applied = (self.hp - phase2_hp).max(0.0);
            self.hp = phase2_hp;
            self.phase = BossPhase::Phase2;
            self.phase_invuln_timer = Self::PHASE_SHIELD_SECS;
            self.stagger_timer = 0.0;
            phase_changed = Some(BossPhase::Phase2);
        } else if self.phase == BossPhase::Phase2 && (self.hp - applied) <= phase3_hp {
            applied = (self.hp - phase3_hp).max(0.0);
            self.hp = phase3_hp;
            self.phase = BossPhase::Phase3;
            self.phase_invuln_timer = Self::PHASE_SHIELD_SECS;
            self.stagger_timer = 0.0;
            phase_changed = Some(BossPhase::Phase3);
        } else {
            self.hp = (self.hp - applied).max(0.0);
        }

        let mut staggered_now = false;
        if phase_changed.is_none() && self.stagger_timer <= 0.0 && posture_dmg > 0.0 {
            self.posture = (self.posture + posture_dmg).min(self.max_posture);
            if self.posture >= self.max_posture {
                self.posture = 0.0;
                self.stagger_timer = Self::STAGGER_DURATION_SECS;
                staggered_now = true;
            }
        }

        let killed = self.hp <= 0.0;
        if killed {
            self.alive = false;
        }

        BossHitOutcome {
            applied_dmg: applied,
            phase_changed,
            staggered_now,
            blocked_by_phase_shield: false,
            killed,
        }
    }

    #[must_use]
    pub fn hp_ratio(&self) -> f32 {
        if self.max_hp <= 0.0 {
            0.0
        } else {
            (self.hp / self.max_hp).clamp(0.0, 1.0)
        }
    }

    #[must_use]
    pub fn posture_ratio(&self) -> f32 {
        if self.max_posture <= 0.0 {
            0.0
        } else {
            (self.posture / self.max_posture).clamp(0.0, 1.0)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn boss_cannot_be_one_shot_without_cheat_and_triggers_phase_two_gate() {
        let mut boss = BossState::new(1, Difficulty::Vanguard);
        let out = boss.apply_damage(99_999.0, 10.0, false);
        assert!(out.applied_dmg <= boss.max_hp * 0.08 + 1.0);
        assert!(boss.hp > 0.0);

        for _ in 0..10 {
            boss.tick(0.2);
            boss.apply_damage(500.0, 0.0, false);
        }
        assert_eq!(boss.phase, BossPhase::Phase2);
        assert!(boss.phase_invuln_timer > 0.0);
    }

    #[test]
    fn boss_invulnerability_always_expires_and_never_deadlocks() {
        let mut boss = BossState::new(1, Difficulty::Vanguard);
        boss.phase_invuln_timer = 1.2;
        boss.tick(1.25);
        assert_eq!(boss.phase_invuln_timer, 0.0);
        let out = boss.apply_damage(100.0, 20.0, false);
        assert!(out.applied_dmg > 0.0);
    }

    #[test]
    fn boss_one_hit_cheat_bypasses_cap_and_phase_gates() {
        let mut boss = BossState::new(1, Difficulty::EternalNightmare);
        let out = boss.apply_damage(50.0, 0.0, true);
        assert!(out.killed);
        assert_eq!(boss.hp, 0.0);
    }
}
