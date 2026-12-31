"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { detectCapability, type CapabilityResult } from "@/engine/core/capability";
import {
  QUALITY_PROFILES,
  readPersistedQualityOverride,
  selectInitialQualityLevel,
} from "@/config/quality";
import { useAppStore } from "@/state/useAppStore";
import { useDeviceClass } from "@/engine/core/useDeviceClass";
import { LoadingScreen } from "@/ui/LoadingScreen";
import { PortfolioFallback } from "@/ui/PortfolioFallback";
import { Hud } from "@/ui/Hud";
import { CityOverlay } from "@/ui/CityOverlay";
import { GameHud } from "@/ui/GameHud";
import { WorkstationIDE } from "@/ui/workstation/WorkstationIDE";
import { DialogueUI } from "@/ui/dialogue/DialogueUI";
import { Experience } from "./Experience";
import { InputManager } from "@/engine/input/InputManager";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useEmbeddedStore } from "@/state/useEmbeddedStore";
import { useNpcStore } from "@/state/useNpcStore";
import { useSettingsStore } from "@/state/useSettingsStore";

/**
 * Scene is only ever mounted client-side (dynamic import with ssr: false
 * in app/page.tsx), so computing capability once via a lazy useState
 * initializer is safe and avoids a setState-in-effect render cascade.
 */
export function Scene() {
  const [capability] = useState<CapabilityResult>(() => detectCapability());
  const [documentVisible, setDocumentVisible] = useState(true);
  const deviceClass = useDeviceClass();
  const qualityLevel = useAppStore((s) => s.qualityLevel);
  const setQualityLevel = useAppStore((s) => s.setQualityLevel);
  const warmingUp = useAppStore((s) => s.warmingUp);
  const inputManager = useMemo(() => new InputManager(), []);
  const workstationActive = useOfficeStore((s) => s.workstation.mode === "ACTIVE");
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);

  useEffect(() => useSettingsStore.getState().hydrate(), []);

  useEffect(() => {
    if (!capability.supported) return;

    const persisted = readPersistedQualityOverride();
    if (persisted) {
      setQualityLevel(persisted, true);
      return;
    }

    const level = selectInitialQualityLevel({
      deviceMemoryGB: capability.deviceMemoryGB,
      hardwareConcurrency: capability.hardwareConcurrency,
      isMobileUserAgent: capability.touch && capability.coarsePointer,
      viewportWidth: window.innerWidth,
      gpuRenderer: capability.gpuRenderer,
    });
    setQualityLevel(level, false);
  }, [capability, setQualityLevel]);

  useEffect(() => {
    function handleVisibilityChange() {
      const visible = document.visibilityState === "visible";
      setDocumentVisible(visible);
      // The embedded firmware runtime (Milestone 4) drives a real
      // setInterval; pause/resume it in lockstep with the render loop
      // so a backgrounded tab doesn't silently keep "blinking" (and
      // potentially reach task success) while the player isn't there.
      if (visible) {
        useEmbeddedStore.getState().resumeRuntimeForVisibility();
      } else {
        useEmbeddedStore.getState().pauseRuntimeForVisibility();
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  if (!capability.supported) {
    return <PortfolioFallback reason={capability.reason} />;
  }

  const profile = QUALITY_PROFILES[qualityLevel];
  const dprCap = Math.min(profile.pixelRatioCap, capability.devicePixelRatio);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#0b0d10" }}>
      <Suspense fallback={<LoadingScreen />}>
        <Canvas
          // "percentage" = PCFShadowMap. A boolean makes R3F reset the type to
          // the deprecated PCFSoftShadowMap on every Canvas re-render (e.g.
          // the warm-up frameloop switch), which compiled every lit shader
          // twice: once per shadow-map type.
          shadows={profile.shadows ? "percentage" : false}
          dpr={[1, dprCap]}
          gl={{ antialias: profile.antialias, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            // Exposure is driven every frame by WorldEnvironment (auto exposure).
            // getProgramInfoLog/LINK_STATUS queries force a synchronous wait on
            // every shader link; keep them for development only.
            gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
          }}
          // The landscape (terrain, ocean, mountains) is a handful of draw
          // calls that exponential fog fully absorbs before 2 km; the
          // quality draw distance limits the per-object content instead.
          camera={{ fov: 60, near: 0.1, far: Math.max(profile.drawDistance, 2000) }}
          // ShaderWarmup holds the loop off; a plain prop would otherwise
          // restart it whenever Scene re-renders (e.g. the auto quality pick).
          frameloop={documentVisible && !warmingUp ? "always" : "never"}
          resize={{ scroll: false }}
        >
          <Experience
            inputManager={inputManager}
            reducedMotion={capability.prefersReducedMotion}
            quality={profile}
            baseDpr={dprCap}
          />
        </Canvas>
      </Suspense>
      <CityOverlay qualityLevel={qualityLevel} />
      <GameHud />
      <Hud inputManager={inputManager} deviceClass={deviceClass} />
      {workstationActive && <WorkstationIDE deviceClass={deviceClass} />}
      {dialogueActive && <DialogueUI deviceClass={deviceClass} />}
    </div>
  );
}
