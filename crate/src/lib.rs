pub mod boss;
pub mod buffers;
pub mod cheats;
pub mod combat;
pub mod difficulty;
pub mod error;
pub mod evolutions;
pub mod quests;
pub mod save;
pub mod score;
pub mod spatial;
pub mod types;
pub mod weapons_sim;
pub mod world;

use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::boss::{BossPhase, BossState};
use crate::cheats::CheatState;
use crate::combat::{
    ComboState, HitIcdTable, JustDodge, ParryWindow, PlayerStats, compute_balanced_damage,
    xp_for_level,
};
use crate::difficulty::DifficultyMods;
use crate::quests::QuestLog;
use crate::save::{ActiveRunV3, OwlAnchor, SaveFileV3, migrate_v2_to_v3};
use crate::score::ScoreEngine;
use crate::types::{Difficulty, HeroId, WeaponId};
use crate::world::{ARENA_RADIUS_LARGE, SpatialArena, clamp_to_arena, resolve_circle_obstacles};

/// Installs `console_error_panic_hook` so Rust panics surface clearly in browser DevTools.
#[wasm_bindgen]
pub fn init_panic_hook() {
    console_error_panic_hook::set_once();
}

/// Returns the semantic version of the compiled WASM simulation core.
#[wasm_bindgen]
#[must_use]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_owned()
}

/// Computes balanced XP required for `level` (v2.5.0 steeper curve).
#[wasm_bindgen]
#[must_use]
pub fn wasm_xp_for_level(level: u32) -> u32 {
    xp_for_level(level)
}

