/**
 * Driver/rider evidence shots: for each parked vehicle, stand at its door
 * (debug teleport: this tool checks poses, the play audit checks walking),
 * press E (real key), capture mid-entry (door open), then the seated pose
 * from the driver's side and from the chase camera.
 *
 * Usage: node tools/world-seat-shots.mjs <label> [ids]
 * Output: docs/testing/screenshots/<label>/seat-*.jpg + seats.json
 */
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] || "seats";
const only = process.argv[3] ? process.argv[3].split(",") : null;
const base = (process.env.BASE_URL || "http://127.0.0.1:3100").replace(/\/$/, "");
const outDir = join("docs", "testing", "screenshots", label);
mkdirSync(outDir, { recursive: true });
const executablePath = [process.env.CHROME_BIN, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath, headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=default"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
if (process.env.QUALITY) await page.addInitScript((q) => localStorage.setItem("portfolio.qualityOverride", q), process.env.QUALITY);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e?.message || e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(base + "/city", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 150000 });
await page.evaluate(() => { window.__WORLD_DEBUG__.setTimeOfDay(12.5); window.__WORLD_DEBUG__.setWeather("clear"); });
await page.locator("canvas").first().focus();
await page.waitForTimeout(1500);

const VEHICLES = [
  ["my-car", 8, -9, Math.PI / 2], ["my-bike", 5, -9, Math.PI / 2], ["street-taxi", -30, -1.5, Math.PI / 2],
  ["street-suv", -18, -1.5, Math.PI / 2], ["street-police", 20, -1.5, -Math.PI / 2], ["street-van", 32, -1.5, -Math.PI / 2],
  ["street-truck", -8, 46.5, Math.PI / 2], ["street-delivery", 12, 57.5, -Math.PI / 2],
].filter(([id]) => !only || only.includes(id));
const state = () => page.evaluate(() => window.__WORLD_DEBUG__.state());
const results = [];
for (const [id, x, z, h] of VEHICLES) {
  // Left (driver) side: left = (cos h, −sin h).
  const lx = Math.cos(h), lz = -Math.sin(h);
  await page.evaluate(([a, b, hh]) => window.__WORLD_DEBUG__.teleport(a, b, hh), [x + lx * 2.2, z + lz * 2.2, h]);
  await page.waitForTimeout(1800);
  await page.keyboard.press("KeyE");
  // Mid-entry: door open.
  let s = await state();
  const t0 = Date.now();
  while (Date.now() - t0 < 4000 && !(s.lifecycle?.phase === "ENTERING" && s.lifecycle.door > 0.9)) { await page.waitForTimeout(40); s = await state(); }
  const side = [x + lx * 3.6 - Math.sin(h) * 1.2, 1.5, z + lz * 3.6 - Math.cos(h) * 1.2];
  await page.evaluate(([p, t]) => window.__WORLD_DEBUG__.setCameraOverride(p, t), [side, [x, 0.9, z]]);
  await page.screenshot({ path: join(outDir, `seat-${id}-entering.jpg`), type: "jpeg", quality: 78 });
  while (Date.now() - t0 < 7000 && s.lifecycle?.phase !== "DRIVING") { await page.waitForTimeout(60); s = await state(); }
  await page.waitForTimeout(300);
  const drive = await state();
  const reach = await page.evaluate(() => window.__WORLD_DEBUG__.playerAnimation()?.seatError ?? null);
  // Seated, from the driver's side (door closed: through the window).
  await page.evaluate(([p, t]) => window.__WORLD_DEBUG__.setCameraOverride(p, t), [[x + lx * 2.6, 1.35, z + lz * 2.6], [x, 0.9, z]]);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(outDir, `seat-${id}-side.jpg`), type: "jpeg", quality: 78 });
  // Chase camera (game rig).
  await page.evaluate(() => window.__WORLD_DEBUG__.setCameraOverride(null));
  await page.keyboard.down("KeyW"); await page.waitForTimeout(900);
  await page.keyboard.down("KeyA"); await page.waitForTimeout(500);
  const vis = await page.evaluate((vid) => window.__WORLD_DEBUG__.visibility(["player", `vehicle:${vid}`]), id);
  await page.screenshot({ path: join(outDir, `seat-${id}-chase.jpg`), type: "jpeg", quality: 78 });
  await page.keyboard.up("KeyA"); await page.keyboard.up("KeyW");
  // Hood camera (V: chase → far → hood → chase). The lens is measured per
  // model; this frame shows whether it is above the bonnet or in the body.
  await page.keyboard.press("KeyV"); await page.waitForTimeout(250);
  await page.keyboard.press("KeyV"); await page.waitForTimeout(450);
  const hoodState = await state();
  await page.screenshot({ path: join(outDir, `seat-${id}-hood.jpg`), type: "jpeg", quality: 78 });
  const hood = { mode: hoodState.camera.mode, lens: hoodState.camera.position, vehicle: [+hoodState.vehicle.x.toFixed(2), +hoodState.vehicle.z.toFixed(2), +hoodState.vehicle.heading.toFixed(3)] };
  await page.keyboard.press("KeyV"); await page.waitForTimeout(300);
  // Stop and get out.
  // Get out while still rolling: the game brakes to a stop, then exits (GTA-style).
  await page.keyboard.press("KeyE");
  const t1 = Date.now();
  const exitTrace = [];
  while (Date.now() - t1 < 8000) {
    const st = await state();
    exitTrace.push([Date.now() - t1, st.lifecycle?.phase, +st.vehicle.speed.toFixed(2), st.lifecycle?.exitPending, st.lifecycle?.exitBlocked]);
    if (st.lifecycle?.phase === "ON_FOOT") break;
    await page.waitForTimeout(120);
  }
  const exitMs = Date.now() - t1;
  await page.waitForTimeout(600);
  const after = await page.evaluate((vid) => window.__WORLD_DEBUG__.visibility(["player", `vehicle:${vid}`]), id);
  const exitState = await state();
  const blockers = await page.evaluate(() => window.__WORLD_DEBUG__.cameraBlockers());
  await page.screenshot({ path: join(outDir, `seat-${id}-exited.jpg`), type: "jpeg", quality: 78 });
  const r = {
    id, phaseWhenShot: drive.lifecycle?.phase, seat: drive.lifecycle?.seat, reach,
    driving: { player: vis.player && { visible: vis.player.visible, onScreen: vis.player.onScreen, center: vis.player.center }, vehicle: vis[`vehicle:${id}`] && { onScreen: vis[`vehicle:${id}`].onScreen, center: vis[`vehicle:${id}`].center, cameraInside: vis[`vehicle:${id}`].cameraInside } },
    hood,
    exitMs, exitTrace: exitMs > 3000 ? exitTrace : undefined,
    exitCamera: { blockers, mode: exitState.camera.mode, yaw: +exitState.camera.yaw.toFixed(2), position: exitState.camera.position, player: [+exitState.player.x.toFixed(2), +exitState.player.z.toFixed(2)], vehicle: [+exitState.vehicle.x.toFixed(2), +exitState.vehicle.z.toFixed(2)] },
    exited: { player: after.player && { visible: after.player.visible, onScreen: after.player.onScreen, cameraInside: after.player.cameraInside, distance: after.player.distance }, vehicle: after[`vehicle:${id}`] && { visible: after[`vehicle:${id}`].visible, onScreen: after[`vehicle:${id}`].onScreen } },
  };
  results.push(r);
  console.log(JSON.stringify(r));
}
writeFileSync(join(outDir, "seats.json"), JSON.stringify({ when: new Date().toISOString(), quality: process.env.QUALITY || "auto", errors, results }, null, 2));
console.log("errors", errors.length, errors.slice(0, 3));
await browser.close();
