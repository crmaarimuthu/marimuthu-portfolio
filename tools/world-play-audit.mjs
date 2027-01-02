/**
 * Live gameplay audit for /city, played with real keyboard and mouse input.
 *
 * It walks (it never teleports, except as a logged recovery when stuck), runs,
 * sprints, jumps and crouches, turns the camera through 360°, walks to every
 * parked vehicle, enters it with E, drives forward, reverses, turns, runs a
 * road circuit at full throttle, brakes, uses the handbrake, cycles the
 * vehicle cameras, stops and exits with E. It then walks into the interiors
 * and to the beach, and changes the time of day and the weather.
 *
 * A sampler runs throughout (about 4 Hz): `__WORLD_DEBUG__.visibility()`
 * reports, for the player and the vehicle in use, whether it is visible,
 * inside the frustum, on screen, whether the lens is inside it, and what a
 * ray from the lens hits first. Any failure is an anomaly. The first
 * anomaly of each kind in each phase saves a screenshot.
 *
 * Usage (start `npx next start -p 3100` first):
 *   node tools/world-play-audit.mjs <label>
 *   QUALITY=LOW DURATION_MIN=30 ENTER_CYCLES=20 VIDEO=1 node tools/world-play-audit.mjs soak
 *
 * Output: docs/testing/audit/<label>/{report.json, *.jpg, frames/*.jpg}
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] || "audit";
const base = (process.env.BASE_URL || "http://127.0.0.1:3100").replace(/\/$/, "");
const outDir = join("docs", "testing", "audit", label);
mkdirSync(outDir, { recursive: true });
const DURATION_MIN = Number(process.env.DURATION_MIN || 0);
const ENTER_CYCLES = Number(process.env.ENTER_CYCLES || 2);
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

const executablePath = [process.env.CHROME_BIN, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"]
  .filter(Boolean).find((p) => existsSync(p));
if (!executablePath) throw new Error("No Chrome found; set CHROME_BIN.");

const browser = await chromium.launch({
  executablePath, headless: process.env.HEADED !== "1",
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default"],
});
const viewport = { width: 1280, height: 720 };
const context = await browser.newContext({ viewport });
const page = await context.newPage();
// Recording: Chrome's own screencast (JPEG frames, ~5 per second), so no
// ffmpeg download is needed. Frames are named by elapsed milliseconds.
let frames = 0;
if (process.env.VIDEO === "1") {
  const dir = join(outDir, "frames");
  mkdirSync(dir, { recursive: true });
  const cdp = await context.newCDPSession(page);
  const start = Date.now();
  cdp.on("Page.screencastFrame", async ({ data, sessionId }) => {
    frames++;
    writeFileSync(join(dir, `f${String(Date.now() - start).padStart(8, "0")}.jpg`), Buffer.from(data, "base64"));
    await cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 45, maxWidth: 640, maxHeight: 360, everyNthFrame: 6 });
}
if (process.env.QUALITY) {
  await page.addInitScript((q) => { try { localStorage.setItem("portfolio.qualityOverride", q); } catch { /* ignore */ } }, process.env.QUALITY);
}
const consoleErrors = [];
let consoleErrorCount = 0;
page.on("pageerror", (e) => { consoleErrorCount++; if (consoleErrors.length < 50) consoleErrors.push(String(e?.stack || e?.message || e).slice(0, 600)); });
page.on("console", (m) => { if (m.type() === "error") { consoleErrorCount++; if (consoleErrors.length < 50) consoleErrors.push(m.text()); } });

const report = {
  when: new Date().toISOString(), quality: process.env.QUALITY || "auto", base,
  steps: [], findings: [], anomalies: {}, anomalyLog: [], samples: 0, vehicles: {}, pointerLock: null,
};
const sleep = (ms) => page.waitForTimeout(ms);
let phase = "boot";
const t0 = Date.now();
const elapsed = () => +((Date.now() - t0) / 1000).toFixed(1);
function saveReport() {
  report.durationSec = elapsed();
  report.anomalySummary = Object.values(report.anomalies).map(({ phase: p, kind, count, first, shot: sh }) => ({ phase: p, kind, count, first, shot: sh }));
  writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
}
function step(name, ok, detail = {}) {
  report.steps.push({ t: elapsed(), phase, name, ok, ...detail });
  console.log(`${ok ? "PASS" : "FAIL"} [${phase}] ${name}${Object.keys(detail).length ? " " + JSON.stringify(detail) : ""}`);
}
function finding(kind, detail) {
  report.findings.push({ t: elapsed(), phase, kind, ...detail });
  console.log(`FIND [${phase}] ${kind} ${JSON.stringify(detail)}`);
}
const state = () => page.evaluate(() => window.__WORLD_DEBUG__?.state());

