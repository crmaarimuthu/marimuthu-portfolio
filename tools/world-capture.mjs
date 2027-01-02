/**
 * Real-browser capture + gameplay probe for the /city route.
 *
 * Uses playwright-core with the locally installed Chrome (no browser
 * download). Captures screenshots, GPU/renderer info, frame-time stats and
 * — when the page exposes `window.__WORLD_DEBUG__` (added in the v2 world) —
 * player/vehicle transforms before and after scripted key presses, so the
 * left/right regression can be checked against the actual running build.
 *
 * Usage:
 *   node tools/world-capture.mjs <label> [url]
 *   CHROME_BIN=... GPU=0 node tools/world-capture.mjs baseline
 *
 * Output: docs/testing/screenshots/<label>/*.jpg and
 *         docs/testing/screenshots/<label>/metrics.json
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] || "capture";
const url = process.argv[3] || process.env.CITY_URL || "http://127.0.0.1:3100/city";
const outDir = join("docs", "testing", "screenshots", label);
mkdirSync(outDir, { recursive: true });

const chromeCandidates = [
  process.env.CHROME_BIN,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const executablePath = chromeCandidates.find((p) => existsSync(p));
if (!executablePath) throw new Error("No Chrome/Edge executable found; set CHROME_BIN.");

const useGpu = process.env.GPU !== "0";
const args = useGpu
  ? ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default"]
  : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"];

const browser = await chromium.launch({ executablePath, headless: process.env.HEADED !== "1", args });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
// Framework-agnostic GPU workload counters: wrap WebGL2 draw calls so the
// untouched baseline build can be measured the same way as the new one.
await page.addInitScript((quality) => {
  if (quality) { try { localStorage.setItem("portfolio.qualityOverride", quality); } catch { /* ignore */ } }
  const stats = { calls: 0, tris: 0, frameCalls: 0, frameTris: 0, samples: [] };
  window.__GL_STATS__ = stats;
  const P = WebGL2RenderingContext.prototype;
  const tri = (mode, count, inst = 1) => (mode === 4 ? (count / 3) * inst : mode === 5 ? Math.max(0, count - 2) * inst : 0);
  for (const name of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"]) {
    const orig = P[name];
    P[name] = function (...a) {
      stats.calls++;
      const count = name.startsWith("drawElements") ? a[1] : a[2];
      const inst = name.endsWith("Instanced") ? (name === "drawElementsInstanced" ? a[4] : a[3]) : 1;
      stats.tris += tri(a[0], count, inst);
      return orig.apply(this, a);
    };
  }
  const tick = () => {
    stats.samples.push([stats.calls, stats.tris]);
    if (stats.samples.length > 240) stats.samples.shift();
    stats.frameCalls = stats.calls; stats.frameTris = stats.tris;
    stats.calls = 0; stats.tris = 0;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, process.env.QUALITY || null);
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(String(e?.message || e)));
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });

const t0 = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForSelector("canvas", { timeout: 60000 });
// Wait for the Suspense loading screen to go away (assets parsed).
await page.waitForFunction(
  () => !document.body.innerText.includes("Entering the office") && !document.querySelector("[data-loading-screen]"),
  null,
  { timeout: 90000 },
).catch(() => {});
const loadMs = Date.now() - t0;
// v2 builds compile shaders asynchronously before play (ShaderWarmup).
// Older builds (baseline) have no debug hook: the wait times out harmlessly.
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true,
  null, { timeout: Number(process.env.READY_TIMEOUT_MS || 120000) }).catch(() => {});
const readyMs = Date.now() - t0;
await page.waitForTimeout(2500);

const gpu = await page.evaluate(() => {
  const c = document.createElement("canvas");
  const gl = c.getContext("webgl2");
  const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? "webgl2 (renderer masked)" : "no webgl2";
});

