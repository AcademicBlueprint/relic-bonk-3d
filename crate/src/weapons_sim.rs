use serde::{Deserialize, Serialize};

use crate::combat::effective_attack_speed;
use crate::types::WeaponId;

/// Simulated weapon slot owned by the player.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct WeaponSlot {
    pub id: WeaponId,
    pub level: u8,
    pub damage: f32,
    pub cooldown: f32,
    pub count: u8,
    pub size: f32,
    pub knockback: f32,
    pub timer: f32,
    pub evolved: bool,
}

impl WeaponSlot {
    /// Creates a level-1 weapon instance with balanced baseline parameters.
    #[must_use]
    pub const fn new(id: WeaponId) -> Self {
        let (damage, cooldown, count, knockback) = match id {
            WeaponId::Sword => (26.0, 1.05, 1, 9.0),
            WeaponId::Lightning => (24.0, 1.25, 2, 3.5),
            WeaponId::Firestaff => (32.0, 1.35, 1, 7.0),
            WeaponId::Crags => (18.0, 0.35, 2, 8.5),
            WeaponId::Bone => (22.0, 0.95, 1, 5.5),
            WeaponId::Bow => (28.0, 0.85, 1, 4.5),
            WeaponId::Frost => (16.0, 1.40, 1, 4.0),
        };
        Self {
            id,
            level: 1,
            damage,
            cooldown,
            count,
            size: 1.0,
            knockback,
            timer: 0.15,
            evolved: false,
        }
    }

    /// Steps cooldown using capped `attack_speed_mult` and returns `true` when ready to fire.
    pub fn tick_ready(&mut self, dt: f32, attack_speed_mult: f32) -> bool {
        let rate = effective_attack_speed(attack_speed_mult);
        self.timer -= dt * rate;
        if self.timer <= 0.0 {
            self.timer = self.cooldown.max(0.22);
            true
        } else {
            false
        }
    }
}