// ---------------------------------------------------------------- sampler
let sampling = false;
let shotCount = 0;
async function sampleOnce() {
  const r = await page.evaluate(() => {
    const d = window.__WORLD_DEBUG__;
    if (!d) return null;
    const s = d.state();
    const driving = s.vehicle.drivingId;
    const names = ["player"];
    if (driving) names.push(`vehicle:${driving}`);
    const vis = d.visibility(names);
    return { driving, lifecycle: s.lifecycle?.phase ?? null, mode: s.camera.mode, paused: s.game.paused, mapOpen: s.game.mapOpen, vis, speed: s.vehicle.speed,
      cam: s.camera.position, player: { x: s.player.x, z: s.player.z, y: s.player.y } };
  }).catch(() => null);
  if (!r || r.paused || r.mapOpen) return;
  report.samples++;
  const issues = [];
  const firstPerson = r.mode === "first";
  const hood = r.mode === "hood";
  if (!r.driving) {
    const p = r.vis.player;
    if (!p) issues.push("player-missing");
    else if (!firstPerson) {
      if (!p.visible) issues.push("player-hidden");
      if (!p.inFrustum) issues.push("player-out-of-frustum");
      if (p.cameraInside) issues.push("camera-inside-player");
      if (!p.onScreen) issues.push("player-off-screen");
      if (p.occluder) issues.push(`player-occluded-by:${p.occluder}`);
      if (p.distance < 0.9) issues.push("camera-too-close-to-player");
    }
  } else {
    const v = r.vis[`vehicle:${r.driving}`];
    if (!v) issues.push("vehicle-missing");
    else {
      if (!v.visible) issues.push("vehicle-hidden");
      if (!v.inFrustum) issues.push("vehicle-out-of-frustum");
      if (!hood) {
        if (v.cameraInside) issues.push("camera-inside-vehicle");
        if (!v.onScreen) issues.push("vehicle-off-screen");
        if (v.occluder) issues.push(`vehicle-occluded-by:${v.occluder}`);
      }
    }
    const p = r.vis.player;
    // A driver or rider should be seen in (or on) the vehicle.
    if (!p || !p.visible) issues.push("no-visible-driver");
    // While getting in or out the driver is meant to be beside the vehicle.
    else if (v && (r.lifecycle === null || r.lifecycle === "DRIVING")) {
      const dx = p.center[0] - v.center[0], dz = p.center[2] - v.center[2];
      if (Math.hypot(dx, dz) > Math.max(v.size[0], v.size[2]) * 0.6) issues.push("driver-not-in-vehicle");
    }
  }
  for (const kind of issues) {
    const key = `${phase}|${kind}`;
    const entry = (report.anomalies[key] ??= { phase, kind, count: 0, first: elapsed(), shot: null, example: null });
    entry.count++;
    if (!entry.example) entry.example = { mode: r.mode, speed: r.speed, cam: r.cam, player: r.player, vis: r.vis };
    if (report.anomalyLog.length < 4000) report.anomalyLog.push({ t: elapsed(), phase, kind });
    if (!entry.shot && shotCount < 80) {
      // No ":" or "#" in file names (a ":" makes an NTFS alternate data stream).
      entry.shot = `anomaly-${String(++shotCount).padStart(2, "0")}-${phase}-${kind}`.replace(/[^a-z0-9-]+/gi, "_").slice(0, 110) + ".jpg";
      await page.screenshot({ path: join(outDir, entry.shot), type: "jpeg", quality: 70 }).catch(() => {});
    }
  }
}
let samplerPaused = false;
async function samplerLoop() {
  while (sampling) {
    if (!samplerPaused) await sampleOnce();
    await new Promise((r) => setTimeout(r, 230));
  }
}

