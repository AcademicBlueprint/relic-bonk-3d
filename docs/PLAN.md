# Relic Bonk 3D Implementation Plan

> **For agentic workers:** Implementing natively task-by-task with automated logic tests, static audit, and visual verification before pushing to GitHub and presenting in Canvas.

**Goal:** Build *Relic Bonk 3D*, a glitch-free, stylized 3D Megabonk-inspired roguelike survivor web game in Three.js r187 with real CC0 animated `.glb` models, modular GitHub repository structure, and a self-contained Canvas bundle.

**Architecture:** Plain ES modules (`src/*.js`) with a shared pure-JS `state.js` simulation contract decoupled from Three.js meshes (`meshes` act as a view synchronized every frame inside `renderer.setAnimationLoop`). A Python bundler script (`scripts/bundle.py`) produces a single self-contained HTML file for Gemini Canvas preview from the exact same modular source files.

**Tech Stack:** HTML5, CSS3, ES2022 Modules, Three.js `r187` (`three@0.187.0` + `three/addons/loaders/GLTFLoader.js` + `three/addons/utils/SkeletonUtils.js`), Web Audio API, CC0 KayKit GLB assets via pinned jsDelivr CDN URLs.

**Spec:** `docs/SPEC.md`

## Global Constraints
- Three.js version pinned to `0.187.0` via ES import map (`three` and `three/addons/`).
- Use `THREE.Timer` (never deprecated `THREE.Clock`), `dt` clamped to `[0, 0.1]`.
- Pixel ratio capped at `Math.min(window.devicePixelRatio, 1.5)` for smooth 60 FPS on Android tablets and desktops.
- Zero `alert()`, `confirm()`, or `prompt()`; `localStorage` wrapped in `try/catch`; Web Audio initialized on first user gesture.
- Every UI button, toggle, and modal control must mutate real state and update the view; zero dead controls or stubs.
- Zero personal or private information in any file or commit.

## Review Focus
1. **GLB CDN load failure / slow network:** If any `.glb` fails to load or is still streaming, procedural articulated fallback meshes must render seamlessly with zero `null` dereferences or invisible entities.
2. **SkinnedMesh cloning corruption:** Enemy hordes sharing the same `.glb` must clone via `SkeletonUtils.clone(gltf.scene)` (not `.clone()`), each with its own `AnimationMixer`, and properly clean up on death/reset.
3. **Paused / Level-Up / Game-Over input leakage:** Player movement, weapon firing, enemy spawning, and timers must freeze cleanly during Pause, Level-Up modal, Hero Select, and Game Over, and fully reset on Restart.
4. **Tab-switch / resize stability:** Returning from a hidden tab must not cause teleportation or negative `dt`; resizing must update `camera.aspect`, `camera.updateProjectionMatrix()`, and `renderer.setSize()`.
5. **Zero-denominator / NaN guards:** HP/XP/Shield percentages, crit multipliers, and normalized direction vectors when distance is `0` must be guarded against `NaN` or `Infinity`.

---

### Task 1: Config, State Contract & Pure Simulation Math (`src/config.js`, `src/state.js`)
**Files:**
- Create: `src/config.js`, `src/state.js`
- Test: `tests/test_logic.mjs`

**Interfaces:**
- Produces: `HEROES`, `WEAPONS`, `TOMES`, `STAGES`, `ASSET_URLS`, `RARITIES`, `createInitialState(heroId)`, `xpForLevel(level)`, `rollUpgrades(state, count)`, `applyUpgrade(state, choice)`, `safeNormalize2D(dx, dz)`.

- [ ] Implement `src/config.js` with pinned jsDelivr KayKit GLB URLs, 4 heroes, 7 weapons, 6 tomes, 3 stage palettes, and rarity tables.
- [ ] Implement `src/state.js` with pure state factory, XP curve, upgrade rolling (respecting 4-weapon cap and rarity multipliers), stat recalculation, and high-score `localStorage` persistence wrapped in `try/catch`.
- [ ] Write and run `tests/test_logic.mjs` via Node.js verifying state init, level-up rolls, weapon cap, zero-vector normalization, and upgrade application.

### Task 2: Procedural Web Audio Synthesizer (`src/audio.js`)
**Files:**
- Create: `src/audio.js`

**Interfaces:**
- Produces: `SoundEngine` class with `unlock()`, `setMuted(bool)`, `playBonk()`, `playSlash()`, `playLightning()`, `playFireball()`, `playXP()`, `playLevelUp()`, `playChest()`, `playHurt()`, `playJump()`, `playSlam()`, `playBossSpawn()`.

