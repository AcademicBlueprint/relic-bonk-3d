# Relic Bonk 3D (v2.0)

An 8-floor Megabonk-inspired 3D roguelike arena survivor built with **Three.js r187**, modular ES2022 JavaScript, procedural Web Audio SFX, and real rigged/animated CC0 `.glb` 3D models.

## What's New in v2.0
- **8 Escalating Relic Floors** (5 brand-new floors added!):
  1. **Floor 1 · Sun-Baked Relic Courtyard** — Boss: *Bone Warlord*
  2. **Floor 2 · Obsidian Caldera** — Boss: *Cinder Dreadlord*
  3. **Floor 3 · Eclipse Sanctum** — Boss: *Eclipse Sovereign*
  4. **Floor 4 · Ashen Catacombs** — Boss: *Ashbound Warden* (faster waves, double-slam telegraphs)
  5. **Floor 5 · Sunken Jade Crypt** — Boss: *Jade Lich-King* (dense mage & rogue hordes)
  6. **Floor 6 · Crimson Crucible** — Boss: *Molten Juggernaut* (heavy warrior elites, triple-slam rings)
  7. **Floor 7 · Astral Spire** — Boss: *Void Harbinger* (starlit arena, high-speed 22-bolt novas)
  8. **Floor 8 · Throne of the Eternal Bonk** — Boss: *The Eternal Bonklord* (4-ring staggered slams & 26-bolt finale)
- **Full Save System & Relic Vault**:
  - **Mid-Run Auto-Save & Continue**: Automatically saves on every level-up, floor transition, and Pause → **Save & Exit**, so you can resume your exact floor, build, and hero anytime.
  - **Relic Vault Meta-Progression**: Gold earned during runs banks permanently into your Vault for 5 permanent upgrades (*Vitality*, *Relic Ward*, *Forge Might*, *Strider*, *Keen Edge*).
  - **Portable Save Files**: **Export Save (.json)** and **Import Save (.json)** right from the title screen to transfer progress between desktop and tablet.
- **Polished HUD & Tactical Minimap**:
  - Live circular corner radar tracking shrines, Boss Altar, Stage Portal, enemies, elites, and bosses.
  - Live Dash cooldown & Air-Slam readiness pills, active Tome build chips, and Hero stat preview badges.

## Core Features
- **Real Animated 3D `.glb` Models + Sketchfab Drop-In**:
  - Streams rigged CC0 `.glb` heroes, skeleton hordes, and dungeon props from [KayKit Game Assets](https://github.com/KayKit-Game-Assets) via jsDelivr CDN (`GLTFLoader` + `SkeletonUtils.clone` + `THREE.AnimationMixer`), with instant procedural fallback rigs while loading or offline.
  - Includes a built-in **Load Sketchfab .GLB** button to drop any `.glb` exported from Sketchfab onto your hero at runtime.
- **Megabonk-Style Combat & Movement**:
  - Jump with coyote time & jump buffering, Dash with brief invulnerability, and **Air-Slam** ground-pound shockwaves.
  - **4 Playable Heroes**: *Sir Bonk* (Knight), *Ignis* (Mage), *Crag* (Barbarian), *Vex* (Rogue).
  - **7 Auto-Firing Weapons**: Relic Sword, Lightning Staff, Firestaff, Orbiting Crags, Bouncing Bone, Piercing Bow, and Frost Aura.
  - **6 Passive Tomes** (including rechargeable Aegis Shield & >100% Super-Crit overflow), **Charge Shrines**, **Breakable Barrels/Crates** with 5 powerups, and **Gold Chests**.
- **Desktop & Android Tablet Ready**: Full keyboard controls + responsive multi-touch virtual joystick & Jump/Dash/Slam buttons, plus a Graphics Eco toggle.

## Project Structure
- `index.html`, `styles.css` — Entry point with Three.js r187 import map, tactical minimap, Relic Vault, and responsive UI.
- `src/config.js` — Pinned CDN GLB URLs, 4 heroes, 7 weapons, 6 tomes, 5 Relic Vault meta-upgrades, and 8 escalating floor configs.
- `src/state.js` — Pure simulation state contract, persistent profile/Relic Vault, mid-run auto-save/resume, and JSON save export/import.
- `src/audio.js` — Zero-dependency Web Audio API sound synthesizer.
- `src/assets.js` — `GLTFLoader` + `SkeletonUtils` manager, procedural fallback rigs, and runtime `.glb` file loader.
- `src/arena.js` — Carved floor generator, sky dome shader, lighting, pillars, shrines, breakables, and portals.
- `src/weapons.js` — 7 weapon systems, projectiles, orbitals, and 3D VFX.
- `src/enemies.js` — Escalating 8-floor skeleton hordes, elites, multi-pattern bosses, telegraphs, pickups, and particles.
- `src/ui.js` — HUD, tactical minimap, Relic Vault UI, rarity cards, floating damage numbers, and touch controls.
- `src/main.js` — Three.js r187 renderer, `THREE.Timer` loop, camera follow, auto-save triggers, and input wiring.
- `tests/test_logic.mjs` — Automated Node.js unit tests (`npm test`).
- `scripts/bundle.py` — Bundles the modular codebase into a single self-contained HTML file.
- `docs/SPEC.md`, `docs/PLAN.md` — Full design specification and implementation plan.

## Run Locally
```bash
# Run unit tests
npm test

# Serve locally (any static HTTP server)
python3 -m http.server 8080
# Open http://localhost:8080

# Build single-file HTML bundle
python3 scripts/bundle.py dist/relic_bonk_3d.html
```

## Credits
3D character & dungeon `.glb` assets by [Kay Lousberg (KayKit)](https://kaylousberg.com/) under CC0 1.0 Public Domain.
