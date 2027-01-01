use crate::types::Difficulty;

/// Scaling modifiers derived from the selected difficulty tier.
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct DifficultyMods {
    pub enemy_hp_mult: f32,
    pub enemy_dmg_mult: f32,
    pub boss_telegraph_speed: f32,
    pub heal_mult: f32,
    pub vault_gold_mult: f32,
    pub score_mult: f32,
}

impl DifficultyMods {
    /// Returns the balanced scaling preset for a difficulty tier.
    #[must_use]
    pub const fn for_difficulty(difficulty: Difficulty) -> Self {
        match difficulty {
            Difficulty::Pilgrim => Self {
                enemy_hp_mult: 0.75,
                enemy_dmg_mult: 0.70,
                boss_telegraph_speed: 0.85,
                heal_mult: 1.25,
                vault_gold_mult: 0.85,
                score_mult: 0.75,
            },
            Difficulty::Vanguard => Self {
                enemy_hp_mult: 1.0,
                enemy_dmg_mult: 1.0,
                boss_telegraph_speed: 1.0,
                heal_mult: 1.0,
                vault_gold_mult: 1.0,
                score_mult: 1.0,
            },
            Difficulty::RelicHunter => Self {
                enemy_hp_mult: 1.45,
                enemy_dmg_mult: 1.35,
                boss_telegraph_speed: 1.18,
                heal_mult: 0.85,
                vault_gold_mult: 1.35,
                score_mult: 1.45,
            },
            Difficulty::EternalNightmare => Self {
                enemy_hp_mult: 2.1,
                enemy_dmg_mult: 1.85,
                boss_telegraph_speed: 1.35,
                heal_mult: 0.65,
                vault_gold_mult: 1.85,
                score_mult: 2.1,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn difficulty_presets_scale_monotonically() {
        let presets = [
            DifficultyMods::for_difficulty(Difficulty::Pilgrim),
            DifficultyMods::for_difficulty(Difficulty::Vanguard),
            DifficultyMods::for_difficulty(Difficulty::RelicHunter),
            DifficultyMods::for_difficulty(Difficulty::EternalNightmare),
        ];
        for pair in presets.windows(2) {
            assert!(pair[1].enemy_hp_mult > pair[0].enemy_hp_mult);
            assert!(pair[1].enemy_dmg_mult > pair[0].enemy_dmg_mult);
            assert!(pair[1].score_mult > pair[0].score_mult);
            assert!(pair[1].vault_gold_mult > pair[0].vault_gold_mult);
        }
    }
}