- [ ] Implement zero-dependency Web Audio synthesizer with gain envelopes, polyphony throttling, and mute state.

### Task 3: GLB Asset Manager + Procedural Fallback Rigs + Custom Sketchfab GLB Loader (`src/assets.js`)
**Files:**
- Create: `src/assets.js`

**Interfaces:**
- Produces: `AssetManager` with `preloadAll(onProgress)`, `createCharacterInstance(key, fallbackType, scale)`, `createPropInstance(key, fallbackType, scale)`, `loadCustomHeroGLB(file, onLoaded)`.

- [ ] Implement `GLTFLoader` + `SkeletonUtils.clone` pipeline with automatic animation clip discovery (`Idle`, `Run`/`Walk`, `Attack`, `Death`) and crisp stylized procedural fallback rigs (knight, mage, barbarian, rogue, skeletons, pillars, chests, barrels).
- [ ] Wire runtime `.glb` file upload (`FileReader` / `URL.createObjectURL`) so users can drop any Sketchfab `.glb` model directly onto their hero.

### Task 4: Arena Environment, Lighting & Stage Themes (`src/arena.js`)
**Files:**
- Create: `src/arena.js`

**Interfaces:**
- Produces: `ArenaBuilder` with `build(scene, assets, stageIndex)`, `update(dt, time)`, `getObstacles()`, `spawnShrine(pos)`, `spawnPortal(pos)`, `clear()`.

- [ ] Generate procedural 1024×1024 carved stone + inlaid rune floor canvas texture, sunset/caldera/eclipse sky dome gradient, directional + hemisphere + rim lighting, boundary monolith pillars, flickering torches, breakable barrels/crates, Charge Shrines, and Boss Portal.

### Task 5: Combat Systems — Weapons, Projectiles, Enemies & VFX (`src/weapons.js`, `src/enemies.js`)
**Files:**
- Create: `src/weapons.js`, `src/enemies.js`

**Interfaces:**
- Produces: `WeaponSystem` (`update`, `clear`, `spawnShockwave`) and `EnemySystem` (`update`, `spawnWave`, `spawnBoss`, `damageEnemy`, `clear`).

- [ ] Implement all 7 weapons with distinct 3D meshes, trails, chain lightning beams, orbiting crags, bouncing bones, piercing arrows, frost rings, and knockback/crit math.
- [ ] Implement 4 skeleton archetypes + Elites + Bone Warlord Boss with telegraphed slam rings, radial projectiles, hit-flash, death particles, XP/Gold/Chest drops, and obstacle avoidance.

### Task 6: Responsive HUD, Level-Up Cards, Touch Controls & Main Loop (`src/ui.js`, `src/main.js`, `index.html`)
**Files:**
- Create: `src/ui.js`, `src/main.js`, `index.html`, `styles.css`

**Interfaces:**
- Produces: Playable game wired to `THREE.WebGLRenderer`, `THREE.Timer`, keyboard + touch joystick controls, Hero Select overlay, Level-Up 3-card modal, Pause/Settings (with Custom Sketchfab GLB upload & quality/mute toggles), and Game Over / Victory summary.

- [ ] Implement `src/ui.js` (HUD bars, boss bar, floating damage numbers, shrine progress, level-up rarity cards, toast notifications, touch joystick + action buttons).
- [ ] Implement `src/main.js` integrating all systems, camera spring-follow with micro-shake, coyote-time jumping, dash, air-slam, `webglcontextlost` recovery, and `window.renderer`/`window.scene` exposure.

### Task 7: Bundle for Canvas, Automated Audit, Visual Check & GitHub Push
**Files:**
- Create: `scripts/bundle.py`, `README.md`, `artifacts/file_generation/ttl=63d/output/relic_bonk_3d.html`

- [ ] Bundle modular `src/*.js` + `styles.css` into self-contained `relic_bonk_3d.html` for Canvas.
- [ ] Run `tests/test_logic.mjs` and `check_web_app.py` (fix any warnings/errors).
- [ ] Visually inspect rendered HTML via `google:load_file` (`render_images: true`).
- [ ] Push full modular repository (`docs/`, `src/`, `tests/`, `scripts/`, `index.html`, `styles.css`, `README.md`) to `AcademicBlueprint/relic-bonk-3d` on GitHub.
- [ ] Present `relic_bonk_3d.html` in Canvas via `google:show_file`.
