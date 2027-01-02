"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { useEffect, useMemo, type JSX } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Bloom, DepthOfField, EffectComposer, N8AO, SMAA, Vignette } from "@react-three/postprocessing";
import type { QualityProfile } from "@/config/quality";
import { useSettingsStore } from "@/state/useSettingsStore";
import { CameraMotionBlurEffect, FilmicToneMapEffect, VolumetricLightEffect } from "./customEffects";
import { environmentRuntime } from "@/world/environment/environmentRuntime";
import { sunColor } from "@/world/environment/solar";

/**
 * HDR post-processing chain (HalfFloat buffers):
 *   N8AO (screen-space horizon-based AO, GTAO-style)
 *   → selective bloom (threshold 1.0: only HDR emissives / sun glints)
 *   → optional depth of field (focus on the player)
 *   → optional camera motion blur (depth reprojection)
 *   → exposure + ACES filmic → SMAA → subtle vignette.
 * LOW disables the composer entirely and uses the renderer's ACES.
 */
export function PostFX({ quality, getFocusPoint }: {
  quality: QualityProfile;
  getFocusPoint: () => THREE.Vector3;
}) {
  const graphics = useSettingsStore((s) => s.graphics);
  const camera = useThree((s) => s.camera);
  const toneMap = useMemo(() => new FilmicToneMapEffect(1), []);
  const motionBlur = useMemo(() => new CameraMotionBlurEffect(0.55), []);
  const focus = useMemo(() => new THREE.Vector3(), []);
  const shaftSamples = quality.volumetricLightSamples;
  const volumetric = useMemo(() => (shaftSamples > 0 ? new VolumetricLightEffect(shaftSamples) : null), [shaftSamples]);
  const sunTint = useMemo(() => new THREE.Color(), []);

  useEffect(() => () => { toneMap.dispose(); motionBlur.dispose(); }, [toneMap, motionBlur]);
  useEffect(() => () => volumetric?.dispose(), [volumetric]);

  useFrame(() => {
    toneMap.exposure = environmentRuntime.exposure;
    if (volumetric && graphics.volumetricLight) {
      const e = environmentRuntime;
      const sc = sunColor(e.hours);
      const overcast = THREE.MathUtils.smoothstep(e.cloudCover, 0.45, 1);
      sunTint.setRGB(sc.x, sc.y, sc.z);
      volumetric.setSun(camera, e.sunDirection, sunTint, (1 - e.nightFactor) * (1 - 0.85 * overcast), Math.min(1, e.fog + 0.6 * e.rain));
    }
    if (graphics.motionBlur) motionBlur.updateCamera(camera);
    focus.copy(getFocusPoint());
  });

  if (!quality.postProcessingAllowed) return null;
  const ao = graphics.ambientOcclusion && quality.ambientOcclusion !== "off";
  const effects: JSX.Element[] = [];
  if (ao) {
    effects.push(
      <N8AO key="ao" halfRes={quality.ambientOcclusion === "half"} aoRadius={1.8} distanceFalloff={1.2}
        intensity={2.4} quality={quality.level === "ULTRA" ? "high" : "medium"} depthAwareUpsampling />,
    );
  }
  // Volumetric light is added in HDR before bloom so bright shafts bloom.
  if (volumetric && graphics.volumetricLight) effects.push(<primitive key="vol" object={volumetric} dispose={null} />);
  if (graphics.bloom) {
    effects.push(<Bloom key="bloom" mipmapBlur intensity={0.6} luminanceThreshold={1.0} luminanceSmoothing={0.25} radius={0.72} />);
  }
  if (graphics.depthOfField) {
    effects.push(<DepthOfField key="dof" target={focus} focalLength={0.06} bokehScale={2.2} height={480} />);
  }
  if (graphics.motionBlur) effects.push(<primitive key="mb" object={motionBlur} dispose={null} />);
  effects.push(<primitive key="tone" object={toneMap} dispose={null} />);
  effects.push(<SMAA key="smaa" />);
  effects.push(<Vignette key="vig" offset={0.3} darkness={0.42} />);

  return (
    <EffectComposer multisampling={0} frameBufferType={THREE.HalfFloatType} enableNormalPass={false}>
      {effects}
    </EffectComposer>
  );
}
