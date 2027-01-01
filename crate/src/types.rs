use serde::{Deserialize, Serialize};

use crate::error::CoreError;

/// Difficulty tier controlling enemy scaling, telegraph speed, and score multiplier.
#[repr(u8)]
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Pilgrim = 0,
    #[default]
    Vanguard = 1,
    RelicHunter = 2,
    EternalNightmare = 3,
}

impl TryFrom<u8> for Difficulty {
    type Error = CoreError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::Pilgrim),
            1 => Ok(Self::Vanguard),
            2 => Ok(Self::RelicHunter),
            3 => Ok(Self::EternalNightmare),
            other => Err(CoreError::InvalidDifficulty(other)),
        }
    }
}

impl Difficulty {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pilgrim => "pilgrim",
            Self::Vanguard => "vanguard",
            Self::RelicHunter => "relic_hunter",
            Self::EternalNightmare => "eternal_nightmare",
        }
    }

    pub fn from_name(name: &str) -> Result<Self, CoreError> {
        match name {
            "pilgrim" => Ok(Self::Pilgrim),
            "vanguard" => Ok(Self::Vanguard),
            "relic_hunter" => Ok(Self::RelicHunter),
            "eternal_nightmare" => Ok(Self::EternalNightmare),
            _ => Err(CoreError::InvalidDifficulty(u8::MAX)),
        }
    }
}

/// Playable hero archetypes.
#[repr(u8)]
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HeroId {
    #[default]
    Knight = 0,
    Mage = 1,
    Barbarian = 2,
    Rogue = 3,
}

impl TryFrom<u8> for HeroId {
    type Error = CoreError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::Knight),
            1 => Ok(Self::Mage),
            2 => Ok(Self::Barbarian),
            3 => Ok(Self::Rogue),
            other => Err(CoreError::InvalidHero(other)),
        }
    }
}

impl HeroId {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Knight => "knight",
            Self::Mage => "mage",
            Self::Barbarian => "barbarian",
            Self::Rogue => "rogue",
        }
    }

    pub fn from_name(name: &str) -> Result<Self, CoreError> {
        match name {
            "knight" => Ok(Self::Knight),
            "mage" => Ok(Self::Mage),
            "barbarian" => Ok(Self::Barbarian),
            "rogue" => Ok(Self::Rogue),
            _ => Err(CoreError::InvalidHero(u8::MAX)),
        }
    }
}

/// Auto-cast and active weapon identifiers.
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeaponId {
    Sword = 0,
    Lightning = 1,
    Firestaff = 2,
    Crags = 3,
    Bone = 4,
    Bow = 5,
    Frost = 6,
}

impl TryFrom<u8> for WeaponId {
    type Error = CoreError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::Sword),
            1 => Ok(Self::Lightning),
            2 => Ok(Self::Firestaff),
            3 => Ok(Self::Crags),
            4 => Ok(Self::Bone),
            5 => Ok(Self::Bow),
            6 => Ok(Self::Frost),
            other => Err(CoreError::InvalidWeapon(other)),
        }
    }
}

impl WeaponId {
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Sword => "sword",
            Self::Lightning => "lightning",
            Self::Firestaff => "firestaff",
            Self::Crags => "crags",
            Self::Bone => "bone",
            Self::Bow => "bow",
            Self::Frost => "frost",
        }
    }

    pub fn from_name(name: &str) -> Result<Self, CoreError> {
        match name {
            "sword" => Ok(Self::Sword),
            "lightning" => Ok(Self::Lightning),
            "firestaff" => Ok(Self::Firestaff),
            "crags" => Ok(Self::Crags),
            "bone" => Ok(Self::Bone),
            "bow" => Ok(Self::Bow),
            "frost" => Ok(Self::Frost),
            _ => Err(CoreError::InvalidWeapon(u8::MAX)),
        }
    }
}

/// Passive tome identifiers used for scaling and weapon evolutions.
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TomeId {
    Might = 0,
    Haste = 1,
    Swiftness = 2,
    Magnet = 3,
    Precision = 4,
    Aegis = 5,
}

impl TryFrom<u8> for TomeId {
    type Error = CoreError;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 => Ok(Self::Might),
            1 => Ok(Self::Haste),
            2 => Ok(Self::Swiftness),
            3 => Ok(Self::Magnet),
            4 => Ok(Self::Precision),
            5 => Ok(Self::Aegis),
            other => Err(CoreError::InvalidTome(other)),
        }
    }
}

impl TomeId {
    pub fn from_name(name: &str) -> Result<Self, CoreError> {
        match name {
            "might" => Ok(Self::Might),
            "haste" => Ok(Self::Haste),
            "swiftness" => Ok(Self::Swiftness),
            "magnet" => Ok(Self::Magnet),
            "precision" => Ok(Self::Precision),
            "aegis" => Ok(Self::Aegis),
            _ => Err(CoreError::InvalidTome(u8::MAX)),
        }
    }
}

/// Top-level game simulation mode.
#[repr(u8)]
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GameMode {
    #[default]
    Title = 0,
    Playing = 1,
    Paused = 2,
    LevelUp = 3,
    Chest = 4,
    OwlSave = 5,
    SecretChamber = 6,
    GameOver = 7,
    Victory = 8,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn difficulty_from_u8_rejects_out_of_range() {
        assert_eq!(Difficulty::try_from(0), Ok(Difficulty::Pilgrim));
        assert_eq!(Difficulty::try_from(3), Ok(Difficulty::EternalNightmare));
        assert!(Difficulty::try_from(9).is_err());
    }

    #[test]
    fn hero_and_weapon_conversions_round_trip() {
        for raw in 0..4u8 {
            let hero = HeroId::try_from(raw).expect("valid hero id");
            assert_eq!(HeroId::from_name(hero.as_str()), Ok(hero));
        }
        assert!(HeroId::try_from(7).is_err());

        for raw in 0..7u8 {
            let weapon = WeaponId::try_from(raw).expect("valid weapon id");
            assert_eq!(WeaponId::from_name(weapon.as_str()), Ok(weapon));
        }
        assert!(WeaponId::try_from(99).is_err());
    }
}
