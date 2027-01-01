import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { buildMocapClip, type MocapFile } from "./mocapClips";

const file = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "public/models/people/mocap/cmu-locomotion.json"), "utf8"),
) as MocapFile & { licence: string; source: string };

const PREFIX = "rp_nathan_animated_003_walking_";

describe("shipped CMU mocap clips", () => {
  it("records the source and the CMU licence terms", () => {
    expect(file.source).toMatch(/mocap\.cs\.cmu\.edu/);
    expect(file.licence).toMatch(/commercial/);
  });

  it("has run, jump, crouch idle and crouch walk with consistent track lengths", () => {
    for (const name of ["run", "jump", "crouchIdle", "crouchWalk"]) {
      const c = file.clips[name];
      expect(c, name).toBeDefined();
      expect(c.frames).toBeGreaterThan(20);
      expect(c.duration).toBeCloseTo((c.frames - 1) / file.fps, 3);
      expect(c.hip.length).toBe(c.frames * 3);
      for (const [joint, q] of Object.entries(c.q)) expect(q.length, `${name}.${joint}`).toBe(c.frames * 4);
      expect(Object.keys(c.q)).toEqual(expect.arrayContaining(["hip", "spine_01", "upperleg_l", "lowerleg_r", "upperarm_l", "head"]));
    }
  });

  it("stores unit quaternions", () => {
    const q = file.clips.run.q.upperleg_l;
    for (let i = 0; i < q.length; i += 4) {
      expect(Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3])).toBeCloseTo(1, 3);
    }
  });

  it("loops close: the last frame equals the first", () => {
    for (const name of ["run", "crouchWalk", "crouchIdle"]) {
      const c = file.clips[name];
      for (const q of Object.values(c.q)) {
        const n = q.length;
        expect(q.slice(n - 4)).toEqual(q.slice(0, 4));
      }
    }
  });

  it("is in place: loops end where they started (no root travel)", () => {
    const c = file.clips.run;
    const h = c.hip;
    expect(Math.abs(h[h.length - 3] - h[0])).toBeLessThan(1e-6);
    expect(Math.abs(h[h.length - 1] - h[2])).toBeLessThan(1e-6);
    for (let i = 0; i < h.length; i += 3) expect(Math.hypot(h[i], h[i + 2])).toBeLessThan(0.25);
  });

  it("captures plausible speeds and a jump with take-off before landing", () => {
    expect(file.clips.run.speed).toBeGreaterThan(2);
    expect(file.clips.run.speed).toBeLessThan(5);
    expect(file.clips.crouchWalk.speed).toBeGreaterThan(0.3);
    const j = file.clips.jump;
    expect(j.takeoff).toBeGreaterThan(0.1);
    expect(j.land).toBeGreaterThan(j.takeoff!);
    expect(j.duration).toBeGreaterThan(j.land!);
  });

  it("crouch clips keep the hips lower than standing (0.956 m rest)", () => {
    const y = file.clips.crouchIdle.hip.filter((_, i) => i % 3 === 1);
    expect(Math.max(...y)).toBeLessThan(0.93);
  });
});

describe("buildMocapClip", () => {
  it("names tracks with the rig prefix and scales the hips", () => {
    const data = file.clips.run;
    const clip = buildMocapClip(data, file.fps, PREFIX, 0.9);
    expect(clip.duration).toBeCloseTo(data.duration, 6);
    const names = clip.tracks.map((t) => t.name);
    expect(names).toContain(`${PREFIX}upperleg_l.quaternion`);
    expect(names).toContain(`${PREFIX}hip.position`);
    const hip = clip.tracks.find((t) => t.name.endsWith("hip.position"))! as THREE.VectorKeyframeTrack;
    expect(hip.values[1]).toBeCloseTo(data.hip[1] * 0.9, 4);
    expect(clip.validate()).toBe(true);
  });

  it("skips malformed tracks instead of throwing", () => {
    const clip = buildMocapClip({ name: "x", duration: 1, frames: 2, q: { a: [0, 0, 0, 1], b: [0, 0, 0, 1, 0, 0, 0, 1] }, hip: [1, 2] }, 1, "p_");
    expect(clip.tracks.map((t) => t.name)).toEqual(["p_b.quaternion"]);
  });
});
