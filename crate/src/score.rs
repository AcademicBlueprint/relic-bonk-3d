use serde::{Deserialize, Serialize};

use crate::difficulty::DifficultyMods;
use crate::types::Difficulty;

/// Itemized score breakdown displayed on the post-run analytics screen.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ScoreBreakdown {
    pub kill_points: u64,
    pub combo_points: u64,
    pub parry_points: u64,
    pub secret_points: u64,
    pub floor_clear_points: u64,
    pub speed_bonus: u64,
    pub no_hit_bonus: u64,
}

/// Cheat-aware score engine tracking raw score and official leaderboard eligibility.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ScoreEngine {
    pub difficulty: Difficulty,
    pub raw_score: u64,
    pub cheats_used: bool,
    pub parries: u32,
    pub just_dodges: u32,
    pub secrets_found: u32,
    pub breakdown: ScoreBreakdown,
}

impl Default for ScoreEngine {
    fn default() -> Self {
        Self::new(Difficulty::Vanguard)
    }
}

impl ScoreEngine {
    #[must_use]
    pub fn new(difficulty: Difficulty) -> Self {
        Self {
            difficulty,
            raw_score: 0,
            cheats_used: false,
            parries: 0,
            just_dodges: 0,
            secrets_found: 0,
            breakdown: ScoreBreakdown::default(),
        }
    }

    #[inline]
    fn scale(points: u64, difficulty: Difficulty) -> u64 {
        let mult = f64::from(DifficultyMods::for_difficulty(difficulty).score_mult);
        ((points as f64) * mult).round().max(0.0) as u64
    }

    /// Awards points for an enemy, elite, or boss kill plus combo bonus.
    pub fn record_kill(&mut self, is_elite: bool, is_boss: bool, combo: u32, diff: Difficulty) {
        let base = if is_boss {
            2500
        } else if is_elite {
            350
        } else {
            50
        };
        let kill_pts = Self::scale(base, diff);
        let combo_pts = Self::scale(u64::from(combo.min(100)) * 4, diff);
        self.breakdown.kill_points = self.breakdown.kill_points.saturating_add(kill_pts);
        self.breakdown.combo_points = self.breakdown.combo_points.saturating_add(combo_pts);
        self.raw_score = self
            .raw_score
            .saturating_add(kill_pts)
            .saturating_add(combo_pts);
    }

    /// Awards points for a successful projectile parry deflect.
    pub fn record_parry(&mut self) {
        self.parries = self.parries.saturating_add(1);
        let pts = Self::scale(180, self.difficulty);
        self.breakdown.parry_points = self.breakdown.parry_points.saturating_add(pts);
        self.raw_score = self.raw_score.saturating_add(pts);
    }

    /// Awards points for a Just-Dodge counter-crit trigger.
    pub fn record_just_dodge(&mut self) {
        self.just_dodges = self.just_dodges.saturating_add(1);
        let pts = Self::scale(140, self.difficulty);
        self.breakdown.parry_points = self.breakdown.parry_points.saturating_add(pts);
        self.raw_score = self.raw_score.saturating_add(pts);
    }

    /// Awards points for discovering a Secret Relic Chamber or Hidden Buff.
    pub fn record_secret_discovery(&mut self) {
        self.secrets_found = self.secrets_found.saturating_add(1);
        let pts = Self::scale(1200, self.difficulty);
        self.breakdown.secret_points = self.breakdown.secret_points.saturating_add(pts);
        self.raw_score = self.raw_score.saturating_add(pts);
    }

    /// Awards floor completion, speed, and no-hit bonuses.
    pub fn record_floor_clear(&mut self, elapsed_secs: f32, took_damage: bool, diff: Difficulty) {
        let base_clear = Self::scale(1500, diff);
        let speed_raw = (120.0 - elapsed_secs).max(0.0) * 12.0;
        let speed_pts = Self::scale(speed_raw.round() as u64, diff);
        let no_hit_pts = if took_damage {
            0
        } else {
            Self::scale(1000, diff)
        };
        self.breakdown.floor_clear_points =
            self.breakdown.floor_clear_points.saturating_add(base_clear);
        self.breakdown.speed_bonus = self.breakdown.speed_bonus.saturating_add(speed_pts);
        self.breakdown.no_hit_bonus = self.breakdown.no_hit_bonus.saturating_add(no_hit_pts);
        self.raw_score = self
            .raw_score
            .saturating_add(base_clear)
            .saturating_add(speed_pts)
            .saturating_add(no_hit_pts);
    }

    /// Permanently marks this run as cheat-tainted, excluding it from official high scores.
    pub fn mark_cheats_used(&mut self) {
        self.cheats_used = true;
    }

    #[must_use]
    pub const fn raw_score(&self) -> u64 {
        self.raw_score
    }

    /// Returns `Some(score)` for legitimate runs, or `None` if cheats were used.
    #[must_use]
    pub const fn official_score(&self) -> Option<u64> {
        if self.cheats_used {
            None
        } else {
            Some(self.raw_score)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn score_engine_excludes_cheat_tainted_runs_from_official_high_score() {
        let mut sc = ScoreEngine::new(Difficulty::RelicHunter);
        sc.record_kill(false, true, 5, Difficulty::RelicHunter);
        assert!(sc.official_score().unwrap_or(0) > 0);
        sc.mark_cheats_used();
        assert_eq!(sc.official_score(), None);
        assert!(sc.raw_score() > 0);
    }
}