/// Migrates a v2 or v3 save JSON string into normalized v3 JSON.
#[wasm_bindgen]
pub fn wasm_migrate_save_json(json: &str) -> Result<String, JsValue> {
    let migrated = migrate_v2_to_v3(json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    serde_json::to_string(&migrated).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HudSnapshot<'a> {
    difficulty: &'static str,
    score: u64,
    official_score: Option<u64>,
    cheats_used: bool,
    parries: u32,
    just_dodges: u32,
    secrets_found: u32,
    boss_alive: bool,
    boss_hp_ratio: f32,
    boss_posture_ratio: f32,
    boss_phase: u8,
    boss_staggered: bool,
    boss_invuln: bool,
    parry_active: bool,
    parry_cooldown: f32,
    counter_crit_timer: f32,
    quests: &'a QuestLog,
    breakdown: &'a crate::score::ScoreBreakdown,
}

/// Coarse-grained WASM simulation facade owned by the browser main loop.
#[wasm_bindgen]
pub struct GameWorld {
    hero: HeroId,
    difficulty: Difficulty,
    stage_index: u8,
    elapsed: f32,
    arena: SpatialArena,
    stats: PlayerStats,
    combo: ComboState,
    parry: ParryWindow,
    just_dodge: JustDodge,
    icd: HitIcdTable,
    boss: Option<BossState>,
    score: ScoreEngine,
    quests: QuestLog,
    cheats: CheatState,
    owl_anchor: OwlAnchor,
    owl_statues_activated: Vec<String>,
    player_x: f32,
    player_z: f32,
    rng_state: u32,
}

#[wasm_bindgen]
impl GameWorld {
    /// Creates a new simulation world for a hero and difficulty tier.
    #[wasm_bindgen(constructor)]
    pub fn new(hero_id: u8, difficulty_id: u8) -> Result<Self, JsValue> {
        let hero = HeroId::try_from(hero_id).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let difficulty =
            Difficulty::try_from(difficulty_id).map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(Self {
            hero,
            difficulty,
            stage_index: 0,
            elapsed: 0.0,
            arena: SpatialArena::default(),
            stats: PlayerStats::default(),
            combo: ComboState::default(),
            parry: ParryWindow::default(),
            just_dodge: JustDodge::default(),
            icd: HitIcdTable::default(),
            boss: None,
            score: ScoreEngine::new(difficulty),
            quests: QuestLog::for_floor(0),
            cheats: CheatState::default(),
            owl_anchor: OwlAnchor::default(),
            owl_statues_activated: Vec::new(),
            player_x: 0.0,
            player_z: 10.0,
            rng_state: 0x5EED_2501,
        })
    }

    fn next_rand(&mut self) -> f32 {
        self.rng_state = self
            .rng_state
            .wrapping_mul(1_664_525)
            .wrapping_add(1_013_904_223);
        (self.rng_state as f32) / (u32::MAX as f32)
    }

    /// Single coarse per-frame simulation tick called once per animation frame from JS.
    pub fn step(&mut self, dt: f32, player_x: f32, player_z: f32) {
        let step_dt = dt.clamp(0.0, 0.1);
        self.elapsed += step_dt;
        self.combo.tick(step_dt);
        self.parry.tick(step_dt);
        self.just_dodge.tick(step_dt);
        if self.stats.counter_crit_timer > 0.0 {
            self.stats.counter_crit_timer = (self.stats.counter_crit_timer - step_dt).max(0.0);
        }
        if let Some(boss) = &mut self.boss {
            boss.tick(step_dt);
        }
        let (ox, oz) = resolve_circle_obstacles(player_x, player_z, 0.7, &self.arena.obstacles);
        let (cx, cz) = clamp_to_arena(ox, oz, self.arena.radius);
        self.player_x = cx;
        self.player_z = cz;
    }

    /// Sets the active arena radius (130m main floor vs 28m secret chamber).
    pub fn set_arena_radius(&mut self, radius: f32) {
        self.arena.radius = radius.clamp(12.0, ARENA_RADIUS_LARGE);
    }

    /// Syncs player combat stats from the JS state facade.
    #[allow(clippy::too_many_arguments)]
    pub fn sync_player_stats(
        &mut self,
        damage_mult: f32,
        attack_speed_mult: f32,
        move_speed_mult: f32,
        area_mult: f32,
        crit_chance: f32,
        crit_damage: f32,
        rage_active: bool,
    ) {
        self.stats.damage_mult = damage_mult;
        self.stats.attack_speed_mult = attack_speed_mult;
        self.stats.move_speed_mult = move_speed_mult;
        self.stats.area_mult = area_mult;
        self.stats.crit_chance = crit_chance;
        self.stats.crit_damage = crit_damage;
        self.stats.rage_active = rage_active;
    }

    /// Packs enemy state from JS into zero-copy WASM linear memory buffers and rebuilds the spatial grid.
    pub fn pack_enemies(&mut self, flat: &[f32]) {
        self.arena.buffers.clear();
        let mut grid_entries = Vec::with_capacity(flat.len() / 8);
        for chunk in flat.as_chunks::<8>().0 {
            let id = chunk[0] as u32;
            let kind = chunk[1] as u8;
            let x = chunk[2];
            let y = chunk[3];
            let z = chunk[4];
            let yaw = chunk[5];
            let hp_ratio = chunk[6];
            let flags = chunk[7] as u32;
            self.arena
                .buffers
                .push_enemy(id, kind, x, y, z, yaw, hp_ratio, flags);
            grid_entries.push((id, x, z));
        }
        self.arena.grid.rebuild(&grid_entries);
    }

    #[must_use]
    pub fn enemy_ptr(&self) -> *const f32 {
        self.arena.buffers.enemy_ptr()
    }

    #[must_use]
    pub fn enemy_len(&self) -> usize {
        self.arena.buffers.enemy_len()
    }

    #[must_use]
    pub fn proj_ptr(&self) -> *const f32 {
        self.arena.buffers.proj_ptr()
    }

    #[must_use]
    pub fn proj_len(&self) -> usize {
        self.arena.buffers.proj_len()
    }

    #[must_use]
    pub fn pickup_ptr(&self) -> *const f32 {
        self.arena.buffers.pickup_ptr()
    }

    #[must_use]
    pub fn pickup_len(&self) -> usize {
        self.arena.buffers.pickup_len()
    }

    /// Advances to a new floor index (0..=7).
    pub fn set_floor(&mut self, stage_index: u8) {
        self.stage_index = stage_index.min(7);
        self.boss = None;
        self.icd.clear();
        self.quests.advance_floor(self.stage_index);
    }

    /// Spawns the balanced 3-phase floor boss.
    pub fn spawn_boss(&mut self, floor_1_based: u8) -> f32 {
        let boss = BossState::new(floor_1_based, self.difficulty);
        let max_hp = boss.max_hp;
        self.boss = Some(boss);
        max_hp
    }

    /// Applies damage to the active floor boss and returns packed outcome `[applied_dmg, phase_changed, staggered, blocked, killed]`.
    pub fn apply_boss_hit(&mut self, raw_dmg: f32, posture_dmg: f32) -> Vec<f32> {
        let Some(boss) = &mut self.boss else {
            return vec![0.0, 0.0, 0.0, 0.0, 0.0];
        };
        let out = boss.apply_damage(raw_dmg, posture_dmg, self.cheats.one_hit_kill);
        let phase_val = match out.phase_changed {
            Some(BossPhase::Phase2) => 2.0,
            Some(BossPhase::Phase3) => 3.0,
            _ => 0.0,
        };
        vec![
            out.applied_dmg,
            phase_val,
            if out.staggered_now { 1.0 } else { 0.0 },
            if out.blocked_by_phase_shield {
                1.0
            } else {
                0.0
            },
            if out.killed { 1.0 } else { 0.0 },
        ]
    }

    /// Computes balanced player damage `[amount, crit_tier]` with diminishing returns and Tier-2 Super-Crit cap.
    pub fn compute_damage(&mut self, base_damage: f32, bonus_crit: f32) -> Vec<f32> {
        let roll = self.next_rand();
        let res = compute_balanced_damage(base_damage, &self.stats, bonus_crit, roll);
        vec![res.amount, f32::from(res.crit_tier)]
    }

    /// Checks per-weapon target ICD (`0.18s`) to prevent Sword cleave+wave double-hits.
    pub fn try_weapon_hit(&mut self, weapon_id: u8, target_id: u32) -> bool {
        let Ok(weapon) = WeaponId::try_from(weapon_id) else {
            return true;
        };
        self.icd.try_register_hit(weapon, target_id, self.elapsed)
    }

    /// Triggers the next 3-hit active melee combo step; returns `0` if on cooldown, else `1`, `2`, or `3`.
    pub fn trigger_melee_combo(&mut self) -> u8 {
        match self.combo.trigger_attack(self.elapsed) {
            Some(crate::combat::ComboStep::Light1) => 1,
            Some(crate::combat::ComboStep::Light2) => 2,
            Some(crate::combat::ComboStep::HeavyFinisher) => 3,
            None => 0,
        }
    }

    /// Triggers the active `0.22s` Parry window.
    pub fn trigger_parry(&mut self) -> bool {
        self.parry.trigger()
    }

    #[must_use]
    pub fn is_parry_active(&self) -> bool {
        self.parry.is_active()
    }

    /// Starts the `0.18s` Just-Dodge window on dash start.
    pub fn start_dash_window(&mut self) {
        self.just_dodge.start_dash_window();
    }

    /// Confirms a Just-Dodge evade, granting `3.0s` of +35% Counter-Crit and score bonus.
    pub fn confirm_just_dodge(&mut self) -> bool {
        if self.just_dodge.is_active() {
            self.stats.counter_crit_timer = JustDodge::COUNTER_CRIT_DURATION;
            self.just_dodge.window_timer = 0.0;
            self.score.record_just_dodge();
            true
        } else {
            false
        }
    }

    pub fn record_parry_success(&mut self) {
        self.score.record_parry();
        if let Some(boss) = &mut self.boss {
            boss.apply_damage(0.0, ParryWindow::BOSS_POSTURE_BONUS, false);
        }
    }

    pub fn record_kill(&mut self, is_elite: bool, is_boss: bool, combo: u32) {
        self.score
            .record_kill(is_elite, is_boss, combo, self.difficulty);
        self.quests.on_kill(is_boss);
    }

    pub fn record_floor_clear(&mut self, stage_elapsed: f32, took_damage: bool) {
        self.score
            .record_floor_clear(stage_elapsed, took_damage, self.difficulty);
    }

    pub fn record_secret_discovery(&mut self, floor_index: u8) -> bool {
        let newly = self.quests.mark_secret_discovered(floor_index);
        if newly {
            self.score.record_secret_discovery();
        }
        newly
    }

    pub fn record_lore_discovery(&mut self, floor_index: u8) -> bool {
        self.quests.mark_lore_discovered(floor_index)
    }

    /// Toggles a sandbox cheat and marks the run as cheat-tainted.
    pub fn set_cheat(&mut self, name: &str, value: f32) -> bool {
        let ok = self.cheats.set_cheat(name, value);
        if self.cheats.cheats_used {
            self.score.mark_cheats_used();
        }
        ok
    }

    #[must_use]
    pub fn difficulty_enemy_hp_mult(&self) -> f32 {
        DifficultyMods::for_difficulty(self.difficulty).enemy_hp_mult
    }

    #[must_use]
    pub fn difficulty_enemy_dmg_mult(&self) -> f32 {
        DifficultyMods::for_difficulty(self.difficulty).enemy_dmg_mult
    }

    #[must_use]
    pub fn difficulty_vault_gold_mult(&self) -> f32 {
        DifficultyMods::for_difficulty(self.difficulty).vault_gold_mult
    }

    /// Saves the current Owl Statue anchor and returns serialized v3 active-run JSON.
    pub fn save_at_owl_statue(&mut self, statue_id: &str, x: f32, z: f32) -> String {
        self.owl_anchor = OwlAnchor {
            statue_id: statue_id.to_owned(),
            x,
            z,
        };
        if !self.owl_statues_activated.iter().any(|id| id == statue_id) {
            self.owl_statues_activated.push(statue_id.to_owned());
        }
        let snapshot = ActiveRunV3 {
            hero_id: self.hero,
            difficulty: self.difficulty,
            stage_index: self.stage_index,
            elapsed: self.elapsed,
            owl_anchor: self.owl_anchor.clone(),
            owl_statues_activated: self.owl_statues_activated.clone(),
            score: self.score.clone(),
            quests: self.quests.clone(),
            cheats: self.cheats.clone(),
            ..ActiveRunV3::default()
        };
        serde_json::to_string(&snapshot).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Loads a v2 or v3 save JSON payload into this world.
    pub fn load_save_json(&mut self, json: &str) -> Result<(), JsValue> {
        let save: SaveFileV3 =
            migrate_v2_to_v3(json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        if let Some(run) = save.active_run {
            self.hero = run.hero_id;
            self.difficulty = run.difficulty;
            self.stage_index = run.stage_index;
            self.elapsed = run.elapsed;
            self.owl_anchor = run.owl_anchor;
            self.owl_statues_activated = run.owl_statues_activated;
            self.score = run.score;
            self.quests = run.quests;
            self.cheats = run.cheats;
            if self.cheats.cheats_used {
                self.score.mark_cheats_used();
            }
        }
        Ok(())
    }

    /// Returns a compact JSON HUD snapshot for dirty-checked UI rendering.
    #[must_use]
    pub fn hud_snapshot_json(&self) -> String {
        let (
            boss_alive,
            boss_hp_ratio,
            boss_posture_ratio,
            boss_phase,
            boss_staggered,
            boss_invuln,
        ) = match &self.boss {
            Some(b) => (
                b.alive,
                b.hp_ratio(),
                b.posture_ratio(),
                b.phase as u8,
                b.stagger_timer > 0.0,
                b.phase_invuln_timer > 0.0,
            ),
            None => (false, 0.0, 0.0, 1, false, false),
        };
        let snap = HudSnapshot {
            difficulty: self.difficulty.as_str(),
            score: self.score.raw_score(),
            official_score: self.score.official_score(),
            cheats_used: self.score.cheats_used,
            parries: self.score.parries,
            just_dodges: self.score.just_dodges,
            secrets_found: self.score.secrets_found,
            boss_alive,
            boss_hp_ratio,
            boss_posture_ratio,
            boss_phase,
            boss_staggered,
            boss_invuln,
            parry_active: self.parry.is_active(),
            parry_cooldown: self.parry.cooldown_timer,
            counter_crit_timer: self.stats.counter_crit_timer,
            quests: &self.quests,
            breakdown: &self.score.breakdown,
        };
        serde_json::to_string(&snap).unwrap_or_else(|_| "{}".to_owned())
    }
}

/// Checks whether a weapon + tome combination qualifies for weapon evolution.
#[wasm_bindgen]
#[must_use]
pub fn wasm_check_evolution(
    weapon_id: &str,
    weapon_lv: u8,
    tome_id: &str,
    tome_lv: u8,
) -> Option<String> {
    evolutions::check_evolution(weapon_id, weapon_lv, tome_id, tome_lv)
        .map(|evo| evo.display_name().to_string())
}
