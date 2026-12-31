"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useAppStore } from "@/state/useAppStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import type { QualityLevel } from "@/config/quality";

export const performanceRuntime = { fps: 60, frameMs: 16.7, renderScale: 1, autoDowngrades: 0, shadersReady: true, shaderWarmupMs: 0, warmupTextures: 0, textureUploadMs: 0 };

const ORDER: QualityLevel[] = ["LOW", "MEDIUM", "HIGH", "ULTRA"];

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
 * frame-time target (60 FPS desktop, 30 FPS on LOW/mobile), and — when the
 * preset was auto-selected — steps the preset down once if even the
 * minimum render scale cannot reach ~22 FPS for several seconds.
 */
export function DynamicResolution({ baseDpr, minScale, level }: { baseDpr: number; minScale: number; level: QualityLevel }) {
  const setDpr = useThree((s) => s.setDpr);
  const ema = useRef(16.7);
  const scale = useRef(1);
  const clock = useRef(0);
  const slowFor = useRef(0);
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
    // Automatic preset fallback (never overrides a manual choice).
    const app = useAppStore.getState();
    if (!app.qualityOverridden && scale.current <= minScale + 1e-3 && ema.current > 45) {
      slowFor.current += 0.75;
      if (slowFor.current > 6 && level !== "LOW") {
        slowFor.current = 0;
        performanceRuntime.autoDowngrades++;
        app.setQualityLevel(ORDER[ORDER.indexOf(level) - 1], false);
      }
    } else {
      slowFor.current = 0;
    }
  });
  return null;
}