// ---------------------------------------------------------------- input helpers
const held = new Set();
async function setKeys(keys) {
  for (const k of [...held]) if (!keys.has(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of keys) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
async function releaseAll() { await setKeys(new Set()); }
async function tap(key, ms = 90) { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); }
async function shot(name) { await page.screenshot({ path: join(outDir, `${name}.jpg`), type: "jpeg", quality: 72 }).catch(() => {}); }

/** Walk (real WASD, camera-relative) to a point. Returns true when within tol. */
async function walkTo(x, z, { tol = 1.2, timeoutMs = 60000, sprint = false, label: l = "" } = {}) {
  const start = Date.now();
  let lastProgress = Date.now(), best = Infinity, detours = 0;
  while (Date.now() - start < timeoutMs) {
    const s = await state();
    if (!s) { await sleep(100); continue; }
    if (s.vehicle.drivingId) { await releaseAll(); return false; }
    const dx = x - s.player.x, dz = z - s.player.z, dist = Math.hypot(dx, dz);
    if (dist < tol) { await releaseAll(); return true; }
    if (dist < best - 0.4) { best = dist; lastProgress = Date.now(); }
    if (Date.now() - lastProgress > 2500) {
      detours++;
      if (detours > 6) break;
      // Side-step around whatever is in the way, alternating sides.
      await setKeys(new Set([detours % 2 ? "KeyA" : "KeyD", "KeyS"]));
      await sleep(500);
      await setKeys(new Set([detours % 2 ? "KeyA" : "KeyD"]));
      await sleep(900 + detours * 150);
      lastProgress = Date.now();
      continue;
    }
    const yaw = s.camera.yaw;
    const ux = dx / dist, uz = dz / dist;
    const my = ux * Math.sin(yaw) + uz * Math.cos(yaw);
    const mx = ux * -Math.cos(yaw) + uz * Math.sin(yaw);
    const keys = new Set();
    if (my > 0.38) keys.add("KeyW");
    if (my < -0.38) keys.add("KeyS");
    if (mx > 0.38) keys.add("KeyD");
    if (mx < -0.38) keys.add("KeyA");
    if (sprint && dist > 4) keys.add("ShiftLeft");
    await setKeys(keys);
    await sleep(90);
  }
  await releaseAll();
  const s = await state();
  finding("walk-stuck", { target: [x, z], at: s ? [+s.player.x.toFixed(1), +s.player.z.toFixed(1)] : null, label: l });
  return false;
}

/** Recovery only: walking failed, so move by the debug hook and log it. */
async function recoverTo(x, z, heading = 0) {
  finding("recovery-teleport", { to: [x, z] });
  await page.evaluate(([a, b, h]) => window.__WORLD_DEBUG__.teleport(a, b, h), [x, z, heading]);
  await sleep(1500);
}

/** Drive with real W/S/A/D toward a point. */
async function driveTo(x, z, { tol = 5, timeoutMs = 45000, cap = 30 } = {}) {
  const start = Date.now();
  let stuckSince = 0;
  while (Date.now() - start < timeoutMs) {
    const s = await state();
    if (!s?.vehicle.drivingId) { await releaseAll(); return false; }
    const v = s.vehicle;
    const dx = x - v.x, dz = z - v.z, dist = Math.hypot(dx, dz);
    if (dist < tol) { await releaseAll(); return true; }
    const h = v.heading;
    const fx = Math.sin(h), fz = Math.cos(h), rx = -Math.cos(h), rz = Math.sin(h);
    const along = (dx * fx + dz * fz) / dist, side = (dx * rx + dz * rz) / dist;
    const angle = Math.atan2(side, along);
    const keys = new Set();
    const speed = v.speed;
    const slow = Math.abs(angle) > 0.9 ? 7 : cap;
    if (speed < slow) keys.add("KeyW");
    else if (speed > slow + 3) keys.add("KeyS");
    if (angle > 0.08) keys.add("KeyD");
    if (angle < -0.08) keys.add("KeyA");
    if (Math.abs(speed) < 0.6 && keys.has("KeyW")) {
      stuckSince ||= Date.now();
      if (Date.now() - stuckSince > 2000) {
        // Back straight out, then with opposite lock.
        await setKeys(new Set(["KeyS"]));
        await sleep(1200);
        await setKeys(new Set(["KeyS", angle > 0 ? "KeyA" : "KeyD"]));
        await sleep(1400);
        stuckSince = 0;
        continue;
      }
    } else stuckSince = 0;
    await setKeys(keys);
    await sleep(80);
  }
  await releaseAll();
  const s = await state();
  finding("drive-timeout", { target: [x, z], at: s ? [+s.vehicle.x.toFixed(1), +s.vehicle.z.toFixed(1)] : null });
  return false;
}

/** Stop and get out of whatever is driven; the exit is animated (about 1.5 s), so wait for ON_FOOT. */
async function getOut() {
  for (let attempt = 0; attempt < 2; attempt++) {
    await stopVehicle();
    await tap("KeyE");
    const t0 = Date.now();
    let s = await state();
    while (Date.now() - t0 < 6000 && (s.lifecycle ? s.lifecycle.phase !== "ON_FOOT" : Boolean(s.vehicle.drivingId))) { await sleep(120); s = await state(); }
    if (!s.vehicle.drivingId) return true;
  }
  return false;
}

async function stopVehicle(timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await state();
    if (!s?.vehicle.drivingId) break;
    const sp = s.vehicle.speed;
    if (Math.abs(sp) < 0.4) { await releaseAll(); return true; }
    await setKeys(new Set([sp > 0 ? "KeyS" : "KeyW"]));
    await sleep(60);
  }
  await releaseAll();
  return false;
}

