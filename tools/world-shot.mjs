#!/usr/bin/env node
/**
 * Scripted, reproducible screenshots of the running /city build.
 *
 *   QUALITY=MEDIUM node tools/world-shot.mjs <out-dir> <shots.json | preset> [url]
 *
 * A shot is { name, time?, weather?, graphics?, teleport?: [x,z,h],
 * camera?: { position:[x,y,z], target:[x,y,z] }, waitMs?, frames?,
 * hold?: ["KeyW", ...] keys held down during the wait and the capture,
 * pan?: [vx, vy, vz] m/s — moves the override camera (and target) every
 * frame, for checking motion blur }.
 * Each shot also records FPS over `frames` frames and renderer counters,
 * written to <out-dir>/shots.json next to the JPEGs. Presets live in
 * tools/shots/*.json.
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , outDir, shotsArg, urlArg] = process.argv;
if (!outDir || !shotsArg) {
  console.error("usage: world-shot.mjs <out-dir> <shots.json|preset> [url]");
  process.exit(2);
}
const preset = join("tools", "shots", `${shotsArg}.json`);
const shotsPath = existsSync(preset) ? preset : shotsArg;
const shots = JSON.parse(readFileSync(shotsPath, "utf8"));
const url = urlArg || process.env.CITY_URL || "http://127.0.0.1:3100/city";
mkdirSync(outDir, { recursive: true });

const executablePath = [
  process.env.CHROME_BIN,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean).find((p) => existsSync(p));
if (!executablePath) throw new Error("No Chrome/Edge found; set CHROME_BIN.");

const browser = await chromium.launch({
  executablePath,
  headless: process.env.HEADED !== "1",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: Number(process.env.W || 1600), height: Number(process.env.H || 900) } });
await page.addInitScript((quality) => {
  if (quality) { try { localStorage.setItem("portfolio.qualityOverride", quality); } catch { /* ignore */ } }
}, process.env.QUALITY || null);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e?.message || e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

const t0 = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForSelector("canvas", { timeout: 60000 });
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 150000 });
const readyMs = Date.now() - t0;
await page.waitForTimeout(1500);

const fps = (frames) => page.evaluate((n) => new Promise((resolve) => {
  const t = [];
  const tick = (now) => { t.push(now); if (t.length > n) { const d = []; for (let i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]); d.sort((a, b) => a - b); resolve({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95ms: +d[Math.floor(d.length * 0.95)].toFixed(1) }); } else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}), frames);

const results = [];
for (const shot of shots) {
  await page.evaluate((s) => {
    const d = window.__WORLD_DEBUG__;
    if (s.time !== undefined) d.setTimeOfDay(s.time);
    if (s.weather) d.setWeather(s.weather);
    if (s.graphics) d.setGraphics(s.graphics);
    if (s.teleport) d.teleport(...s.teleport);
    if (s.enter) d.enterNearestVehicle(s.enter);
    d.setCameraOverride(s.camera ? s.camera.position : null, s.camera?.target);
  }, shot);
  if (shot.pan && shot.camera) {
    await page.evaluate(({ pan, cam }) => {
      const d = window.__WORLD_DEBUG__;
      const p = [...cam.position], t = [...cam.target];
      let last = performance.now();
      window.__SHOT_PAN__ = true;
      const step = (now) => {
        if (!window.__SHOT_PAN__) return;
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        for (let i = 0; i < 3; i++) { p[i] += pan[i] * dt; t[i] += pan[i] * dt; }
        d.setCameraOverride(p, t);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, { pan: shot.pan, cam: shot.camera });
  }
  if (shot.hold?.length) {
    await page.mouse.click(800, 450);
    for (const k of shot.hold) await page.keyboard.down(k);
  }
  await page.waitForTimeout(shot.waitMs ?? 2500);
  const perf = await fps(shot.frames ?? 90);
  const info = await page.evaluate(() => window.__WORLD_DEBUG__.renderInfo());
  const env = await page.evaluate(() => {
    const st = window.__WORLD_DEBUG__.state();
    const e = st.environment;
    return { hours: +e.hours.toFixed(2), fog: +e.fog.toFixed(3), cloudCover: +e.cloudCover.toFixed(3), rain: +e.rain.toFixed(3), exposure: +e.exposure.toFixed(3), streaming: st.streaming, rendering: st.rendering };
  });
  const file = join(outDir, `${shot.name}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  for (const k of shot.hold ?? []) await page.keyboard.up(k);
  if (shot.pan) await page.evaluate(() => { window.__SHOT_PAN__ = false; });
  // renderer.info's calls/triangles only describe the last composer pass, so
  // they are not recorded; programs and textures are whole-renderer counts.
  results.push({ name: shot.name, file, ...perf, programs: info.programs, textures: info.textures, env });
  console.log(`${shot.name}: ${perf.fps} fps, p95 ${perf.p95ms} ms, ${info.programs} programs, env ${JSON.stringify({ ...env, streaming: undefined, rendering: undefined })}, streamed [${env.streaming?.active ?? ""}] compile ${env.streaming?.lastCompileMs ?? "-"} ms, rendering ${JSON.stringify(env.rendering ?? {})}`);
}
const gpu = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
});
const quality = await page.evaluate(() => window.__WORLD_DEBUG__.state().performance.quality);
writeFileSync(join(outDir, "shots.json"), JSON.stringify({ when: new Date().toISOString(), gpu, quality, readyMs, errors, results }, null, 2));
console.log(`ready ${readyMs} ms, quality ${quality}, ${errors.length} console errors`);
for (const e of errors.slice(0, 10)) console.log("  error:", e.slice(0, 200));
await browser.close();
