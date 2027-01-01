# Relic Bonk 3D (v2.5.0)

An 8-floor stylized 3D roguelike arena survivor powered by a **Rust 2024 + WebAssembly** simulation core and **Three.js r187**, engineered for 60 FPS on desktop and 4:3 Android tablets.

## Highlights in v2.5.0
- **Rust/WASM Core (`crate/`)**: Spatial hash grid, zero-copy `Float32Array` render buffers with detached-buffer guard, 4 difficulty tiers (*Pilgrim*, *Vanguard*, *Relic Hunter*, *Eternal Nightmare*), soft-capped combat math, 3-phase posture-based bosses, Score/Quest engines, Cheat taint lock, v3 Owl Statue saves (auto-migrates v2), and 7 weapon evolution synergies.
- **130m Instanced Arenas & Secret Chambers**: Massive 130m floors with `< 45` draw calls, texel-snapped sun shadows, 2 Owl Statues (exact-coordinate save + heal), Ancient Lore Tablets, 3 Relic Shrines, and 2 Hidden Secret Loading Zones per floor leading to instanced 28m Secret Chambers with 8 unique Secret Relics.
- **Active + Auto Combat**: Combine 7 auto-firing weapons & 7 Weapon Evolutions (Weapon Lv.5 + Tome Lv.2) with active 3-hit melee combos (`J` / `LMB`), timed Parry deflects (`Q` / `RMB`), Just-Dodge (`Shift`), Jump (`Space`), Air-Slam (`C` / `Ctrl`), and Interact (`E`).
- **Adaptive Procedural Audio & 3D Hero Preview**: Web Audio lookahead BGM sequencer (`title`, `combat`, `boss`, `secret`, `victory`), 3D rotating hero pedestal, Relic Codex, Tabbed Pause menu (Game / Audio & Graphics / Sandbox Cheats), end-of-run Damage Analytics, Perf HUD, Adaptive DPR, and 4:3 multi-touch controls.

## Local Development & Verification

```bash
# 1. Rust formatting, lints, unit tests, and WASM build
cd crate
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
wasm-pack build --target web --release --out-dir ../pkg
cd ..

# 2. Node logic test suite
npm test

# 3. Serve locally (WASM requires HTTP, not file://)
npx http-server . -p 8080

# 4. Optional Playwright headless Chromium smoke test
npm run smoke
```

## GitHub Actions & Pages Setup (One-Time Repo Settings)
After merging `feat/v2.5.0-wasm-overhaul` into `main`, enable two repository settings on GitHub:
1. **Settings → Actions → General → Workflow permissions**: select **Read and write permissions** (allows `deploy.yml` to publish GitHub Releases on `v*` tags).
2. **Settings → Pages → Build and deployment → Source**: select **GitHub Actions** (publishes the live playable build on every push to `main`).
