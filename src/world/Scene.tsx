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
import { WorkstationIDE } from "@/ui/workstation/WorkstationIDE";
import { DialogueUI } from "@/ui/dialogue/DialogueUI";
import { Experience } from "./Experience";
import { InputManager } from "@/engine/input/InputManager";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useEmbeddedStore } from "@/state/useEmbeddedStore";
import { useNpcStore } from "@/state/useNpcStore";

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
  const inputManager = useMemo(() => new InputManager(), []);
  const workstationActive = useOfficeStore((s) => s.workstation.mode === "ACTIVE");
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);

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
          shadows={profile.shadows}
          dpr={[1, dprCap]}
          gl={{ antialias: profile.antialias, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.15;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
          }}
          camera={{ fov: 55, near: 0.1, far: profile.drawDistance }}
          frameloop={documentVisible ? "always" : "never"}
          resize={{ scroll: false }}
        >
          <Experience
            inputManager={inputManager}
            reducedMotion={capability.prefersReducedMotion}
            quality={profile}
          />
        </Canvas>
      </Suspense>
      <CityOverlay qualityLevel={qualityLevel} />
      <Hud inputManager={inputManager} deviceClass={deviceClass} />
      {workstationActive && <WorkstationIDE deviceClass={deviceClass} />}
      {dialogueActive && <DialogueUI deviceClass={deviceClass} />}
    </div>
  );
}
