"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import type { QualityLevel } from "@/config/quality";
import { QualityGovernor, contextRenderer, governorCeiling } from "./qualityGovernor";

export const performanceRuntime = {
  fps: 60, frameMs: 16.7, renderScale: 1, autoDowngrades: 0, autoUpgrades: 0, qualityCeiling: "" as QualityLevel | "",
  shadersReady: true, shaderWarmupMs: 0, warmupTextures: 0, textureUploadMs: 0, compileIssuedMs: 0,
  /** Streamed regions currently compiling (set by StreamedRegion); holds the governor. */
  compiling: 0,
};

/**
 * Pure controller (unit-tested): returns the next render scale given the
 * smoothed frame time. Steps down quickly when slow, up slowly when fast,
 * with a dead band so it never oscillates.
 */
export function nextRenderScale(scale: number, frameMs: number, targetMs: number, minScale: number): number {
  if (!Number.isFinite(frameMs) || frameMs <= 0) return scale;
  if (frameMs > targetMs * 1.18) return Math.max(minScale, +(scale - 0.08).toFixed(2));
  if (frameMs < targetMs * 0.78) return Math.min(1, +(scale + 0.04).toFixed(2));
  return scale;
}

/**
 * Dynamic resolution: scales the drawing-buffer pixel ratio to hold the
 * frame-time target (60 FPS desktop, 30 FPS on LOW/mobile). When the preset
 * was auto-selected, a QualityGovernor also steps the whole preset down
 * (minimum scale still under ~22 FPS) or up (sustained headroom at native
 * resolution), with hysteresis; a manual choice is never overridden.
 */
export function DynamicResolution({ baseDpr, minScale, level }: { baseDpr: number; minScale: number; level: QualityLevel }) {
  const setDpr = useThree((s) => s.setDpr);
  const gl = useThree((s) => s.gl);
  const ema = useRef(16.7);
  const scale = useRef(1);
  const clock = useRef(0);
  const governor = useRef<QualityGovernor | null>(null);
  const warmup = useRef(0);

  useFrame((_, dt) => {
    if (dt <= 0 || dt > 0.5) return;
    if (!performanceRuntime.shadersReady) { warmup.current = 0; return; }
    warmup.current += dt;
    const ms = dt * 1000;
    ema.current += (ms - ema.current) * 0.08;
    performanceRuntime.frameMs = ema.current;
    performanceRuntime.fps = 1000 / ema.current;
    if (warmup.current < 5) return; // texture upload / late shader variants (shadow, depth) spikes
    clock.current += dt;
    if (clock.current < 0.75) return;
    clock.current = 0;
    const enabled = useSettingsStore.getState().graphics.dynamicResolution;
    const target = level === "LOW" ? 1000 / 30 : 1000 / 58;
    const next = enabled ? nextRenderScale(scale.current, ema.current, target, minScale) : 1;
    if (next !== scale.current) {
      scale.current = next;
      performanceRuntime.renderScale = next;
      setDpr(Math.max(0.5, baseDpr * next));
    }
    // Adaptive preset (never overrides a manual choice).
    const app = useAppStore.getState();
    if (app.qualityOverridden) { governor.current = null; return; }
    if (!governor.current) {
      governor.current = new QualityGovernor(level, governorCeiling(level, contextRenderer(gl.getContext())));
      performanceRuntime.qualityCeiling = governor.current.ceiling;
    }
    const g = governor.current;
    g.sync(level);
    const nextLevel = g.update({
      dt: 0.75, frameMs: ema.current, renderScale: scale.current, minScale, targetMs: target,
      held: performanceRuntime.compiling > 0,
    });
    performanceRuntime.autoDowngrades = g.downgrades;
    performanceRuntime.autoUpgrades = g.upgrades;
    performanceRuntime.qualityCeiling = g.ceiling;
    if (nextLevel) app.setQualityLevel(nextLevel, false);
  });
  return null;
}
