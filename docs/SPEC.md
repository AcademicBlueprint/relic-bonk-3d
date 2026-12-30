# Relic Bonk 3D — Design & Technical Specification

## 1. Concept & Art Direction
**Relic Bonk 3D** is a fast-paced 3D roguelike horde-survivor web game inspired by *Megabonk*.
- **Visual Identity ("Sun-Baked Terracotta & Obsidian Relic-Forge")**: Warm amber-gold key lighting paired with cool twilight-indigo rim lighting, ACES Filmic tone mapping, atmospheric sunset-to-obsidian distance fog, and a procedurally carved sandstone/basalt arena floor with inlaid glowing rune circles. Each stage shifts the lighting & fog palette (Stage 1: Sun-Baked Relic Courtyard, Stage 2: Obsidian Caldera, Stage 3: Eclipse Sanctum).
- **3D Models (Real Animated GLB + Sketchfab Drop-In)**:
  - Loads CC0 rigged/animated `.glb` models from `KayKit-Game-Assets` pinned by commit SHA via jsDelivr CDN (`GLTFLoader` + `SkeletonUtils.clone` + `THREE.AnimationMixer`).
  - Heroes: `Knight.glb`, `Mage.glb`, `Barbarian.glb`, `Rogue_Hooded.glb`.
  - Enemies: `Skeleton_Minion.glb`, `Skeleton_Rogue.glb`, `Skeleton_Mage.glb`, `Skeleton_Warrior.glb` (Elites & Stage Boss).
  - Arena Props: `pillar_decorated.gltf.glb`, `chest_gold.glb`, `torch_lit.gltf.glb`, `barrel_large.gltf.glb`, `crates_stacked.gltf.glb`.
  - Includes a built-in **Custom GLB / Sketchfab Model Loader** button so players can drop any `.glb` exported from Sketchfab onto their hero at runtime (since Sketchfab's Download API requires end-user OAuth2 login and short-lived signed URLs).
  - Seamless articulated procedural fallback meshes render immediately while GLBs stream or if offline, so the game never blocks or shows invisible entities.

## 2. Core Gameplay Loop (Megabonk-Inspired)
- **3D Movement & Verticality**: Smooth 360° camera-relative movement, Jump (`Space`) with coyote time (0.12s) and jump buffering (0.12s), Dash (`Shift`) with brief invulnerability and cooldown, and Air-Slam (`C`/`Ctrl` while airborne) that craters on landing for AoE knockback.
- **4 Playable Heroes**:
  1. **Sir Bonk (Knight)** — Starts with *Relic Sword*, +15 Max HP, +10 Shield.
  2. **Ignis (Mage)** — Starts with *Firestaff*, +15% Area Size.
  3. **Crag (Barbarian)** — Starts with *Orbiting Crags*, +20% Knockback & Damage.
  4. **Vex (Rogue)** — Starts with *Piercing Bow*, +18% Move Speed & +12% Crit Chance.
- **7 Auto-Firing Weapons** (up to 4 weapon slots, levelable with Common/Uncommon/Rare/Legendary rarity rolls):
  1. `sword` — Sweeping 3D cleave arc + forward slash wave.
  2. `lightning` — Instant jagged 3D lightning bolts chaining to nearby enemies.
  3. `firestaff` — Explosive fireballs with expanding scorch AoE rings.
  4. `crags` — Chunky orbiting rune-boulders dealing continuous knockback damage.
  5. `bone` — Ricocheting bone projectiles bouncing between enemies.
  6. `bow` — High-crit piercing energy arrows.
  7. `frost` — Pulsing frost aura chilling and damaging surrounding hordes.
- **6 Tomes (Passive Upgrades)**: Might (+Damage), Haste (+Attack Speed), Swiftness (+Move Speed), Magnet (+Pickup Radius), Precision (+Crit Chance/Damage), Aegis (+Max Shield & Regen).
- **World Objectives & Pickups**:
  - **XP Shards & Gold Coins** with magnetic pull curve.
  - **Breakable Barrels/Crates** dropping XP, Gold, or Powerups (**Magnet**, **Rage**, **Shield**, **Clock Freeze**, **Nuclear Bonk**).
  - **Charge Shrines**: Stand inside the glowing stone ring for 4 seconds to claim a free blessing.
  - **Boss Altar & Stage Portal**: Stage Boss (*Bone Warlord*) spawns at 75s (or early via Boss Altar), featuring telegraphed slam rings and radial firebolts. Defeating it drops a Gold Chest and opens the glowing Stage Portal to the next stage.

## 3. Controls & Performance Targets
- **Desktop**: `WASD`/Arrows move, `Space` jump, `Shift` dash, `C`/`Ctrl` air-slam, `P`/`Esc` pause, `R` quick-restart, `M` mute.
- **Mobile / Tablet (4:3 Android Tablet friendly)**: Responsive HUD, auto-detected (or toggleable) virtual left joystick + right Jump / Dash / Slam buttons.
- **Engine Constraints (Three.js r187)**:
  - `WebGLRenderer` with `antialias: true`, `pixelRatio = Math.min(window.devicePixelRatio, 1.5)`, `ACESFilmicToneMapping`.
  - `THREE.Timer` connected to `document`, clamped `dt = Math.min(Math.max(timer.getDelta(), 0), 0.1)`.
  - `window.renderer` and `window.scene` exposed for headless verification.
  - Full `webglcontextlost` / `webglcontextrestored` safety, zero `alert()`/`confirm()`/`prompt()`, `localStorage` wrapped in `try/catch`, procedural Web Audio API unlocked on first gesture.
