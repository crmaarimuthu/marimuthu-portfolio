#!/usr/bin/env node
/**
 * Per-technique frame cost on the running production build.
 *
 * For one quality preset, measures the steady-state frame time with
 * everything on, then with each layer / effect switched off in turn
 * (via window.__WORLD_DEBUG__), with dynamic resolution disabled so the
 * render size stays constant. The difference is that technique's cost on
 * this machine and viewpoint. Results go to
 * docs/testing/perf/cost-<quality>.json.
 *
 * Usage: QUALITY=MEDIUM [HEADED=1] node tools/world-cost.mjs [url]
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:3100/city";
const quality = process.env.QUALITY || "MEDIUM";
const exe = [process.env.CHROME_BIN, "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
if (!exe) throw new Error("No Chrome/Edge executable found; set CHROME_BIN.");
const browser = await chromium.launch({ executablePath: exe, headless: process.env.HEADED !== "1", args: ["--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript((q) => localStorage.setItem("portfolio.qualityOverride", q), quality);
await page.goto(url);
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 180000 });
await page.evaluate(() => window.__WORLD_DEBUG__.setGraphics({ dynamicResolution: false }));
await page.waitForTimeout(5000);

const measure = (ms = 7000) => page.evaluate((dur) => new Promise((resolve) => {
  const d = []; let prev = 0; const end = performance.now() + dur;
  const f = (t) => { if (prev) d.push(t - prev); prev = t; if (t < end) requestAnimationFrame(f); else {
    d.sort((a, b) => a - b);
    resolve({ frameMs: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(2), p50: +d[Math.floor(d.length / 2)].toFixed(2), frames: d.length });
  } };
  requestAnimationFrame(f);
}), ms);

const cases = [
  ["sky (Preetham)", "layer", "layer:sky"],
  ["clouds (dome)", "layer", "layer:clouds"],
  ["ocean", "layer", "layer:ocean"],
  ["terrain", "layer", "layer:terrain"],
  ["vegetation", "layer", "layer:vegetation"],
  ["buildings (facade shader)", "layer", "layer:buildings"],
  ["city ground (roads/kerbs/lamps)", "layer", "layer:city"],
  ["shadow map updates", "shadows", null],
  ["bloom", "graphics", "bloom"],
  ["ambient occlusion", "graphics", "ambientOcclusion"],
  ["motion blur", "graphics", "motionBlur"],
  ["depth of field", "graphics", "depthOfField"],
  ["volumetric light (shafts + in-scatter)", "graphics", "volumetricLight"],
  ["planar water reflection", "graphics", "reflections"],
  ["PCSS soft shadows", "graphics", "pcss"],
  ["ray-marched clouds", "graphics", "volumetricClouds"],
  ["GPU particles", "graphics", "particles"],
  ["building edge bevel", "graphics", "edgeBevel"],
  ["surf-zone flow map", "graphics", "waterFlow"],
];

const setCase = (kind, key, on) => page.evaluate(([k, n, v]) => {
  const d = window.__WORLD_DEBUG__;
  if (k === "layer") return d.setLayerVisible(n, v);
  if (k === "shadows") { d.setShadowUpdates(v); return true; }
  d.setGraphics({ [n]: v });
  return true;
}, [kind, key, on]);

const gpu = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
});
const info = await page.evaluate(() => window.__WORLD_DEBUG__.renderInfo());
const graphics = await page.evaluate(() => JSON.parse(localStorage.getItem("portfolio.playerSettings.v1") || "{}").graphics ?? null);
// Interleaved A/B/A sampling: laptop iGPUs drop to sustained power limits
// after ~30 s, so a single "all on" reference measured at the start drifts
// by up to 2x over a run. Each technique is measured as
//   cost = mean(on before, on after) − off
// over several short rounds, which cancels slow drift.
const ROUNDS = Number(process.env.ROUNDS || 3);
const WINDOW = Number(process.env.WINDOW_MS || 2500);
const all = await measure(WINDOW);
const results = [];
for (const [label, kind, key] of cases) {
  if (kind === "graphics" && graphics && graphics[key] === false) { results.push({ label, skipped: "disabled in settings" }); continue; }
  if (!(await setCase(kind, key, true))) { results.push({ label, skipped: "not present" }); continue; }
  const deltas = [];
  for (let r = 0; r < ROUNDS; r++) {
    await page.waitForTimeout(600);
    const on1 = await measure(WINDOW);
    await setCase(kind, key, false);
    await page.waitForTimeout(900);
    const off = await measure(WINDOW);
    await setCase(kind, key, true);
    await page.waitForTimeout(900);
    const on2 = await measure(WINDOW);
    deltas.push({ on: +((on1.frameMs + on2.frameMs) / 2).toFixed(2), off: off.frameMs, cost: +((on1.frameMs + on2.frameMs) / 2 - off.frameMs).toFixed(2) });
  }
  const costs = deltas.map((d) => d.cost).sort((x, y) => x - y);
  const median = costs[Math.floor(costs.length / 2)];
  results.push({ label, costMsMedian: median, rounds: deltas });
  console.log(label.padEnd(34), "cost median:", median, "ms  rounds:", deltas.map((d) => `${d.on}/${d.off}`).join(" "));
}
const allOnEnd = await measure();
console.log("all on (end, drift check):", allOnEnd);
const report = { quality, gpu, allOnEnd, viewport: "1600x900", renderInfo: info, allOn: all, results, note: "Costs are frame-time deltas at the spawn viewpoint; GPU-bound overlap means they do not sum exactly." };
const dir = join("docs", "testing", "perf");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `cost-${quality}.json`), JSON.stringify(report, null, 2));
console.log("all on:", all, "pixelRatio:", info.pixelRatio, info.size);
await browser.close();
