use thiserror::Error;

/// Domain errors returned by the Relic Bonk 3D core simulation.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum CoreError {
    #[error("invalid difficulty id: {0}")]
    InvalidDifficulty(u8),

    #[error("invalid hero id: {0}")]
    InvalidHero(u8),

    #[error("invalid weapon id: {0}")]
    InvalidWeapon(u8),

    #[error("invalid tome id: {0}")]
    InvalidTome(u8),

    #[error("invalid save data: {0}")]
    InvalidSave(String),
}