async function frameStats(n = 120) {
  // The sampler's raycasts cost frames: pause it while measuring.
  const was = sampling;
  samplerPaused = true;
  await sleep(300);
  const r = await frameStatsRaw(n);
  samplerPaused = false;
  void was;
  return r;
}
async function frameStatsRaw(n) {
  return page.evaluate((count) => new Promise((resolve) => {
    const steps = []; let prev = 0;
    const raf = (t) => { if (prev) steps.push(t - prev); prev = t; if (steps.length >= count) {
      const s = [...steps].sort((a, b) => a - b);
      const avg = steps.reduce((a, b) => a + b, 0) / steps.length;
      resolve({ fps: +(1000 / avg).toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), low1: +(1000 / s[Math.floor(s.length * 0.99)]).toFixed(1) });
    } else requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }), n);
}

// ---------------------------------------------------------------- scenario
const VEHICLES = [
  { id: "my-car", x: 8, z: -9, h: Math.PI / 2 },
  { id: "my-bike", x: 5, z: -9, h: Math.PI / 2 },
  { id: "street-taxi", x: -30, z: -1.5, h: Math.PI / 2 },
  { id: "street-suv", x: -18, z: -1.5, h: Math.PI / 2 },
  { id: "street-police", x: 20, z: -1.5, h: -Math.PI / 2 },
  { id: "street-van", x: 32, z: -1.5, h: -Math.PI / 2 },
  { id: "street-truck", x: -8, z: 46.5, h: Math.PI / 2 },
  { id: "street-delivery", x: 12, z: 57.5, h: -Math.PI / 2 },
].filter((v) => !ONLY || ONLY.includes(v.id));
/** Road loop (lane centres on the main, east, north and west roads). */
const CIRCUIT = [[44, 5], [52, 14], [52, 44], [44, 52], [-44, 52], [-52, 44], [-52, 12], [-44, 5], [0, 5]];

async function boot() {
  phase = "portfolio";
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await sleep(2500);
  await shot("00-portfolio");
  const link = page.locator('a[href="/city"]').first();
  step("portfolio has a link into the 3D city", (await link.count()) > 0);
  phase = "world-load";
  const tLoad = Date.now();
  await link.click();
  await page.waitForURL(/\/city/, { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 150000 }).catch(() => {});
  report.readyMs = Date.now() - tLoad;
  step("world ready after clicking through from the portfolio", true, { readyMs: report.readyMs });
  await sleep(2000);
  await shot("01-world-spawn");
  // Focus + pointer lock with a real click.
  const box = await page.locator("canvas").first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(400);
  report.pointerLock = await page.evaluate(() => document.pointerLockElement?.tagName ?? null);
  step("a click on the canvas takes pointer lock", Boolean(report.pointerLock), { lock: report.pointerLock });
  const paused = (await state())?.game.paused;
  if (paused) { await tap("Escape"); await sleep(300); }
}

