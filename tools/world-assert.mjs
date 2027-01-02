#!/usr/bin/env node
/**
 * Pass/fail browser regression checks over a world-capture run.
 *
 *   node tools/world-capture.mjs upgraded && node tools/world-assert.mjs upgraded
 *
 * Exits 1 if any check fails. The checks run against the real production
 * build in Chrome (see world-capture.mjs), not mocks:
 *  - W/A/S/D move the player in the camera-relative direction (yaw 0:
 *    W → +Z, S → −Z, D → screen-right = −X, A → +X)
 *  - steering right turns the car right (heading toward its right side),
 *    left turns it left; the handbrake brings it to a stop
 *  - Esc pauses (menu visible, no movement), Esc resumes; M opens the map,
 *    a click sets a waypoint, M closes it
 *  - no console errors; shaders finished compiling
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const label = process.argv[2] || "upgraded";
const r = JSON.parse(readFileSync(join("docs", "testing", "screenshots", label, "metrics.json"), "utf8"));
const results = [];
const skipped = [];
const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail });

const move = (k) => {
  const s = r.scenarios[k];
  if (!s?.before?.player || !s?.after?.player) return null;
  return { dx: s.after.player.x - s.before.player.x, dz: s.after.player.z - s.before.player.z, yaw: s.before.camera.yaw };
};
// Expected world direction for a screen-space input at camera yaw h:
// forward = (sin h, cos h), right = (−cos h, sin h).
const expected = { KeyW: [0, 1], KeyS: [0, -1], KeyD: [1, 0], KeyA: [-1, 0] };
for (const [key, [mx, my]] of Object.entries(expected)) {
  const m = move(key);
  if (!m) { check(`${key} moves player`, false, "no debug state"); continue; }
  const h = m.yaw;
  const ex = mx * -Math.cos(h) + my * Math.sin(h);
  const ez = mx * Math.sin(h) + my * Math.cos(h);
  const len = Math.hypot(m.dx, m.dz);
  const dot = len > 0 ? (m.dx * ex + m.dz * ez) / len : 0;
  check(`${key} moves player camera-relative`, len > 0.5 && dot > 0.95, `moved ${len.toFixed(2)} m, alignment ${dot.toFixed(3)}`);
}

const v = r.scenarios.vehicle;
if (v?.vBefore?.vehicle && v.vAfterRight?.vehicle && v.vAfterLeft?.vehicle) {
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  // Heading decreases when turning right (right = (−cos h, sin h)).
  const dRight = wrap(v.vAfterRight.vehicle.heading - v.vBefore.vehicle.heading);
  const dLeft = wrap(v.vAfterLeft.vehicle.heading - v.vAfterRight.vehicle.heading);
  check("vehicle entered", r.scenarios.vehicleEntered && v.vBefore.vehicle.drivingId, v.vBefore.vehicle.drivingId);
  check("steer right turns right", dRight < -0.1, `Δheading ${dRight.toFixed(3)} rad`);
  check("steer left turns left", dLeft > 0.1, `Δheading ${dLeft.toFixed(3)} rad`);
  check("handbrake stops the car", Math.abs(v.afterHandbrake.vehicle.speed) < 1, `speed ${v.afterHandbrake.vehicle.speed.toFixed(2)} m/s${v.handbrakeStopMs ? ` after ${v.handbrakeStopMs} ms` : ""}`);
} else {
  check("vehicle scenario ran", false, "missing vehicle states");
}

const hud = r.scenarios.hud;
if (hud) {
  check("Esc pauses", hud.pausedAfterEsc && hud.pauseMenuVisible, JSON.stringify({ paused: hud.pausedAfterEsc, menu: hud.pauseMenuVisible }));
  check("no movement while paused", hud.movedWhilePaused < 0.05, `${hud.movedWhilePaused.toFixed(3)} m`);
  check("Esc resumes", hud.pausedAfterSecondEsc === false, String(hud.pausedAfterSecondEsc));
  check("M opens map and click sets waypoint", hud.mapOpen && hud.waypoint, JSON.stringify(hud.waypoint));
  check("M closes map", hud.mapClosed, String(hud.mapClosed));
} else {
  check("HUD scenario ran", false, "missing");
}

const horn = r.scenarios?.horn;
if (horn) {
  check("H sounds the horn while driving", horn.hornsAfter > horn.hornsBefore, `audio horns ${horn.hornsBefore} -> ${horn.hornsAfter}`);
  check("a horn startles nearby pedestrians", horn.startlesAfter > horn.startlesBefore && horn.alarmedDuring > 0, `startles ${horn.startlesBefore} -> ${horn.startlesAfter}, alarmed ${horn.alarmedDuring}`);
}
const sys = r.scenarios?.systems;
if (sys) {
  check("audio starts after a user gesture", sys.audio?.state === "running", `state ${sys.audio?.state}, master ${sys.audio?.master}`);
  check("traffic is moving", sys.trafficCars > 0 && sys.trafficMeanSpeed > 0.5, `${sys.trafficCars} cars, mean ${sys.trafficMeanSpeed?.toFixed(2)} m/s over 3 s [${sys.trafficSpeedSamples ?? ""}]`);
  check("interior streams in near the house", sys.streamedNearHome.includes("interior:riverside-home"), `active [${sys.streamedNearHome}] loads ${sys.streamLoads}`);
  check("interior streams out when leaving", !sys.streamedAfterLeaving.includes("interior:riverside-home"), `active [${sys.streamedAfterLeaving}]`);
  if (sys.interiorParts) {
    check("interior shell and furniture mounted (floor, walls, ceiling, furniture, lamps)", Object.values(sys.interiorParts).every(Boolean), JSON.stringify(sys.interiorParts));
    check("interior shell streams as its own region", sys.streamedNearHome.includes("interior-shell:riverside-home"), `active [${sys.streamedNearHome}]`);
  }
  check("realistic licensed car models in the scene", sys.realisticCars > 0, `${sys.realisticCars} LOD cars`);
  check("PCSS shadow patch installed", sys.rendering?.pcss === true, String(sys.rendering?.pcss));
  if (r.finalPerformance && sys.rendering?.particles) {
    // LOW has a particle budget of 0, so the check says nothing there: report it as skipped.
    if (r.finalPerformance.quality === "LOW") skipped.push({ name: "GPU particles alive (MEDIUM+)", detail: "quality LOW has no particle budget" });
    else check("GPU particles alive (MEDIUM+)", sys.rendering.particles.alive > 0, JSON.stringify(sys.rendering.particles));
  }
} else {
  check("systems scenario ran", false, "missing");
}

if (sys?.vehicleModels) {
  // Every vehicle type is a realistic licensed model (no Kenney low-poly left).
  const expected = ["concept", "delivery", "motorcycle", "police", "suv", "taxi", "truck", "van", "sedan"];
  const missing = expected.filter((m) => !sys.vehicleModels.includes(m));
  check("all vehicle types use realistic models", missing.length === 0, `mounted [${sys.vehicleModels}]${missing.length ? `, missing [${missing}]` : ""}`);
}

const anim = r.scenarios?.animation;
if (anim) {
  const w = (name, clip) => anim.samples[name]?.weights?.[clip] ?? 0;
  check("mocap clips loaded", anim.samples.idle?.mocap === true, JSON.stringify(anim.samples.idle?.weights ?? null));
  check("idle clip at rest", w("idle", "idle") > 0.8, `idle ${w("idle", "idle")}`);
  check("run mocap drives running", w("run", "run") > 0.8, `run ${w("run", "run")} at ${anim.samples.run?.speed} m/s`);
  check("crouch idle mocap when crouched", w("crouchIdle", "crouchIdle") > 0.8, `crouchIdle ${w("crouchIdle", "crouchIdle")}`);
  check("crouch walk mocap when crouch-walking", w("crouchWalk", "crouchWalk") > 0.8, `crouchWalk ${w("crouchWalk", "crouchWalk")} at ${anim.samples.crouchWalk?.speed} m/s`);
  check("jump mocap through the flight", anim.jumpMaxWeight > 0.8 && anim.jumpPhases.includes("air") && anim.jumpPhases.includes("landed"),
    `max weight ${anim.jumpMaxWeight}, phases [${anim.jumpPhases}]`);
} else {
  check("animation scenario ran", false, "missing");
}
if (r.settled && (r.finalPerformance?.quality === "LOW")) {
  check("LOW sustains 30+ FPS once settled", r.settled.fps >= 30, `${r.settled.fps} FPS over ${r.settled.frames} frames, p95 ${r.settled.frameP95Ms} ms`);
}
const lc = r.scenarios?.lifecycle;
if (lc) {
  const p = (k) => lc[k]?.player;
  check("driver visible and on screen when seated", p("seated")?.visible && p("seated")?.onScreen && !p("seated")?.cameraInside, JSON.stringify(p("seated") && { visible: p("seated").visible, onScreen: p("seated").onScreen, inside: p("seated").cameraInside }));
  check("driver visible and on screen while driving", p("driving")?.visible && p("driving")?.onScreen && !p("driving")?.cameraInside, JSON.stringify(p("driving") && { visible: p("driving").visible, onScreen: p("driving").onScreen, inside: p("driving").cameraInside }));
  check("camera outside the driven vehicle", lc.driving?.["vehicle:my-car"] && !lc.driving["vehicle:my-car"].cameraInside && lc.driving["vehicle:my-car"].onScreen, JSON.stringify(lc.driving?.["vehicle:my-car"] && { onScreen: lc.driving["vehicle:my-car"].onScreen, inside: lc.driving["vehicle:my-car"].cameraInside }));
  const worst = lc.reach ? Math.max(lc.reach.handL, lc.reach.handR, lc.reach.footL, lc.reach.footR) : null;
  check("seated hands and feet reach their targets (< 6 cm)", worst !== null && worst < 0.06, JSON.stringify(lc.reach));
  check("exit runs EXITING then ON_FOOT", lc.phasesSeen.includes("EXITING") && lc.phasesSeen.at(-1) === "ON_FOOT", lc.phasesSeen.join(" > "));
  check("player on screen after getting out, camera not inside", p("exited")?.visible && p("exited")?.onScreen && !p("exited")?.cameraInside && p("exited")?.distance > 1.5, JSON.stringify(p("exited") && { visible: p("exited").visible, onScreen: p("exited").onScreen, inside: p("exited").cameraInside, distance: p("exited").distance }));
  check("lifecycle counted one entry and one exit", lc.counts?.entries >= 1 && lc.counts?.exits >= 1, JSON.stringify(lc.counts && { entries: lc.counts.entries, exits: lc.counts.exits }));
} else {
  check("lifecycle scenario ran", false, "missing");
}
const tg = r.scenarios?.tailgate;
if (tg?.ran) {
  check("E at a long truck's tailgate gets in (reach to the body)", tg.drivingId === "street-delivery", JSON.stringify({ centreDistance: tg.centreDistance, drivingId: tg.drivingId, phase: tg.phase }));
  check("the walk to the door goes round the body, not through it", tg.sawApproach && tg.minGap !== null && tg.minGap > 0.1, JSON.stringify({ minGap: tg.minGap }));
  check("and gets out again", tg.exitedPhase === "ON_FOOT", String(tg.exitedPhase));
} else {
  check("tailgate scenario ran", false, "missing (needs vehiclePose in the debug bridge)");
}
const ce = r.scenarios?.cityEdge;
if (ce?.ran) {
  check("the city edge stops a truck driven into it (no phantom speed)", Math.abs(ce.pushingSpeed) < 1.2 && Math.abs(ce.restSpeed) < 0.4, JSON.stringify({ pushingSpeed: ce.pushingSpeed, restSpeed: ce.restSpeed }));
  check("the truck's whole body stays inside the city edge", ce.noseX >= -158.01, JSON.stringify({ centreX: ce.centreX, noseX: ce.noseX }));
  check("E gets the driver out at the city edge", ce.exitedPhase === "ON_FOOT", JSON.stringify({ phase: ce.exitedPhase, exitBlocked: ce.exitBlocked }));
} else {
  check("city edge scenario ran", false, "missing");
}
if (r.portfolio) check("portfolio page has no console errors", r.portfolio.errors === 0, `${r.portfolio.errors} errors ${(r.portfolio.sample ?? []).join(" | ").slice(0, 200)}`);
check("no console errors", (r.consoleErrors ?? []).length === 0, (r.consoleErrors ?? []).slice(0, 3).join(" | "));
// G24: a GPU with a measured ceiling caps the adaptive governor (UHD 620 stepped up to MEDIUM).
if (r.quality === "auto" && /intel.*(hd|uhd) graphics/i.test(r.gpu ?? "")) {
  check("the quality governor stays at LOW on a pre-Xe Intel GPU", r.finalPerformance?.qualityCeiling === "LOW" && (r.finalPerformance?.autoUpgrades ?? 0) === 0,
    JSON.stringify({ ceiling: r.finalPerformance?.qualityCeiling, upgrades: r.finalPerformance?.autoUpgrades }));
}
check("shaders compiled before play", r.finalPerformance?.shadersReady === true, `warm-up ${r.finalPerformance?.shaderWarmupMs} ms`);

for (const x of results) console.log(`${x.ok ? "PASS" : "FAIL"}  ${x.name}  (${x.detail})`);
for (const x of skipped) console.log(`SKIP  ${x.name}  (${x.detail})`);
const failed = results.filter((x) => !x.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed${skipped.length ? `, ${skipped.length} skipped` : ""} for "${label}" (${r.quality}, ${r.gpu}).`);
process.exit(failed ? 1 : 0);
