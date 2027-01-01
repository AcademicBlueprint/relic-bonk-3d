//! Weapon evolution synergy rules (Weapon Lv.5 + matching Tome Lv.2 -> Evolved form).

use serde::{Deserialize, Serialize};

/// Evolved weapon forms unlocked at Weapon Lv.5 + matching Tome Lv.2.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[repr(u8)]
pub enum EvolutionId {
    SolarGreatsword = 0,
    PhoenixFirestaff = 1,
    AstralCrags = 2,
    StarfallBow = 3,
    StormcallerTotem = 4,
    GlacialCataclysm = 5,
    EclipseDaggers = 6,
}

impl EvolutionId {
    /// Human-readable display name matching the JS config and Codex.
    #[must_use]
    pub const fn display_name(self) -> &'static str {
        match self {
            Self::SolarGreatsword => "Solar Greatsword",
            Self::PhoenixFirestaff => "Phoenix Firestaff",
            Self::AstralCrags => "Astral Crags",
            Self::StarfallBow => "Starfall Bow",
            Self::StormcallerTotem => "Stormcaller Totem",
            Self::GlacialCataclysm => "Glacial Cataclysm",
            Self::EclipseDaggers => "Eclipse Daggers",
        }
    }

    /// Damage multiplier bonus granted by the evolved weapon.
    #[must_use]
    pub const fn damage_bonus(self) -> f32 {
        match self {
            Self::SolarGreatsword => 1.35,
            Self::PhoenixFirestaff => 1.32,
            Self::AstralCrags => 1.30,
            Self::StarfallBow => 1.35,
            Self::StormcallerTotem => 1.35,
            Self::GlacialCataclysm => 1.28,
            Self::EclipseDaggers => 1.35,
        }
    }
}

/// Checks whether a weapon + tome pairing qualifies for evolution.
///
/// Requires `weapon_lv >= 5` and `tome_lv >= 2`.
#[must_use]
pub fn check_evolution(
    weapon_id: &str,
    weapon_lv: u8,
    tome_id: &str,
    tome_lv: u8,
) -> Option<EvolutionId> {
    if weapon_lv < 5 || tome_lv < 2 {
        return None;
    }
    match (weapon_id, tome_id) {
        ("sword", "might") => Some(EvolutionId::SolarGreatsword),
        ("firestaff", "area") => Some(EvolutionId::PhoenixFirestaff),
        ("crags", "aegis") => Some(EvolutionId::AstralCrags),
        ("bow", "precision") => Some(EvolutionId::StarfallBow),
        ("lightning", "haste") => Some(EvolutionId::StormcallerTotem),
        ("frost", "area") => Some(EvolutionId::GlacialCataclysm),
        ("daggers", "haste") => Some(EvolutionId::EclipseDaggers),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sword_lv5_plus_might_lv2_evolves_to_solar_greatsword() {
        assert_eq!(
            check_evolution("sword", 5, "might", 2),
            Some(EvolutionId::SolarGreatsword)
        );
        assert_eq!(
            EvolutionId::SolarGreatsword.display_name(),
            "Solar Greatsword"
        );
    }

    #[test]
    fn below_threshold_or_mismatched_tome_returns_none() {
        assert_eq!(check_evolution("sword", 4, "might", 2), None);
        assert_eq!(check_evolution("sword", 5, "might", 1), None);
        assert_eq!(check_evolution("sword", 5, "haste", 3), None);
    }

    #[test]
    fn all_seven_evolutions_resolve() {
        let pairs = [
            ("sword", "might", EvolutionId::SolarGreatsword),
            ("firestaff", "area", EvolutionId::PhoenixFirestaff),
            ("crags", "aegis", EvolutionId::AstralCrags),
            ("bow", "precision", EvolutionId::StarfallBow),
            ("lightning", "haste", EvolutionId::StormcallerTotem),
            ("frost", "area", EvolutionId::GlacialCataclysm),
            ("daggers", "haste", EvolutionId::EclipseDaggers),
        ];
        for (w, t, expected) in pairs {
            assert_eq!(check_evolution(w, 5, t, 2), Some(expected));
        }
    }
}