async function frameStats(samples = 180) {
  return page.evaluate((n) => new Promise((resolve) => {
    const steps = []; let prev = 0;
    const done = () => {
      const sorted = [...steps].sort((a, b) => a - b);
      const avg = steps.reduce((a, b) => a + b, 0) / Math.max(1, steps.length);
      const dbg = window.__WORLD_DEBUG__?.renderInfo?.() ?? null;
      const s = window.__GL_STATS__?.samples ?? [];
      const nz = s.filter(([c]) => c > 0);
      const med = (arr) => { const v = [...arr].sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
      const gl = { drawCallsPerFrameMedian: med(nz.map((x) => x[0])), trianglesPerFrameMedian: Math.round(med(nz.map((x) => x[1]))) };
      resolve({
        frames: steps.length,
        fps: avg ? +(1000 / avg).toFixed(1) : 0,
        frameAvgMs: +avg.toFixed(2),
        frameP95Ms: sorted.length ? +sorted[Math.floor(sorted.length * 0.95)].toFixed(2) : 0,
        over33ms: steps.filter((d) => d > 33.3).length,
        gl,
        renderInfo: dbg,
      });
    };
    const raf = (t) => { if (prev) steps.push(t - prev); prev = t; if (steps.length >= n) done(); else requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    setTimeout(done, 20000);
  }), samples);
}

async function shot(name) {
  const file = join(outDir, name + ".jpg");
  await page.screenshot({ path: file, type: "jpeg", quality: 82 });
  return file;
}

const debugState = () => page.evaluate(() => window.__WORLD_DEBUG__?.state?.() ?? null);

// Focus the canvas without requesting pointer lock (headless rejects it anyway).
await page.locator("canvas").first().focus().catch(() => {});

const report = { label, url, gpu, useGpu, quality: process.env.QUALITY || "auto", loadMs, readyMs, scenarios: {} };
report.startPerformance = await page.evaluate(() => window.__WORLD_DEBUG__?.state?.().performance ?? null);
report.idle = await frameStats();
await shot("01-spawn");

async function hold(key, ms) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(250);
}

for (const [key, name] of [["KeyD", "02-hold-D"], ["KeyA", "03-hold-A"], ["KeyW", "04-hold-W"], ["KeyS", "05-hold-S"]]) {
  const before = await debugState();
  await hold(key, 700);
  const after = await debugState();
  await shot(name);
  report.scenarios[key] = { before, after };
}

// Optional extra scenarios when the v2 debug hook is present.
const hasDebug = await page.evaluate(() => Boolean(window.__WORLD_DEBUG__));
if (hasDebug) {
  for (const [time, name] of [[7.5, "06-morning"], [18.1, "07-sunset"], [22.5, "08-night"]]) {
    await page.evaluate((h) => window.__WORLD_DEBUG__.setTimeOfDay(h), time);
    await page.waitForTimeout(1200);
    await shot(name);
  }
  await page.evaluate(() => window.__WORLD_DEBUG__.setTimeOfDay(13));
  await page.evaluate(() => window.__WORLD_DEBUG__.setWeather("rain"));
  await page.waitForTimeout(4000);
  await shot("09-rain");
  await page.evaluate(() => window.__WORLD_DEBUG__.setWeather("clear"));
  await page.waitForTimeout(3000);

  // HUD: Esc pauses (menu visible, movement suspended), Esc resumes;
  // M opens the map, a click sets a waypoint, M closes.
  const hud = {};
  // Input is consumed once per frame and LOW-tier frames can take ~0.5 s,
  // so wait (up to 3 s) for the expected game state instead of a fixed delay.
  const gameStateBecomes = async (pred) => {
    const t0 = Date.now();
    let game = (await debugState()).game;
    while (!pred(game) && Date.now() - t0 < 3000) {
      await page.waitForTimeout(100);
      game = (await debugState()).game;
    }
    return game;
  };
  await page.keyboard.press("Escape");
  hud.pausedAfterEsc = (await gameStateBecomes((g) => g.paused)).paused;
  hud.pauseMenuVisible = await page.locator('[aria-label="Paused"]').isVisible().catch(() => false);
  const pBefore = (await debugState()).player;
  await hold("KeyW", 500);
  const pAfter = (await debugState()).player;
  hud.movedWhilePaused = Math.hypot(pAfter.x - pBefore.x, pAfter.z - pBefore.z);
  await shot("12-pause-menu");
  await page.keyboard.press("Escape");
  hud.pausedAfterSecondEsc = (await gameStateBecomes((g) => !g.paused)).paused;
  await page.keyboard.press("KeyM");
  hud.mapOpen = (await gameStateBecomes((g) => g.mapOpen)).mapOpen;
  await page.waitForTimeout(300);
  const mapBox = await page.locator(".hud-map-svg").boundingBox().catch(() => null);
  if (mapBox) await page.mouse.click(mapBox.x + mapBox.width * 0.3, mapBox.y + mapBox.height * 0.4);
  await page.waitForTimeout(300);
  hud.waypoint = await page.evaluate(() => window.__WORLD_DEBUG__.state().game.waypoint ?? null);
  await shot("13-map-waypoint");
  await page.keyboard.press("KeyM");
  hud.mapClosed = !(await gameStateBecomes((g) => !g.mapOpen)).mapOpen;
  report.scenarios.hud = hud;

  // Enter the player's car and drive: steer right then left.
  const entered = await page.evaluate(() => window.__WORLD_DEBUG__.enterNearestVehicle?.("my-car"));
  report.scenarios.vehicleEntered = entered;
  // Getting in is animated now (walk to the door, door, sit): wait for DRIVING.
  const enterStart = Date.now();
  while (Date.now() - enterStart < 8000 && (await debugState())?.lifecycle?.phase !== "DRIVING") await page.waitForTimeout(150);
  report.scenarios.enterMs = Date.now() - enterStart;
  // Visibility regression (live audit: the driver was hidden in every
  // driving sample, the camera ended inside the player after exits).
  const see = (names) => page.evaluate((n) => window.__WORLD_DEBUG__.visibility?.(n) ?? null, names);
  const lifecycle = { phasesSeen: [], entered: await debugState().then((d) => d?.lifecycle ?? null) };
  await page.waitForTimeout(300);
  lifecycle.seated = await see(["player", "vehicle:my-car"]);
  lifecycle.reach = await page.evaluate(() => window.__WORLD_DEBUG__.playerAnimation?.()?.seatError ?? null);
  // Steer on open ground south of road-south (no colliders within ~30 m):
  // the parking spot by the office has parked cars and a building within
  // one full-throttle turn, which made the check measure a crash.
  await page.evaluate(() => window.__WORLD_DEBUG__.placeDrivenVehicle?.(-20, -80, Math.PI / 2));
  // The new area streams in and compiles; frames of several hundred ms then
  // advance the physics by at most 0.1 s each, so wait for it to settle.
  const settleStart = Date.now();
  await page.waitForTimeout(600);
  while (Date.now() - settleStart < 15000 && ((await debugState())?.performance?.compiling ?? 0) > 0) await page.waitForTimeout(250);
  await page.waitForTimeout(800);
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  const vBefore = await debugState();
  // Hold each steer until the heading has clearly moved (or 3 s), so the
  // check measures direction rather than how many frames a slow GPU drew.
  const steerUntilTurned = async (key) => {
    const h0 = (await debugState()).vehicle.heading;
    const t0 = Date.now();
    await page.keyboard.down(key);
    while (Date.now() - t0 < 3000) {
      await page.waitForTimeout(100);
      const h = (await debugState()).vehicle.heading;
      if (Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0))) > 0.3) break;
    }
    await page.keyboard.up(key);
    return Date.now() - t0;
  };
  const steerRightMs = await steerUntilTurned("KeyD");
  const vAfterRight = await debugState();
  // No screenshot here: on slow GPUs a capture takes ~1 s while W is still
  // held, and the car would run on before the left input is measured.
  const steerLeftMs = await steerUntilTurned("KeyA");
  const vAfterLeft = await debugState();
  await page.keyboard.up("KeyW");
  lifecycle.driving = await see(["player", "vehicle:my-car"]);
  await shot("10-drive-steer-right");
  // Rear-wheel lock decelerates at ~0.45 g and often spins the car, so from
  // ~16 m/s the stop takes 3-5 s: hold Space until it stops (max 6 s).
  await page.keyboard.down("Space");
  const handbrakeStart = Date.now();
  let afterHandbrake = await debugState();
  while (Date.now() - handbrakeStart < 6000 && Math.abs(afterHandbrake.vehicle.speed) >= 0.5) {
    await page.waitForTimeout(250);
    afterHandbrake = await debugState();
  }
  const handbrakeStopMs = Date.now() - handbrakeStart;
  await page.keyboard.up("Space");
  report.scenarios.vehicle = { vBefore, vAfterRight, vAfterLeft, afterHandbrake, handbrakeStopMs, steerRightMs, steerLeftMs };
  await shot("11-drive-stop");
  report.driving = await frameStats(120);

  // Horn: park the driven car 5 m from a pedestrian, hold H, and check the
  // horn sounded and walkers nearby reacted (AI startle).
  const ped = await page.evaluate(() => window.__WORLD_DEBUG__.state().pedestrians?.[0] ?? null);
  const hornBefore = await debugState();
  if (ped) await page.evaluate(({ x, z }) => window.__WORLD_DEBUG__.placeDrivenVehicle(x + 5, z, 0), ped);
  await page.waitForTimeout(300);
  await page.keyboard.down("KeyH");
  await page.waitForTimeout(600);
  const hornDuring = await debugState();
  await page.keyboard.up("KeyH");
  report.scenarios.horn = {
    pedestrian: ped,
    hornsBefore: hornBefore.audio?.horns ?? null, hornsAfter: hornDuring.audio?.horns ?? null,
    startlesBefore: hornBefore.ai?.startles ?? null, startlesAfter: hornDuring.ai?.startles ?? null,
    alarmedDuring: hornDuring.ai?.alarmed ?? null,
  };

  // Systems added in this branch: audio after a user gesture, moving
  // traffic, distance streaming of an interior, the realistic car model,
  // GPU particles and the PCSS shadow patch.
  const systems = {};
  await page.keyboard.press("KeyE"); // leave the car
  const exitStart = Date.now();
  for (;;) {
    const phase = (await debugState())?.lifecycle?.phase;
    if (phase && lifecycle.phasesSeen.at(-1) !== phase) lifecycle.phasesSeen.push(phase);
    if (phase === "ON_FOOT" || Date.now() - exitStart >= 8000) break;
    await page.waitForTimeout(100);
  }
  systems.exitMs = Date.now() - exitStart;
  await page.waitForTimeout(900);
  lifecycle.exited = await see(["player", "vehicle:my-car"]);
  lifecycle.counts = (await debugState())?.lifecycle ?? null;
  report.scenarios.lifecycle = lifecycle;

  // Long vehicle from the tailgate: reach is to the body (6.6 m truck, more
  // than 3.2 m from its centre here) and the walk goes round the corner.
  const tail = { ran: false };
  const pose = await page.evaluate(() => window.__WORLD_DEBUG__.vehiclePose?.("street-delivery") ?? null);
  if (pose) {
    tail.ran = true;
    const back = pose.halfLength + 1.0;
    const fx = Math.sin(pose.heading), fz = Math.cos(pose.heading);
    const start = { x: pose.x - fx * back, z: pose.z - fz * back };
    tail.centreDistance = +Math.hypot(start.x - pose.x, start.z - pose.z).toFixed(2);
    await page.evaluate(([a, b, h]) => window.__WORLD_DEBUG__.teleport(a, b, h), [start.x, start.z, pose.heading]);
    await page.waitForTimeout(2500);
    await page.keyboard.press("KeyE");
    // Smallest gap between the walking player and the body (vehicle-local box test).
    let minGap = Infinity, sawApproach = false;
    const t0 = Date.now();
    let st = await debugState();
    while (Date.now() - t0 < 8000 && st?.lifecycle?.phase !== "DRIVING") {
      if (st?.lifecycle?.phase === "APPROACHING") {
        sawApproach = true;
        const dx = st.player.x - pose.x, dz = st.player.z - pose.z;
        const c = Math.cos(pose.heading), sn = Math.sin(pose.heading);
        const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        const gap = Math.hypot(Math.max(0, Math.abs(lx) - pose.halfWidth), Math.max(0, Math.abs(lz) - pose.halfLength));
        minGap = Math.min(minGap, gap);
      }
      await page.waitForTimeout(40);
      st = await debugState();
    }
    tail.sawApproach = sawApproach;
    tail.minGap = Number.isFinite(minGap) ? +minGap.toFixed(3) : null;
    tail.drivingId = st?.vehicle?.drivingId ?? null;
    tail.phase = st?.lifecycle?.phase ?? null;
    if (tail.drivingId) {
      await page.waitForTimeout(400);
      await page.keyboard.press("KeyE");
      const t1 = Date.now();
      while (Date.now() - t1 < 6000 && (await debugState())?.lifecycle?.phase !== "ON_FOOT") await page.waitForTimeout(100);
      tail.exitedPhase = (await debugState())?.lifecycle?.phase ?? null;
    }
  }
  report.scenarios.tailgate = tail;

  // City edge: drive the long truck into the west edge at full throttle.
  // The edge must stop the body (not just clamp the centre and keep the
  // speed), keep the nose inside, and still let the driver out.
  const edge = { ran: false };
  const dp = await page.evaluate(() => window.__WORLD_DEBUG__.vehiclePose?.("street-delivery") ?? null);
  if (dp && (await debugState())?.lifecycle?.phase === "ON_FOOT") {
    const c = Math.cos(dp.heading), sn = Math.sin(dp.heading), lx = dp.halfWidth + 0.9;
    await page.evaluate(([a, b, h]) => window.__WORLD_DEBUG__.teleport(a, b, h), [dp.x + lx * c, dp.z - lx * sn, dp.heading]);
    await page.waitForTimeout(1500);
    await page.keyboard.press("KeyE");
    const t0 = Date.now();
    while (Date.now() - t0 < 8000 && (await debugState())?.lifecycle?.phase !== "DRIVING") await page.waitForTimeout(100);
    if ((await debugState())?.vehicle?.drivingId === "street-delivery") {
      edge.ran = true;
      await page.evaluate(() => window.__WORLD_DEBUG__.placeDrivenVehicle(-145, 40, -Math.PI / 2));
      await page.waitForTimeout(1200);
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(4500);
      const pushing = await debugState();
      await page.keyboard.up("KeyW");
      await page.waitForTimeout(1500);
      const rest = await debugState();
      edge.pushingSpeed = +(pushing.vehicle.speed ?? 0).toFixed(2);
      edge.restSpeed = +(rest.vehicle.speed ?? 0).toFixed(2);
      edge.centreX = +(rest.vehicle.x ?? 0).toFixed(2);
      edge.noseX = +(edge.centreX - dp.halfLength).toFixed(2);
      await page.keyboard.press("KeyE");
      const t1 = Date.now();
      while (Date.now() - t1 < 6000 && (await debugState())?.lifecycle?.phase !== "ON_FOOT") await page.waitForTimeout(100);
      const out = await debugState();
      edge.exitedPhase = out?.lifecycle?.phase ?? null;
      edge.exitBlocked = out?.lifecycle?.exitBlocked ?? null;
    }
  }
  report.scenarios.cityEdge = edge;
  const s0 = await debugState();
  systems.audio = s0.audio;
  // Mean traffic speed over 3 s: a single instant can catch every car at a
  // red light or yielding to the player who has just stepped out.
  const speeds = [];
  for (let i = 0; i < 6; i++) {
    const t = (await debugState()).traffic;
    speeds.push(t.length ? t.reduce((a, c) => a + Math.abs(c.v), 0) / t.length : 0);
    await page.waitForTimeout(500);
  }
  systems.trafficSpeedSamples = speeds.map((v) => +v.toFixed(2));
  systems.trafficMeanSpeed = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  systems.trafficCars = s0.traffic.length;
  systems.realisticCars = await page.evaluate(() => window.__WORLD_DEBUG__.realisticCars?.() ?? 0);
  systems.streamedBefore = s0.streaming?.active ?? [];
  await page.evaluate(() => window.__WORLD_DEBUG__.teleport(-24, 92, 0));
  await page.waitForFunction(() => (window.__WORLD_DEBUG__.state().streaming?.active ?? []).includes("interior:riverside-home"), null, { timeout: 30000 }).catch(() => null);
  await page.waitForTimeout(1500);
  const s1 = await debugState();
  systems.streamedNearHome = s1.streaming?.active ?? [];
  systems.streamLoads = s1.streaming?.loads ?? 0;
  systems.rendering = s1.rendering;
  await page.waitForFunction(() => window.__WORLD_DEBUG__.setLayerVisible("riverside-home:furniture", true), null, { timeout: 30000 }).catch(() => null);
  // Interior parts by object name (WalkableDistrict): setLayerVisible(name, true)
  // is a no-op that reports whether the object exists in the scene.
  systems.interiorParts = await page.evaluate(() => Object.fromEntries(["floor", "walls", "ceiling", "furniture", "pendants"]
    .map((part) => [part, window.__WORLD_DEBUG__.setLayerVisible("riverside-home:" + part, true)])));
  await page.evaluate(() => window.__WORLD_DEBUG__.teleport(8, -7, 0));
  await page.waitForTimeout(2500);
  systems.streamedAfterLeaving = (await debugState()).streaming?.active ?? [];
  systems.vehicleModels = await page.evaluate(() => window.__WORLD_DEBUG__.vehicleModels?.() ?? []);
  report.scenarios.systems = systems;

  // Motion capture: which clips actually drive the player in each gait.
  // Open ground (the driving test area) so nothing blocks the movement.
  const anim = { samples: {} };
  const animState = () => page.evaluate(() => window.__WORLD_DEBUG__.playerAnimation?.() ?? null);
  await page.evaluate(() => window.__WORLD_DEBUG__.teleport(-20, -80, Math.PI / 2));
  await page.waitForTimeout(2500);
  anim.samples.idle = await animState();
  await shot("12-anim-idle");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1800);
  anim.samples.run = await animState();
  await shot("13-anim-run");
  await page.keyboard.up("KeyW");
  await page.waitForTimeout(1200);
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(1200);
  anim.samples.crouchIdle = await animState();
  await shot("14-anim-crouch");
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(1500);
  anim.samples.crouchWalk = await animState();
  await shot("15-anim-crouch-walk");
  await page.keyboard.up("KeyW");
  await page.keyboard.press("KeyC");
  await page.waitForTimeout(1500);
  // Jump: poll the clip weights through the flight.
  await page.keyboard.press("Space");
  const jumpTrace = [];
  const jumpStart = Date.now();
  let jumpShot = false;
  while (Date.now() - jumpStart < 1600) {
    const a = await animState();
    if (a) jumpTrace.push({ t: Date.now() - jumpStart, jump: a.weights.jump ?? 0, phase: a.jumpPhase });
    if (!jumpShot && a?.jumpPhase === "air" && (a.weights.jump ?? 0) > 0.6) { await shot("16-anim-jump"); jumpShot = true; }
    await page.waitForTimeout(40);
  }
  anim.jumpTrace = jumpTrace;
  anim.jumpMaxWeight = Math.max(0, ...jumpTrace.map((s) => s.jump));
  anim.jumpPhases = [...new Set(jumpTrace.map((s) => s.phase))];
  report.scenarios.animation = anim;
}

// Sustained frame rate at the end of the run, after the scripted input and
// screenshots (which stall rendering) have stopped. Every teleport is
// followed by 8-10 s of slow frames on the UHD 620 (pre-existing: the same
// in the 96d322b build; dynamic resolution drops to its floor meanwhile),
// so wait that out before measuring.
await page.waitForTimeout(14000);
report.settled = await frameStats(180);
report.consoleErrors = consoleErrors.slice(0, 30);
report.finalPerformance = await page.evaluate(() => window.__WORLD_DEBUG__?.state?.().performance ?? null);
// The portfolio home page (HeroScene): a negative-speed path phase used to
// throw ~57 times a second there (docs/audit/ALL_BUGS_AND_ROOT_CAUSES.md G12).
{
  const before = consoleErrors.length;
  await page.goto(new URL("/", url).href, { waitUntil: "load" });
  await page.waitForTimeout(8000);
  report.portfolio = { errors: consoleErrors.length - before, sample: consoleErrors.slice(before, before + 3) };
}
writeFileSync(join(outDir, "metrics.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
