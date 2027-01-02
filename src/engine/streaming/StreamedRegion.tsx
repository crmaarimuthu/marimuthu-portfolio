"use client";

import { Suspense, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RegionStreamer } from "./streaming";
import { playerAgent } from "@/world/city/cityAgents";
import { performanceRuntime } from "@/engine/performance/DynamicResolution";
import { compileSafely } from "@/engine/rendering/compileSafely";

/** Read-only streaming stats for the debug bridge and the browser checks. */
export const streamingRuntime = {
  active: [] as string[],
  loads: 0,
  unloads: 0,
  lastCompileMs: 0,
  /** Set by Experience: compile against a HalfFloat target when post-processing runs. */
  halfFloat: false,
};

/**
 * Mounts `children` only while the player is near (RegionStreamer
 * hysteresis), in its own Suspense boundary so its downloads never stall
 * the rest of the world. Newly mounted content stays hidden until its
 * shader programs have compiled (compileAsync against the main scene), so
 * streaming in a district does not hitch the frame.
 *
 * `afterReady` regions also wait for the startup warm-up, which keeps
 * them out of time-to-playable.
 */
export function StreamedRegion({ id, x, z, loadRadius, unloadRadius, afterReady = false, children }: {
  id: string;
  x: number;
  z: number;
  loadRadius: number;
  unloadRadius?: number;
  afterReady?: boolean;
  children: ReactNode;
}) {
  const streamer = useMemo(() => new RegionStreamer([{ id, x, z, loadRadius, unloadRadius: unloadRadius ?? loadRadius * 1.3 + 5 }]), [id, x, z, loadRadius, unloadRadius]);
  const [active, setActive] = useState(false);
  const timer = useRef(1);
  useFrame((_, dt) => {
    timer.current += dt;
    if (timer.current < 0.25) return;
    timer.current = 0;
    if (afterReady && !performanceRuntime.shadersReady) return;
    const p = playerAgent();
    const change = streamer.update(p.x, p.z);
    if (change.loaded.length) {
      streamingRuntime.loads++;
      streamingRuntime.active = [...streamingRuntime.active.filter((a) => a !== id), id];
      setActive(true);
    } else if (change.unloaded.length) {
      streamingRuntime.unloads++;
      streamingRuntime.active = streamingRuntime.active.filter((a) => a !== id);
      setActive(false);
    }
  });
  if (!active) return null;
  return (
    <Suspense fallback={null}>
      <CompileGate>{children}</CompileGate>
    </Suspense>
  );
}

function CompileGate({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const { gl, camera, scene } = useThree();
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const t0 = performance.now();
    let cancelled = false;
    const previous = gl.getRenderTarget();
    const target = streamingRuntime.halfFloat ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null;
    if (target) gl.setRenderTarget(target);
    // compile() walks visible objects only, so hide the group after the
    // synchronous part of the call has collected its materials.
    performanceRuntime.compiling++;
    // Not gl.compileAsync: its poll throws if the region unmounts mid-compile.
    const pending = compileSafely(gl, g, camera, scene);
    gl.setRenderTarget(previous);
    g.visible = false;
    void pending.promise.finally(() => {
      performanceRuntime.compiling = Math.max(0, performanceRuntime.compiling - 1);
      target?.dispose();
      if (cancelled) return;
      streamingRuntime.lastCompileMs = Math.round(performance.now() - t0);
      g.visible = true;
    });
    return () => {
      cancelled = true;
      pending.cancel();
    };
  }, [gl, camera, scene]);
  return <group ref={group}>{children}</group>;
}
