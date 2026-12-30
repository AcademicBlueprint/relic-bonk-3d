# Relic Bonk 3D

A Megabonk-inspired 3D roguelike arena survivor built with **Three.js r187**, modular ES2022 JavaScript, procedural Web Audio SFX, and real rigged/animated CC0 `.glb` 3D models.

## Features
- **Unique Art Direction ("Sun-Baked Terracotta & Obsidian Relic-Forge")**: Warm amber sun + cool twilight rim lighting, ACES Filmic tone mapping, procedural carved rune-stone arena floor, gradient sky dome, and 3 escalating stages (*Sun-Baked Relic Courtyard*, *Obsidian Caldera*, *Eclipse Sanctum*).
- **Real Animated 3D `.glb` Models + Sketchfab Drop-In**:
  - Streams rigged CC0 `.glb` heroes, skeleton hordes, and dungeon props from [KayKit Game Assets](https://github.com/KayKit-Game-Assets) via jsDelivr CDN (`GLTFLoader` + `SkeletonUtils.clone` + `THREE.AnimationMixer`), with instant procedural fallback rigs while loading or offline.
  - Includes a built-in **Load Sketchfab .GLB Hero** button so you can drop in any `.glb` downloaded from Sketchfab at runtime.
- **Megabonk-Style Combat & Movement**:
  - Jump with coyote time & jump buffering, Dash with brief invulnerability, and **Air-Slam** ground-pound shockwaves.
  - **4 Playable Heroes**: *Sir Bonk* (Knight), *Ignis* (Mage), *Crag* (Barbarian), *Vex* (Rogue).
  - **7 Auto-Firing Weapons**: Relic Sword, Lightning Staff, Firestaff, Orbiting Crags, Bouncing Bone, Piercing Bow, and Frost Aura.
  - **6 Passive Tomes** (including rechargeable Aegis Shield & >100% Super-Crit overflow), **Charge Shrines**, **Breakable Barrels/Crates** with 5 powerups, **Gold Chests**, and **Stage Bosses + Portals**.
- **Desktop & Android Tablet Ready**: Full keyboard controls + responsive multi-touch virtual joystick & Jump/Dash/Slam buttons, plus a Graphics Eco toggle.

## Project Structure
- `index.html`, `styles.css` — Entry point with Three.js r187 import map and responsive UI.
- `src/config.js` — Pinned CDN GLB URLs, heroes, weapons, tomes, rarities, and stage themes.
- `src/state.js` — Pure simulation state contract, upgrade rolling, damage/crit math, and `localStorage` persistence.
- `src/audio.js` — Zero-dependency Web Audio API sound synthesizer.
- `src/assets.js` — `GLTFLoader` + `SkeletonUtils` manager, procedural fallback rigs, and runtime `.glb` file loader.
- `src/arena.js` — Carved floor generator, sky dome shader, lighting, pillars, shrines, breakables, and portals.
- `src/weapons.js` — 7 weapon systems, projectiles, orbitals, and 3D VFX.
- `src/enemies.js` — Skeleton hordes, elites, Bone Warlord boss, telegraphs, pickups, and particles.
- `src/ui.js` — HUD, rarity cards, floating damage numbers, and touch controls.
- `src/main.js` — Three.js r187 renderer, `THREE.Timer` loop, camera follow, and input wiring.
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