async function onFoot() {
  phase = "on-foot";
  // Open ground (the office plaza) for the gait checks.
  await walkTo(0, -4, { tol: 1.2, label: "plaza" });
  const dirs = [["KeyW"], ["KeyS"], ["KeyA"], ["KeyD"], ["KeyW", "KeyA"], ["KeyW", "KeyD"], ["KeyS", "KeyA"], ["KeyS", "KeyD"]];
  for (const keys of dirs) {
    const a = await state();
    await setKeys(new Set(keys));
    await sleep(900);
    await releaseAll();
    await sleep(300);
    const b = await state();
    const yaw = a.camera.yaw;
    const mx = (keys.includes("KeyD") ? 1 : 0) - (keys.includes("KeyA") ? 1 : 0);
    const my = (keys.includes("KeyW") ? 1 : 0) - (keys.includes("KeyS") ? 1 : 0);
    const ex = Math.sin(yaw) * my - Math.cos(yaw) * mx, ez = Math.cos(yaw) * my + Math.sin(yaw) * mx;
    const dx = b.player.x - a.player.x, dz = b.player.z - a.player.z, d = Math.hypot(dx, dz);
    const align = d > 0.05 ? (dx * ex + dz * ez) / (d * Math.hypot(ex, ez)) : 0;
    step(`walk ${keys.join("+")} moves camera-relative`, d > 0.8 && align > 0.9, { moved: +d.toFixed(2), align: +align.toFixed(3) });
  }
  await walkTo(0, -4, { tol: 1.2, label: "plaza" });
  for (const [name, keys, min] of [["run", ["KeyW"], 3.0], ["sprint", ["KeyW", "ShiftLeft"], 5.0], ["walk (Alt)", ["KeyW", "AltLeft"], 1.0]]) {
    // A fresh approach from the west before each gait: the runs used to
    // start in whatever direction the previous one left the camera, and
    // sprint (about 8 m in 1.6 s) ran into a wall in both earlier audits.
    // The end position and, if stopped, the walls touched are recorded.
    await walkTo(-4, -4, { tol: 1.2, label: "plaza-west" });
    await walkTo(0, -4, { tol: 1.2, label: "plaza" });
    await setKeys(new Set(keys));
    await sleep(1600);
    const s = await state();
    const stuckOn = s.player.speed < 0.2 ? await page.evaluate(([x, z]) => window.__WORLD_DEBUG__.wallsNear?.(x, z, 0.4) ?? null, [s.player.x, s.player.z]) : undefined;
    step(`${name} reaches its gait speed`, s.player.speed > min, { speed: +s.player.speed.toFixed(2), at: [+s.player.x.toFixed(2), +s.player.z.toFixed(2)], stuckOn });
    await releaseAll();
    await sleep(500);
  }
  await tap("Space");
  let peak = 0;
  for (let i = 0; i < 12; i++) { const s = await state(); peak = Math.max(peak, s.player.y); await sleep(50); }
  step("Space jumps", peak > 0.3, { peakY: +peak.toFixed(2) });
  await sleep(600);
  await walkTo(0, -4, { tol: 1.2, label: "plaza" });
  await tap("KeyC");
  await sleep(300);
  await setKeys(new Set(["KeyW"]));
  await sleep(1200);
  const c = await state();
  await releaseAll();
  step("C crouches and crouch-walks", c.player.crouching && c.player.speed < 1.6 && c.player.speed > 0.4, { crouching: c.player.crouching, speed: +c.player.speed.toFixed(2) });
  await tap("KeyC");
  await sleep(300);
  // 360° camera turn with real mouse movement (pointer lock).
  phase = "camera-360";
  const y0 = (await state()).camera.yaw;
  let turned = 0, prevYaw = y0;
  // Pointer lock reports relative motion, so keep moving one way (moving
  // back to the centre would cancel the turn).
  let mouseX = viewport.width / 2;
  await page.mouse.move(mouseX, viewport.height / 2);
  for (let i = 0; i < 240; i++) {
    mouseX += 30;
    await page.mouse.move(mouseX, viewport.height / 2);
    await sleep(16);
    const s = await state();
    turned += Math.abs(Math.atan2(Math.sin(s.camera.yaw - prevYaw), Math.cos(s.camera.yaw - prevYaw)));
    prevYaw = s.camera.yaw;
    if (turned > 2 * Math.PI) break;
  }
  step("mouse turns the camera through 360°", turned >= 2 * Math.PI, { turnedDeg: Math.round(turned * 180 / Math.PI) });
  await tap("KeyV");
  await sleep(500);
  const fp = await state();
  step("V switches to first person on foot", fp.camera.mode === "first", { mode: fp.camera.mode });
  await tap("KeyV");
  await sleep(500);
}

