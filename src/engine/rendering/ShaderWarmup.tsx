"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { performanceRuntime } from "@/engine/performance/DynamicResolution";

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
 * Programs are keyed on the output target: with post-processing enabled,
 * the scene renders into a linear HalfFloat buffer, not the sRGB canvas,
 * so we compile against an identical offscreen target. Otherwise every
 * program would compile a second time on the composer's first frame.
 */
export function ShaderWarmup({ offscreenHalfFloat }: { offscreenHalfFloat: boolean }) {
  const { gl, scene, camera, setFrameloop } = useThree();

  useEffect(() => {
    let cancelled = false;
    performanceRuntime.shadersReady = false;
    setFrameloop("never");
    const t0 = performance.now();
    const previous = gl.getRenderTarget();
    const target = offscreenHalfFloat ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null;
    if (target) gl.setRenderTarget(target);
    const pending = gl.compileAsync(scene, camera);
    // compileAsync captures the target synchronously while it creates programs.
    gl.setRenderTarget(previous);
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      target?.dispose();
      if (cancelled) return;
      performanceRuntime.shaderWarmupMs = Math.round(performance.now() - t0);
      performanceRuntime.shadersReady = true;
      setFrameloop("always");
    };
    pending.catch(() => undefined).finally(finish);
    // Safety net: never leave the world frozen if a driver never reports
    // completion (remaining programs then compile on first use instead).
    const safety = window.setTimeout(finish, 25000);
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
      setFrameloop("always");
    };
  }, [gl, scene, camera, setFrameloop, offscreenHalfFloat]);

  return null;
}
