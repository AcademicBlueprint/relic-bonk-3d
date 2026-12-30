#!/usr/bin/env python3
"""Bundle modular Relic Bonk 3D source files into a single self-contained HTML file for Canvas."""

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "dist", "relic_bonk_3d.html")

MODULE_ORDER = [
    "src/config.js",
    "src/state.js",
    "src/audio.js",
    "src/assets.js",
    "src/arena.js",
    "src/weapons.js",
    "src/enemies.js",
    "src/ui.js",
    "src/main.js",
]

def strip_local_module_syntax(code: str) -> str:
    # Remove multi-line and single-line local imports (from './...')
    code = re.sub(r"^\s*import\s+[\s\S]*?from\s+['\"]\./[^'\"]+['\"];?\s*$", "", code, flags=re.MULTILINE)
    # Remove external Three.js imports (hoisted once to top of bundle)
    code = re.sub(r"^\s*import\s+.*from\s+['\"]three(?:/[^'\"]+)?['\"];?\s*$", "", code, flags=re.MULTILINE)
    # Strip leading export keyword
    code = re.sub(r"^(\s*)export\s+(?=(const|let|var|function|class|async\s+function)\b)", r"\1", code, flags=re.MULTILINE)
    return code.strip()

def main():
    with open(os.path.join(ROOT, "index.html"), "r", encoding="utf-8") as f:
        html = f.read()
    with open(os.path.join(ROOT, "styles.css"), "r", encoding="utf-8") as f:
        css = f.read()

    parts = [
        "import * as THREE from 'three';",
        "import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';",
        "import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';",
        "",
    ]
    for rel in MODULE_ORDER:
        with open(os.path.join(ROOT, rel), "r", encoding="utf-8") as f:
            raw = f.read()
        parts.append(f"// ===== {rel} =====")
        parts.append(strip_local_module_syntax(raw))
        parts.append("")

    bundled_js = "\n".join(parts)

    html = html.replace('<link rel="stylesheet" href="./styles.css" />', f"<style>\n{css}\n</style>")
    html = html.replace(
        '<script type="module" src="./src/main.js"></script>',
        f'<script type="module">\n{bundled_js}\n</script>',
    )

    os.makedirs(os.path.dirname(os.path.abspath(OUT_PATH)), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"Bundled successfully -> {OUT_PATH} ({len(html)} bytes)")

if __name__ == "__main__":
    main()