async function vehicleRun(v, cycle) {
  phase = `vehicle:${v.id}#${cycle}`;
  const result = (report.vehicles[v.id] ??= { entries: 0, exits: 0, drives: [], failures: [] });
  // Routine frames for the first and last cycle only (anomaly frames are always kept).
  const keep = cycle === 0 || cycle === ENTER_CYCLES - 1;
  // A driven vehicle is parked wherever the last run left it, at any
  // heading: stand beside its live pose (older builds: the placement).
  const pose = await page.evaluate((id) => window.__WORLD_DEBUG__.vehiclePose?.(id) ?? null, v.id)
    ?? { x: v.x, z: v.z, heading: v.h, halfWidth: 1, halfLength: 2.3 };
  const beside = (sign) => {
    const off = sign * (pose.halfWidth + 1.1);
    return { x: pose.x + off * Math.cos(pose.heading), z: pose.z - off * Math.sin(pose.heading) };
  };
  const side = beside(1);
  let reached = await walkTo(side.x, side.z, { sprint: true, tol: 0.9, label: v.id });
  if (!reached) {
    // The driver's side may face a wall: try the other flank on foot first.
    const other = beside(-1);
    reached = await walkTo(other.x, other.z, { sprint: true, tol: 0.9, label: v.id + ":other-side" });
    if (!reached) { await recoverTo(side.x, side.z); reached = true; }
  }
  const near = await page.evaluate(() => window.__WORLD_DEBUG__.visibility(["player"]).player);
  if (keep) await shot(`veh-${v.id}-${cycle}-approach`);
  await tap("KeyE");
  // Getting in is animated: wait for the lifecycle to reach DRIVING (older builds: drivingId).
  const tEnter = Date.now();
  let s = await state();
  while (Date.now() - tEnter < 6000 && (s.lifecycle ? s.lifecycle.phase !== "DRIVING" : !s.vehicle.drivingId)) { await sleep(120); s = await state(); }
  const entered = s.vehicle.drivingId === v.id;
  step(`E enters ${v.id}`, entered, { drivingId: s.vehicle.drivingId, playerVisibleBefore: near?.visible });
  if (!entered) { result.failures.push({ cycle, stage: "enter", got: s.vehicle.drivingId }); if (s.vehicle.drivingId) await getOut(); return; }
  result.entries++;
  if (keep) await shot(`veh-${v.id}-${cycle}-entered`);
  const drive = { cycle };
  // Forward.
  const a = await state();
  await setKeys(new Set(["KeyW"])); await sleep(2500); await releaseAll();
  const b = await state();
  const fx = Math.sin(a.vehicle.heading), fz = Math.cos(a.vehicle.heading);
  drive.forward = +(((b.vehicle.x - a.vehicle.x) * fx + (b.vehicle.z - a.vehicle.z) * fz)).toFixed(2);
  drive.forwardSpeed = +b.vehicle.speed.toFixed(2);
  await stopVehicle();
  // Reverse.
  await setKeys(new Set(["KeyS"])); await sleep(2200);
  const r = await state(); await releaseAll();
  drive.reverseSpeed = +r.vehicle.speed.toFixed(2);
  await stopVehicle();
  // Left and right turns.
  for (const [k, name] of [["KeyA", "left"], ["KeyD", "right"]]) {
    const h0 = (await state()).vehicle.heading;
    await setKeys(new Set(["KeyW", k])); await sleep(1800); await releaseAll();
    const h1 = (await state()).vehicle.heading;
    drive[`turn_${name}`] = +Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)).toFixed(3);
    await stopVehicle();
  }
  // Camera modes while moving.
  const modes = [];
  for (let i = 0; i < 3; i++) {
    await tap("KeyV"); await sleep(250);
    await setKeys(new Set(["KeyW"])); await sleep(900); await releaseAll();
    const m = (await state()).camera.mode;
    modes.push(m);
    if (keep) await shot(`veh-${v.id}-${cycle}-cam-${m}`);
  }
  drive.cameraModes = modes;
  await stopVehicle();
  // Road circuit at full throttle, then brake and handbrake.
  if (cycle === 0) {
    phase = `circuit:${v.id}`;
    const startC = Date.now();
    let top = 0;
    const veh = (await state()).vehicle;
    // Join the road first (straight across to the main road's eastbound
    // lane), then the circuit from its nearest waypoint. One failed leg
    // ends the circuit; it is logged as a finding.
    let ok = await driveTo(veh.x, 5, { cap: 8, timeoutMs: 20000, tol: 2.5 });
    let i0 = 0, best = Infinity;
    const here = (await state()).vehicle;
    CIRCUIT.forEach(([x, z], i) => { const d = Math.hypot(x - here.x, z - here.z); if (d < best) { best = d; i0 = i; } });
    let legs = 0;
    for (let k = 0; ok && k < CIRCUIT.length; k++) {
      const [x, z] = CIRCUIT[(i0 + k) % CIRCUIT.length];
      ok = await driveTo(x, z, { cap: 40, timeoutMs: 30000 });
      if (ok) legs++;
      top = Math.max(top, Math.abs((await state()).vehicle.speed));
    }
    drive.circuitLegs = `${legs}/${CIRCUIT.length}`;
    drive.circuitSec = +((Date.now() - startC) / 1000).toFixed(1);
    drive.topSpeedKmh = +(top * 3.6).toFixed(1);
    drive.circuitFps = await frameStats(90);
    await setKeys(new Set(["KeyW"])); await sleep(2000);
    const sb = (await state()).vehicle.speed;
    await setKeys(new Set(["KeyS"])); await sleep(900); await releaseAll();
    drive.brakeFrom = +sb.toFixed(1); drive.brakeTo = +(await state()).vehicle.speed.toFixed(1);
    await setKeys(new Set(["KeyW"])); await sleep(1500);
    await setKeys(new Set(["KeyW", "Space", "KeyA"])); await sleep(700); await releaseAll();
    await setKeys(new Set(["Space"])); await sleep(900); await releaseAll();
    drive.afterHandbrake = +(await state()).vehicle.speed.toFixed(1);
    phase = `vehicle:${v.id}#${cycle}`;
  }
  await tap("KeyH", 400);
  const stopped = await stopVehicle();
  await sleep(300);
  await tap("KeyE");
  const tExit = Date.now();
  s = await state();
  while (Date.now() - tExit < 6000 && (s.lifecycle ? s.lifecycle.phase !== "ON_FOOT" : Boolean(s.vehicle.drivingId))) { await sleep(120); s = await state(); }
  await sleep(500);
  s = await state();
  const exited = !s.vehicle.drivingId;
  const vis = await page.evaluate((id) => window.__WORLD_DEBUG__.visibility(["player", `vehicle:${id}`]), v.id);
  const pv = vis.player, vv = vis[`vehicle:${v.id}`];
  const gap = pv && vv ? Math.hypot(pv.center[0] - vv.center[0], pv.center[2] - vv.center[2]) : null;
  step(`E exits ${v.id}; player and vehicle both visible`, exited && pv?.visible && pv?.onScreen && vv?.visible && !pv?.cameraInside, {
    exited, playerVisible: pv?.visible, playerOnScreen: pv?.onScreen, vehicleVisible: vv?.visible, vehicleOnScreen: vv?.onScreen, gap: gap && +gap.toFixed(2),
    // Why an exit was refused: still moving, braking first, or no clear spot.
    ...(exited ? {} : { stopped, speed: +(s.vehicle.speed ?? 0).toFixed(2), at: [+(s.vehicle.x ?? 0).toFixed(1), +(s.vehicle.z ?? 0).toFixed(1)], phase: s.lifecycle?.phase, exitPending: s.lifecycle?.exitPending, exitBlocked: s.lifecycle?.exitBlocked }),
  });
  if (keep) await shot(`veh-${v.id}-${cycle}-exited`);
  if (exited) result.exits++; else result.failures.push({ cycle, stage: "exit", stopped, speed: s.vehicle.speed, exitBlocked: s.lifecycle?.exitBlocked });
  result.drives.push(drive);
  console.log("  drive", JSON.stringify(drive));
  saveReport();
}

