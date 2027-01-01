use serde::{Deserialize, Serialize};

use crate::cheats::CheatState;
use crate::error::CoreError;
use crate::quests::QuestLog;
use crate::score::ScoreEngine;
use crate::types::{Difficulty, HeroId};

/// Permanent Relic Vault meta-upgrade ranks.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct MetaRanks {
    pub vitality: u8,
    pub aegis: u8,
    pub might: u8,
    pub swift: u8,
    pub precision: u8,
}

/// Persistent player profile across runs (v3).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ProfileV3 {
    pub best_kills: u32,
    pub best_time: u32,
    pub best_stage: u8,
    pub best_score: u64,
    pub vault_gold: u32,
    pub total_runs: u32,
    pub meta: MetaRanks,
}

/// Exact Owl Statue checkpoint coordinates saved mid-run.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OwlAnchor {
    pub statue_id: String,
    pub x: f32,
    pub z: f32,
}

impl Default for OwlAnchor {
    fn default() -> Self {
        Self {
            statue_id: "owl_0".to_owned(),
            x: 0.0,
            z: 10.0,
        }
    }
}

/// Version 3 mid-run snapshot including Owl Statue anchor, difficulty, quests, score, and cheats.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ActiveRunV3 {
    pub hero_id: HeroId,
    pub difficulty: Difficulty,
    pub stage_index: u8,
    pub stage_elapsed: f32,
    pub elapsed: f32,
    pub kills: u32,
    pub gold: u32,
    pub level: u32,
    pub xp: u32,
    pub boss_spawned: bool,
    pub boss_defeated: bool,
    pub portal_active: bool,
    pub owl_anchor: OwlAnchor,
    pub owl_statues_activated: Vec<String>,
    pub score: ScoreEngine,
    pub quests: QuestLog,
    pub cheats: CheatState,
}

impl Default for ActiveRunV3 {
    fn default() -> Self {
        Self {
            hero_id: HeroId::Knight,
            difficulty: Difficulty::Vanguard,
            stage_index: 0,
            stage_elapsed: 0.0,
            elapsed: 0.0,
            kills: 0,
            gold: 0,
            level: 1,
            xp: 0,
            boss_spawned: false,
            boss_defeated: false,
            portal_active: false,
            owl_anchor: OwlAnchor::default(),
            owl_statues_activated: Vec::new(),
            score: ScoreEngine::default(),
            quests: QuestLog::for_floor(0),
            cheats: CheatState::default(),
        }
    }
}

/// Top-level version 3 save envelope.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SaveFileV3 {
    pub game: String,
    pub version: u8,
    pub profile: ProfileV3,
    pub active_run: Option<ActiveRunV3>,
}

impl Default for SaveFileV3 {
    fn default() -> Self {
        Self {
            game: "Relic Bonk 3D".to_owned(),
            version: 3,
            profile: ProfileV3::default(),
            active_run: None,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacySaveEnvelope {
    #[serde(default)]
    version: u8,
    #[serde(default)]
    profile: ProfileV3,
    #[serde(default)]
    active_run: Option<serde_json::Value>,
}

/// Migrates a v2 or v3 JSON save payload into a validated `SaveFileV3`.
pub fn migrate_v2_to_v3(json: &str) -> Result<SaveFileV3, CoreError> {
    let raw: LegacySaveEnvelope =
        serde_json::from_str(json).map_err(|e| CoreError::InvalidSave(e.to_string()))?;

    if raw.version >= 3 {
        let mut parsed: SaveFileV3 =
            serde_json::from_str(json).map_err(|e| CoreError::InvalidSave(e.to_string()))?;
        parsed.version = 3;
        if parsed.profile.best_stage == 0 {
            parsed.profile.best_stage = 1;
        }
        return Ok(parsed);
    }

    let mut profile = raw.profile;
    if profile.best_stage == 0 {
        profile.best_stage = 1;
    }

    let active_run = raw.active_run.map(|val| {
        let hero_name = val
            .get("heroId")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("knight");
        let hero_id = HeroId::from_name(hero_name).unwrap_or(HeroId::Knight);
        let stage_index = val
            .get("stageIndex")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0)
            .min(7) as u8;
        ActiveRunV3 {
            hero_id,
            difficulty: Difficulty::Vanguard,
            stage_index,
            stage_elapsed: val
                .get("stageElapsed")
                .and_then(serde_json::Value::as_f64)
                .unwrap_or(0.0) as f32,
            elapsed: val
                .get("elapsed")
                .and_then(serde_json::Value::as_f64)
                .unwrap_or(0.0) as f32,
            kills: val
                .get("kills")
                .and_then(serde_json::Value::as_u64)
                .unwrap_or(0) as u32,
            gold: val
                .get("gold")
                .and_then(serde_json::Value::as_u64)
                .unwrap_or(0) as u32,
            level: val
                .get("level")
                .and_then(serde_json::Value::as_u64)
                .unwrap_or(1)
                .max(1) as u32,
            xp: val
                .get("xp")
                .and_then(serde_json::Value::as_u64)
                .unwrap_or(0) as u32,
            quests: QuestLog::for_floor(stage_index),
            ..ActiveRunV3::default()
        }
    });

    Ok(SaveFileV3 {
        game: "Relic Bonk 3D".to_owned(),
        version: 3,
        profile,
        active_run,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_v3_round_trips_owl_statue_anchor_and_migrates_legacy_v2() {
        let legacy_v2 = r#"{"game":"Relic Bonk 3D","version":2,"profile":{"bestKills":42,"bestTime":120,"bestStage":3,"vaultGold":250,"totalRuns":4,"meta":{"vitality":2,"aegis":1,"might":0,"swift":0,"precision":0}},"activeRun":null}"#;
        let migrated = migrate_v2_to_v3(legacy_v2).expect("v2 migration must succeed");
        assert_eq!(migrated.version, 3);
        assert_eq!(migrated.profile.vault_gold, 250);
        assert_eq!(migrated.profile.meta.vitality, 2);

        let mut v3 = migrated;
        v3.active_run = Some(ActiveRunV3 {
            owl_anchor: OwlAnchor {
                statue_id: "owl_2_east".to_owned(),
                x: 44.5,
                z: -62.0,
            },
            ..ActiveRunV3::default()
        });
        let encoded = serde_json::to_string(&v3).expect("serialize v3");
        let decoded = migrate_v2_to_v3(&encoded).expect("reload v3");
        assert_eq!(
            decoded
                .active_run
                .expect("active run present")
                .owl_anchor
                .statue_id,
            "owl_2_east"
        );
    }
}
