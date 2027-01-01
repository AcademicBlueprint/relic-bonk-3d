use serde::{Deserialize, Serialize};

/// Single active floor objective (main quest or side task).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct QuestTask {
    pub id: String,
    pub title: String,
    pub progress: u32,
    pub target: u32,
    pub completed: bool,
    pub is_main: bool,
}

/// Tracks per-floor quests, discovered Lore Tablets, and permanent Secret Chamber buffs.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct QuestLog {
    pub floor_index: u8,
    pub tasks: Vec<QuestTask>,
    pub lore_discovered: Vec<u8>,
    pub secrets_discovered: Vec<u8>,
}

impl QuestLog {
    /// Initializes 1 main quest + 2 side tasks tailored to `floor_index` (0..=7).
    #[must_use]
    pub fn for_floor(floor_index: u8) -> Self {
        let f = floor_index.min(7);
        let slay_target = 18 + u32::from(f) * 6;
        let tasks = vec![
            QuestTask {
                id: format!("main_boss_{f}"),
                title: format!("Defeat Floor {} Guardian", f + 1),
                progress: 0,
                target: 1,
                completed: false,
                is_main: true,
            },
            QuestTask {
                id: format!("side_slay_{f}"),
                title: format!("Purge {slay_target} Relic Undead"),
                progress: 0,
                target: slay_target,
                completed: false,
                is_main: false,
            },
            QuestTask {
                id: format!("side_secret_{f}"),
                title: "Uncover Secret Relic Chamber".to_owned(),
                progress: 0,
                target: 1,
                completed: false,
                is_main: false,
            },
        ];
        Self {
            floor_index: f,
            tasks,
            lore_discovered: Vec::new(),
            secrets_discovered: Vec::new(),
        }
    }

    /// Transitions to a new floor while preserving discovered lore and secret buffs.
    pub fn advance_floor(&mut self, next_floor_index: u8) {
        let fresh = Self::for_floor(next_floor_index);
        self.floor_index = fresh.floor_index;
        self.tasks = fresh.tasks;
    }

    /// Advances kill-related floor tasks.
    pub fn on_kill(&mut self, is_boss: bool) {
        for task in &mut self.tasks {
            if task.completed {
                continue;
            }
            if is_boss && task.is_main {
                task.progress = task.target;
                task.completed = true;
            } else if !task.is_main && task.id.starts_with("side_slay_") {
                task.progress = task.progress.saturating_add(1).min(task.target);
                if task.progress >= task.target {
                    task.completed = true;
                }
            }
        }
    }

    /// Marks the Lore Tablet for `floor_index` as discovered.
    pub fn mark_lore_discovered(&mut self, floor_index: u8) -> bool {
        let f = floor_index.min(7);
        if !self.lore_discovered.contains(&f) {
            self.lore_discovered.push(f);
            true
        } else {
            false
        }
    }

    /// Marks the Secret Chamber & Hidden Buff for `floor_index` as discovered.
    pub fn mark_secret_discovered(&mut self, floor_index: u8) -> bool {
        let f = floor_index.min(7);
        let newly_found = if !self.secrets_discovered.contains(&f) {
            self.secrets_discovered.push(f);
            true
        } else {
            false
        };
        for task in &mut self.tasks {
            if task.id.starts_with("side_secret_") {
                task.progress = task.target;
                task.completed = true;
            }
        }
        newly_found
    }

    #[must_use]
    pub fn is_secret_discovered(&self, floor_index: u8) -> bool {
        self.secrets_discovered.contains(&floor_index.min(7))
    }

    #[must_use]
    pub fn tasks(&self) -> &[QuestTask] {
        &self.tasks
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quest_log_tracks_floor_tasks_and_secret_buffs() {
        let mut ql = QuestLog::for_floor(0);
        assert!(ql.tasks().len() >= 3);
        assert!(ql.mark_secret_discovered(0));
        assert!(ql.is_secret_discovered(0));
        assert!(!ql.mark_secret_discovered(0));
        ql.on_kill(true);
        assert!(ql.tasks().iter().any(|t| t.is_main && t.completed));
    }
}
