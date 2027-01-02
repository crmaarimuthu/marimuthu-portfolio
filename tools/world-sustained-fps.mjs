/**
 * Sustained frame rate from one fixed view: no input, no screenshots, no
 * teleports after the start, so the only thing that changes over time is
 * the machine (clocks, heat, memory) and the world's own animation
 * (traffic, pedestrians, time of day is frozen).
 *
 * Usage: BASE_URL=http://127.0.0.1:3000 MINUTES=60 node tools/world-sustained-fps.mjs [label]
 * Output: docs/testing/audit/<label>/sustained.json (one sample a minute)
 */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const minutes = Number(process.env.MINUTES || 60);
const label = process.argv[2] || "sustained";
const outDir = join("docs", "testing", "audit", label);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let errorCount = 0;
const errors = [];
page.on("pageerror", (e) => { errorCount++; if (errors.length < 10) errors.push(String(e?.stack || e?.message || e).slice(0, 600)); });
page.on("console", (m) => { if (m.type() === "error") { errorCount++; if (errors.length < 10) errors.push(m.text().slice(0, 600)); } });
const t0 = Date.now();
await page.goto(base + "/city", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 150000 });
await page.evaluate(() => {
  const d = window.__WORLD_DEBUG__;
  d.setTimeOfDay(12.5); d.setWeather("clear");
  d.teleport(0, -4, 0); // the plaza, looking north up the main street
});
await page.waitForTimeout(15000); // the post-teleport slow frames (see world-capture.mjs)
const tStart = Date.now();

/** Frame times over `n` frames, measured in the page. */
const frameStats = (n) => page.evaluate((count) => new Promise((resolve) => {
  const times = [];
  let last = performance.now();
  const tick = (now) => {
    times.push(now - last); last = now;
    if (times.length < count) requestAnimationFrame(tick);
    else {
      const sorted = [...times].sort((a, b) => a - b);
      const mean = times.reduce((a, b) => a + b, 0) / times.length;
      const worst = sorted.slice(Math.floor(sorted.length * 0.99));
      resolve({ fps: +(1000 / mean).toFixed(1), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1), low1: +(1000 / (worst.reduce((a, b) => a + b, 0) / worst.length)).toFixed(1) });
    }
  };
  requestAnimationFrame(tick);
}), n);

const samples = [];
const save = () => writeFileSync(join(outDir, "sustained.json"), JSON.stringify({
  when: new Date(t0).toISOString(), minutes, view: "plaza (0, -4), heading 0, 12:30 clear", errorCount, errors, samples,
}, null, 2));
for (let m = 0; m <= minutes; m++) {
  const stats = await frameStats(240);
  const extra = await page.evaluate(() => {
    const s = window.__WORLD_DEBUG__.state();
    const r = window.__WORLD_DEBUG__.renderInfo();
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
    return { quality: s.performance.quality, dpr: s.performance.pixelRatio ?? r.pixelRatio, calls: r.calls, triangles: r.triangles, geometries: r.geometries, textures: r.textures, programs: r.programs, heapMB: mem };
  });
  samples.push({ minute: m, ...stats, ...extra });
  console.log(JSON.stringify(samples.at(-1)));
  save();
  if (m < minutes) await page.waitForTimeout(Math.max(0, tStart + (m + 1) * 60000 - Date.now()));
}
save();
console.log("errors", errorCount);
await browser.close();
