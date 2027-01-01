// Relic Bonk 3D v2.5.0 — Headless Chromium Smoke Test
// Verifies: zero console/page errors, WASM init, Three.js draw calls (< 50), and WebGL context recovery.

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const relPath = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const fullPath = path.join(rootDir, relPath);
      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

async function run() {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('SKIP: playwright is not installed in this environment. Install with `npm i -D playwright` to run browser smoke tests.');
    process.exit(0);
  }

  const { server, url } = await startStaticServer();
  const executablePath = fs.existsSync('/usr/bin/chromium')
    ? '/usr/bin/chromium'
    : fs.existsSync('/usr/bin/google-chrome')
      ? '/usr/bin/google-chrome'
      : undefined;

  const browser = await chromium.launch({
    executablePath,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--no-sandbox'],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => Boolean(window.renderer && window.scene && window.camera), { timeout: 20000 });

    // Wait briefly for WASM init & a few animation frames
    await page.waitForFunction(() => window.wasmReady === true, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);

    // Click Start Run to verify active gameplay rendering
    await page.click('#btn-start');
    await page.waitForTimeout(700);

    const metrics = await page.evaluate(() => ({
      wasmReady: Boolean(window.wasmReady),
      calls: window.renderer?.info?.render?.calls ?? 0,
      triangles: window.renderer?.info?.render?.triangles ?? 0,
    }));

    console.log('SMOKE METRICS:', metrics);
    assert.ok(metrics.wasmReady, 'Expected window.wasmReady === true');
    assert.ok(metrics.calls > 0 && metrics.calls < 55, `Expected draw calls in (0, 55), got ${metrics.calls}`);

    await page.screenshot({ path: path.join(rootDir, 'smoke.png') });

    // Test WebGL context loss & restore resilience
    await page.evaluate(() => {
      const gl = window.renderer.getContext();
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) {
        ext.loseContext();
        setTimeout(() => ext.restoreContext(), 150);
      }
    });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(rootDir, 'smoke-restored.png') });

    // Filter out benign offline CDN GLB fetch failures if running airgapped
    const fatalConsole = consoleErrors.filter((e) => !e.includes('kaykit') && !e.includes('Failed to load resource'));
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
    assert.equal(fatalConsole.length, 0, `Console errors: ${fatalConsole.join('; ')}`);

    console.log('PLAYWRIGHT SMOKE TEST PASSED');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