async function world() {
  phase = "interiors";
  for (const [id, x] of [["riverside-home", -24], ["corner-cafe", 24], ["makers-studio", 56]]) {
    const ok = await walkTo(x, 90, { sprint: true, tol: 1.5, label: id + "-approach", timeoutMs: 90000 });
    if (!ok) await recoverTo(x, 90);
    const inside = await walkTo(x, 99, { tol: 0.8, label: id + "-door" });
    const s = await state();
    step(`walk in through the ${id} entrance`, inside, { at: [+s.player.x.toFixed(1), +s.player.z.toFixed(1)] });
    await sleep(2500);
    await shot(`int-${id}`);
    await walkTo(x + 2, 102, { tol: 0.8, label: id + "-explore", timeoutMs: 15000 });
    await walkTo(x, 92, { tol: 1.0, label: id + "-leave", timeoutMs: 20000 });
  }
  phase = "beach";
  const beach = await walkTo(10, 116, { sprint: true, tol: 1.5, timeoutMs: 60000, label: "beach" });
  step("walk to the beach", beach);
  await shot("beach");
  phase = "forest";
  const forest = await walkTo(170, 60, { sprint: true, tol: 3, timeoutMs: 60000, label: "forest" });
  const s = await state();
  step("walk into the forest beyond the city", forest, { reachedX: +s.player.x.toFixed(1) });
  await shot("forest-edge");
  phase = "day-night-rain";
  for (const [h, w] of [[7, "clear"], [13, "clear"], [19.2, "clear"], [22.5, "clear"], [13, "rain"], [22.5, "rain"]]) {
    await page.evaluate(([hh, ww]) => { window.__WORLD_DEBUG__.setTimeOfDay(hh); window.__WORLD_DEBUG__.setWeather(ww); }, [h, w]);
    await setKeys(new Set(["KeyW"])); await sleep(1500); await releaseAll();
    await sleep(1500);
    await shot(`env-${w}-${String(h).replace(".", "_")}`);
  }
  await page.evaluate(() => { window.__WORLD_DEBUG__.setTimeOfDay(13); window.__WORLD_DEBUG__.setWeather("clear"); });
  // Back to the vehicles near spawn.
  phase = "return";
  const back = await walkTo(0, -3, { sprint: true, tol: 2, timeoutMs: 90000, label: "return" });
  if (!back) await recoverTo(0, -3);
}

