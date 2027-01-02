/**
 * Vehicles on the terrain past the flat city plateau (east edge hills,
 * beach). Drives the player's car there with the debug bridge and records
 * the body height against the ground and the occluder of the chase view.
 *
 * Usage: BASE_URL=http://127.0.0.1:3000 node tools/world-ground-check.mjs [label]
 * Output: docs/testing/screenshots/<label>/ground-*.jpg + ground.json
 */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const label = process.argv[2] || "ground";
const outDir = join("docs", "testing", "screenshots", label);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--use-angle=default"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e?.message || e)));
await page.goto(base + "/city", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__WORLD_DEBUG__?.state?.().performance?.shadersReady === true, null, { timeout: 150000 });
await page.evaluate(() => { window.__WORLD_DEBUG__.setTimeOfDay(12.5); window.__WORLD_DEBUG__.setWeather("clear"); });
await page.locator("canvas").first().focus();
await page.evaluate(() => window.__WORLD_DEBUG__.teleport(10.5, -9, Math.PI / 2));
await page.waitForTimeout(1500);
await page.keyboard.press("KeyE");
await page.waitForFunction(() => window.__WORLD_DEBUG__.state().lifecycle?.phase === "DRIVING", null, { timeout: 10000 });
const SPOTS = [
  ["plateau", 30, 2, Math.PI / 2],
  ["east-edge", 156, 20, 0],
  ["east-edge-across", 156, -30, Math.PI / 2],
  ["beach", -60, 116, Math.PI / 2],
  ["beach-downhill", -40, 114, 0],
];
const results = [];
for (const [name, x, z, h] of SPOTS) {
  await page.evaluate(([a, b, hh]) => window.__WORLD_DEBUG__.placeDrivenVehicle(a, b, hh), [x, z, h]);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => {
    const d = window.__WORLD_DEBUG__;
    const s = d.state();
    const v = d.visibility([`vehicle:${s.vehicle.drivingId}`, "player"]);
    return { vehicle: { x: s.vehicle.x, z: s.vehicle.z, y: s.vehicle.y }, body: v[`vehicle:${s.vehicle.drivingId}`], player: v.player };
  });
  await page.screenshot({ path: join(outDir, `ground-${name}.jpg`), type: "jpeg", quality: 78 });
  const out = { name, at: [x, z], groundY: r.vehicle.y, bodyCenterY: r.body?.center?.[1], bodyBottomY: r.body ? +(r.body.center[1] - r.body.size[1] / 2).toFixed(3) : null,
    vehicleOccluder: r.body?.occluder ?? null, onScreen: r.body?.onScreen, driverVisible: r.player?.visible, driverCenterY: r.player?.center?.[1] };
  results.push(out);
  console.log(JSON.stringify(out));
}
writeFileSync(join(outDir, "ground.json"), JSON.stringify({ when: new Date().toISOString(), errors, results }, null, 2));
console.log("errors", errors.length);
await browser.close();
