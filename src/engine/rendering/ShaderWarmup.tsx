"use client";

import { useLayoutEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { performanceRuntime } from "@/engine/performance/DynamicResolution";
import { compileSafely } from "./compileSafely";
import { surfaceTexturesSettled } from "@/engine/materials/materialLibrary";
import { useAppStore } from "@/state/useAppStore";

/**
 * Compiles every material program in the scene *before* the first
 * gameplay frame.
 *
 * Measured problem (docs/testing/PERFORMANCE_REPORT.md): on an Intel UHD
 * 620 (ANGLE / D3D11) the first frames blocked the main thread for
 * 10–20 s while ~70 programs compiled and linked synchronously, which also
 * tripped the automatic quality fallback.
 *
 * Fix: this component is mounted after the world, so by the time its
 * effect runs every sibling has committed its objects, lights, fog and
 * the first IBL bake (WorldEnvironment bakes in an effect for this
 * reason). We stop the render loop, run renderer.compileAsync, which uses
 * KHR_parallel_shader_compile so the page stays responsive, then resume.
 *
 * Startup profile (v3): the frame loop used to be paused from a passive
 * effect, which can run after R3F has already rendered one full frame,
 * so that frame compiled every program and uploaded every texture
 * synchronously (3.7 s long task). The pause is now a layout effect.
 * Textures decode off-thread and are pre-uploaded in small batches
 * (renderer.initTexture), yielding to the browser between batches, while
 * the driver compiles the programs in parallel (v5: the two phases used
 * to run one after the other).
 *
 * Programs are keyed on the output target: with post-processing enabled,
 * the scene renders into a linear HalfFloat buffer, not the sRGB canvas,
 * so we compile against an identical offscreen target. Otherwise every
 * program would compile a second time on the composer's first frame.
 */
export function ShaderWarmup({ offscreenHalfFloat }: { offscreenHalfFloat: boolean }) {
  const { gl, scene, camera, setFrameloop, get } = useThree();

  useLayoutEffect(() => {
    let cancelled = false;
    performanceRuntime.shadersReady = false;
    useAppStore.getState().setWarmingUp(true);
    setFrameloop("never");
    // R3F renders while `internal.frames > 0` even with frameloop "never",
    // and committing the world just invalidated (frames = 1): without this
    // the next animation frame renders everything synchronously.
    const holdFrames = () => { get().internal.frames = 0; };
    holdFrames();
    const t0 = performance.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (cancelled) return;
      performanceRuntime.shaderWarmupMs = Math.round(performance.now() - t0);
      performanceRuntime.shadersReady = true;
      useAppStore.getState().setWarmingUp(false);
      setFrameloop("always");
    };
    const yieldToBrowser = () => new Promise<void>((r) => window.setTimeout(r, 0));

    async function warm() {
      // 1. Programs first. compileAsync issues every compile/link at once
      // and, with KHR_parallel_shader_compile, the driver builds them on
      // its own threads, so the texture uploads below overlap with the
      // compile instead of running before it (v5 startup profile: 2.0 s of
      // uploads followed by 3.5 s of compiling on UHD 620). Program keys
      // depend on which maps a material has, not on their pixels, so
      // compiling before the uploads produces the same programs.
      holdFrames();
      const previous = gl.getRenderTarget();
      const target = offscreenHalfFloat ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null;
      if (target) gl.setRenderTarget(target);
      // Programs are keyed on the target the composer renders into.
      const pending = compileSafely(gl, scene, camera).promise;
      // compileAsync captures the target synchronously while it creates programs.
      gl.setRenderTarget(previous);
      performanceRuntime.compileIssuedMs = Math.round(performance.now() - t0);
      // 2. Textures: decoded off-thread, then uploaded a few per task.
      await Promise.race([surfaceTexturesSettled(), new Promise((r) => window.setTimeout(r, 8000))]);
      const textures = new Set<THREE.Texture>();
      scene.traverse((o) => {
        const mats = (o as THREE.Mesh).material;
        for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
          for (const v of Object.values(m as unknown as Record<string, unknown>)) {
            if (v instanceof THREE.Texture && v.image && !(v instanceof THREE.VideoTexture)) textures.add(v);
          }
        }
      });
      const list = [...textures];
      performanceRuntime.warmupTextures = list.length;
      for (let i = 0; i < list.length; i += 4) {
        if (cancelled) return;
        for (const t of list.slice(i, i + 4)) gl.initTexture(t);
        holdFrames();
        await yieldToBrowser();
      }
      const t1 = performance.now();
      performanceRuntime.textureUploadMs = Math.round(t1 - t0);
      // 3. Wait for whatever is still compiling.
      await pending;
      holdFrames();
      target?.dispose();
      finish();
    }
    void warm();
    // Safety net: never leave the world frozen if a driver never reports
    // completion (remaining programs then compile on first use instead).
    const safety = window.setTimeout(finish, 25000);
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
      useAppStore.getState().setWarmingUp(false);
      setFrameloop("always");
    };
  }, [gl, scene, camera, setFrameloop, get, offscreenHalfFloat]);

  return null;
}