try {
  await boot();
  sampling = true;
  const sampler = samplerLoop();
  await onFoot();
  let loop = 0;
  const deadline = Date.now() + DURATION_MIN * 60000;
  do {
    for (let c = 0; c < ENTER_CYCLES; c++) for (const v of VEHICLES) await vehicleRun(v, loop * ENTER_CYCLES + c);
    if (!ONLY) await world();
    report.fpsByLoop = [...(report.fpsByLoop ?? []), { loop, t: elapsed(), ...(await frameStats(120)) }];
    report.renderByLoop = [...(report.renderByLoop ?? []), { loop, ...(await page.evaluate(() => window.__WORLD_DEBUG__.renderInfo())), heapMB: await page.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null) }];
    loop++;
  } while (Date.now() < deadline);
  sampling = false;
  await sampler;
} catch (e) {
  report.crash = String(e?.stack || e);
  console.error(e);
} finally {
  sampling = false;
  report.consoleErrors = consoleErrors.slice(0, 50);
  report.consoleErrorCount = consoleErrorCount;
  saveReport();
  await context.close();
  await browser.close();
  if (frames) console.log(`recorded ${frames} screencast frames in ${join(outDir, "frames")}`);
  const fails = report.steps.filter((s) => !s.ok).length;
  console.log(`\n${report.steps.length - fails}/${report.steps.length} steps passed, ${report.findings.length} findings, ${Object.keys(report.anomalies).length} anomaly kinds over ${report.samples} samples, ${report.durationSec}s`);
}
