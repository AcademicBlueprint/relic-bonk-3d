# Changelog

## v2.5.0 — Rust/WASM Simulation Core, 130m Arenas, Secret Chambers, Active Combat & UI Overhaul
- **Rust 2024 + WebAssembly Core (`crate/`, `pkg/`, `src/wasm_bridge.js`)**:
  - New `relic_bonk_core` crate compiled to `wasm32-unknown-unknown` via `wasm-pack` with `opt-level = 3`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, and strict Clippy lints (`correctness = "deny"`, zero `.unwrap()` in production paths).
  - Spatial hash `UniformGrid`, zero-copy `Float32Array` render buffers with detached `ArrayBuffer` guard, 4 difficulty presets (*Pilgrim*, *Vanguard*, *Relic Hunter*, *Eternal Nightmare*), balanced combat scaling (soft-capped damage diminishing returns, `2.75x` attack speed cap, Tier-2 Super-Crit `2.25x` cap, `0.18s` weapon hit ICD), 3-phase boss engine with 8% max-hit cap and non-deadlocking phase shields, posture/stagger, Score/Quest engines, Cheat taint lock, v3 Owl Statue save schema (with v2 migration), and 7 weapon evolution rules.
- **Expanded 130m Arenas & Secret Chambers (`src/arena.js`, `src/secret_chamber.js`, `src/dispose.js`)**:
  - Scaled arenas to `ARENA_RADIUS = 130m` using `THREE.InstancedMesh` for pillars, sconces, and flames (`< 45` draw calls) plus texel-snapped directional sun shadow anchoring.
  - Added 2 Owl Statues per floor (exact coordinate save + 30% HP & full shield heal), 1 Ancient Lore Tablet per floor, 3 Shrines, and 2 Hidden Secret Loading Zones transitioning into instanced `28m` Secret Chambers with 8 unique Secret Relics (*Phoenix Ember*, *Vampiric Fang*, *Soul Mirror*, *Titan Greaves*, etc.).
  - Explicit GPU geometry/material/texture disposal (`disposeObject`) across floor and chamber transitions.
- **Active Combat & Controls (`src/weapons.js`, `src/enemies.js`, `src/input.js`)**:
  - Added active 3-hit melee combo (`J` / `LMB`), timed Parry deflect (`Q` / `RMB`), and Just-Dodge (`Shift`) on top of the 7 auto-firing weapons and 7 Weapon Evolutions (Weapon Lv.5 + matching Tome Lv.2).
  - Unified `InputController` with 140ms action buffers, blur/visibility key reset, Gamepad API support, FIFO `createModalQueue()`, and safe `KeyR` (prevents accidental run wipes).
  - Instanced particles and XP/gold shards with pooled materials for stable 60 FPS on 4:3 Android tablets.
- **Procedural Adaptive Audio (`src/audio.js`)**:
  - Lookahead Web Audio BGM sequencer adapting dynamically across `title`, `combat`, `boss`, `secret`, and `victory` states, with separate BGM/SFX gain sliders and new Parry, Just-Dodge, Owl Chime, Secret Portal, Boss Phase, and Combo Finisher SFX.
- **UI, 3D Hero Preview & DevOps (`src/ui.js`, `src/hero_preview.js`, `.github/workflows/`)**:
  - Interactive 3D rotating Hero Preview pedestal on the Title Screen, Difficulty selector, Relic Codex (Lore / Secret Relics / Evolutions), Owl & Lore modals, Tabbed Pause modal (`Game`, `Audio & Graphics`, `Cheats / Sandbox`), end-of-run per-weapon Damage Analytics, dirty-flag HUD caching, Perf HUD, Adaptive DPR (`1.5 -> 1.25 -> 1.0`), and ergonomic 4:3 multi-touch buttons (`ATK`, `PARRY`, `DASH`, `JUMP`, `SLAM`, `USE`).
  - Automated GitHub Actions CI (`ci.yml`) and GitHub Pages + Release deployment (`deploy.yml`).

## v2.0.0 — 8 Floors, Relic Vault, Save System & UI Polish
- **5 New Escalating Floors (8 Floors Total)**:
  - Floor 4: *Ashen Catacombs* (Boss: *Ashbound Warden*)
  - Floor 5: *Sunken Jade Crypt* (Boss: *Jade Lich-King*)
  - Floor 6: *Crimson Crucible* (Boss: *Molten Juggernaut*)
  - Floor 7: *Astral Spire* (Boss: *Void Harbinger*)
  - Floor 8: *Throne of the Eternal Bonk* (Boss: *The Eternal Bonklord*)
  - Every floor scales enemy HP, movement speed, spawn cadence, elite spawn chance, and multi-slam / radial-nova boss patterns.
- **Improved Save File & Relic Vault**:
  - Mid-run auto-save on level-up, floor transitions, and Pause → **Save & Exit**, with a **Continue Saved Run** banner on the title screen.
  - Persistent **Relic Vault** where banked gold unlocks permanent upgrades (*Vitality*, *Relic Ward*, *Forge Might*, *Strider*, *Keen Edge*).
  - **Export Save (.json)** and **Import Save (.json)** buttons for cross-device backup and transfer.
- **UI & HUD Polish**:
  - Live circular **Tactical Minimap** showing Shrines, Boss Altar, Stage Portal, enemies, elites, bosses, and player position.
  - Dash cooldown & Air-Slam status pills, active Tome build chips, and Hero stat preview badges.
- **Bundle**: Attached `relic_bonk_3d.html` single-file playable build.
