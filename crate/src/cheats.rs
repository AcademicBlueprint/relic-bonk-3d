use serde::{Deserialize, Serialize};

/// Sandbox cheat flags with sticky `cheats_used` taint tracking.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CheatState {
    pub god_mode: bool,
    pub inf_dash: bool,
    pub one_hit_kill: bool,
    pub unlock_secrets: bool,
    pub speed_mult: f32,
    pub cheats_used: bool,
}

impl Default for CheatState {
    fn default() -> Self {
        Self {
            god_mode: false,
            inf_dash: false,
            one_hit_kill: false,
            unlock_secrets: false,
            speed_mult: 1.0,
            cheats_used: false,
        }
    }
}

impl CheatState {
    /// Applies a named cheat toggle or multiplier; marks `cheats_used = true` whenever enabled.
    pub fn set_cheat(&mut self, name: &str, value: f32) -> bool {
        let flag = value > 0.5;
        match name {
            "god_mode" => {
                self.god_mode = flag;
                if flag {
                    self.cheats_used = true;
                }
                true
            }
            "inf_dash" => {
                self.inf_dash = flag;
                if flag {
                    self.cheats_used = true;
                }
                true
            }
            "one_hit_kill" => {
                self.one_hit_kill = flag;
                if flag {
                    self.cheats_used = true;
                }
                true
            }
            "unlock_secrets" => {
                self.unlock_secrets = flag;
                if flag {
                    self.cheats_used = true;
                }
                true
            }
            "speed_mult" => {
                let clamped = value.clamp(1.0, 2.5);
                self.speed_mult = clamped;
                if clamped > 1.01 {
                    self.cheats_used = true;
                }
                true
            }
            "taint" => {
                self.cheats_used = true;
                true
            }
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enabling_any_cheat_permanently_taints_run() {
        let mut cheats = CheatState::default();
        assert!(!cheats.cheats_used);
        assert!(cheats.set_cheat("god_mode", 1.0));
        assert!(cheats.god_mode);
        assert!(cheats.cheats_used);
        assert!(cheats.set_cheat("god_mode", 0.0));
        assert!(!cheats.god_mode);
        assert!(cheats.cheats_used);
    }
}
