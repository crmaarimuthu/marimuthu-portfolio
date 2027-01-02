"use client";
/* eslint-disable react-hooks/immutability -- R3F render resources (three.js lights, materials, camera, renderer) are imperative objects owned by this component and mutated in useFrame, outside React rendering; this is the documented react-three-fiber pattern. */

import { REFLECTION_SKY_LAYER } from "./Ocean";
import { pcssInstalled, pcssShadowRadius } from "@/engine/rendering/pcss";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import type { QualityProfile } from "@/config/quality";
import { useEnvironmentStore, WEATHER_PRESETS, type WeatherKind } from "@/state/useEnvironmentStore";
import { useSettingsStore } from "@/state/useSettingsStore";
import { useGameStore } from "@/state/useGameStore";
import { environmentRuntime } from "./environmentRuntime";
import { goldenHourFactor, nightFactor, sunColor, sunDirection, skyIrradianceScale } from "./solar";
import { createSkyDomeMaterial } from "./SkyDome";
import { sharedMaterialUniforms } from "@/engine/materials/materialLibrary";

const SKY_SCALE = 4500;
const SHADOW_DISTANCE = 120;

/**
 * Sky, sun/moon lighting, image-based lighting, fog, weather and time.
 *
 * IBL: a Preetham sky identical to the visible one (plus the cloud dome)
 * is rendered into a PMREM environment map whenever the sun moves > ~1.2°
 * or the weather shifts, so diffuse ambient and specular reflections on
 * cars, glass and wet roads always match the current sky — including dusk
 * and night — instead of a static HDRI that would contradict the day/night
 * cycle.
 *
 * Shadows: one directional shadow map centred on the viewer, snapped to
 * shadow-map texels so edges don't shimmer while walking.
 */
const INTERIOR_SKY = new THREE.Color("#ffd9a8");
/** Night sky glow over a lit city and the lamp-lit pavement bounce (sodium/LED mix). */
const CITY_GLOW_SKY = new THREE.Color("#7a7688");
const CITY_GLOW_GROUND = new THREE.Color("#5b4a38");
const INTERIOR_GROUND = new THREE.Color("#7a5b3e");

export function WorldEnvironment({ quality, getFocus }: {
  quality: QualityProfile;
  /** World position the shadow frustum follows (player / vehicle). */
  getFocus: () => { x: number; z: number };
}) {
  const { gl, scene } = useThree();
  const sky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(SKY_SCALE);
    s.name = "layer:sky";
    // Opaque objects sort front-to-back by object origin; this huge box
    // sits at the origin and would be drawn FIRST, shading every pixel.
    // Drawing it after all opaque geometry lets early-Z reject covered
    // pixels (measured ≈23 ms → see PERFORMANCE_REPORT.md).
    s.renderOrder = 1000;
    s.frustumCulled = false;
    s.layers.enable(REFLECTION_SKY_LAYER);
    return s;
  }, []);
  const envSky = useMemo(() => {
    const s = new Sky();
    s.scale.setScalar(100);
    return s;
  }, []);
  const domeMat = useMemo(
    () => createSkyDomeMaterial(quality.cloudSteps > 0 ? 2 + quality.cloudSteps : 0, Math.max(0, quality.cloudSteps - 1) * 2, quality.cloudMarchSteps),
    [quality.cloudSteps, quality.cloudMarchSteps],
  );
  const dome = useMemo(() => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(SKY_SCALE * 0.9, 48, 24), domeMat);
    m.frustumCulled = false;
    m.renderOrder = -1;
    m.name = "layer:clouds";
    m.layers.enable(REFLECTION_SKY_LAYER);
    return m;
  }, [domeMat]);
  const envScene = useMemo(() => {
    const s = new THREE.Scene();
    s.add(envSky);
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), domeMat);
    s.add(envDome);
    return s;
  }, [envSky, domeMat]);
  const pmrem = useMemo(() => new THREE.PMREMGenerator(gl), [gl]);
  const envTarget = useRef<THREE.WebGLRenderTarget | null>(null);
  const lastEnv = useRef({ sx: 0, sy: -2, sz: 0, cover: -1, night: -1, t: 0 });

  const sun = useMemo(() => {
    const l = new THREE.DirectionalLight("#ffffff", 3);
    l.castShadow = quality.shadows;
    l.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    const half = quality.level === "MEDIUM" ? 32 : quality.level === "HIGH" ? 48 : 64;
    const cam = l.shadow.camera;
    cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
    cam.near = 1; cam.far = SHADOW_DISTANCE * 2.2;
    l.shadow.bias = -0.00035;
    l.shadow.normalBias = 0.035;
    return l;
  }, [quality.shadows, quality.shadowMapSize, quality.level]);
  const hemi = useMemo(() => new THREE.HemisphereLight("#cfe3ff", "#4b4a3c", 0.35), []);
  const fog = useMemo(() => new THREE.FogExp2("#a9bfd0", 0.0012), []);

  const weatherClock = useRef(0);
  const jumpId = useRef(-1);
  const blended = useRef({ ...WEATHER_PRESETS.clear });
  const syncClock = useRef(0);
  const interiorFill = useRef(0);

  useEffect(() => {
    scene.add(sky);
    scene.add(dome);
    scene.add(sun);
    scene.add(sun.target);
    scene.add(hemi);
    scene.fog = fog;
    scene.background = new THREE.Color("#0b1018");
    // Initial IBL bake at mount (not on the first frame) so ShaderWarmup
    // compiles every material with the final environment-map defines.
    if (!envTarget.current) envTarget.current = pmrem.fromScene(envScene, 0, 0.1, 1000, { size: quality.level === "LOW" ? 64 : 128 });
    scene.environment = envTarget.current.texture;
    return () => {
      scene.remove(sky, dome, sun, sun.target, hemi);
      scene.fog = null;
      scene.environment = null;
    };
  }, [scene, sky, dome, sun, hemi, fog, pmrem, envScene, quality.level]);

  useEffect(() => () => {
    envTarget.current?.dispose();
    pmrem.dispose();
    domeMat.dispose();
    dome.geometry.dispose();
    sun.dispose();
  }, [pmrem, domeMat, dome, sun]);

  useFrame((_, frameDt) => {
    const dt = Math.min(Math.max(frameDt, 0), 0.1);
    const store = useEnvironmentStore.getState();
    const settings = useSettingsStore.getState();
    const paused = useGameStore.getState().paused;
    const rt = environmentRuntime;

    // --- Time.
    if (store.timeJumpId !== jumpId.current) {
      jumpId.current = store.timeJumpId;
      rt.hours = store.hours;
    } else if (!store.timeFrozen && !paused) {
      rt.hours = (rt.hours + dt / settings.secondsPerGameHour) % 24;
    }
    rt.time += dt;
    syncClock.current += dt;
    if (syncClock.current > 1) {
      syncClock.current = 0;
      useEnvironmentStore.setState({ hours: rt.hours });
    }

    // --- Dynamic weather: re-roll every few in-game hours.
    if (store.dynamicWeather && !paused) {
      weatherClock.current += dt / settings.secondsPerGameHour;
      if (weatherClock.current > 3.5) {
        weatherClock.current = 0;
        store.setWeather(rollWeather(store.weather));
      }
    }
    const target = WEATHER_PRESETS[store.weather];
    const wk = 1 - Math.exp(-0.18 * dt);
    const b = blended.current;
    b.cloudCover += (target.cloudCover - b.cloudCover) * wk;
    b.rain += (target.rain - b.rain) * wk * 1.4;
    b.fog += (target.fog - b.fog) * wk;
    b.wind += (target.wind - b.wind) * wk;
    rt.cloudCover = b.cloudCover;
    rt.rain = b.rain < 0.02 ? 0 : b.rain;
    rt.fog = b.fog;
    rt.wind = b.wind;
    // Surfaces soak quickly in rain and dry slowly (faster in sunshine).
    const night = nightFactor(rt.hours);
    rt.wetness = rt.rain > 0.05
      ? Math.min(1, rt.wetness + dt * 0.12 * rt.rain)
      : Math.max(0, rt.wetness - dt * (0.006 + 0.01 * (1 - night)));
    sharedMaterialUniforms.uWetness.value = rt.wetness;
    sharedMaterialUniforms.uTime.value = rt.time;

    // --- Sun / moon.
    const sd = sunDirection(rt.hours);
    rt.nightFactor = night;
    const keyDir = night > 0.5 ? { x: -sd.x, y: Math.max(0.25, -sd.y), z: -sd.z } : { x: sd.x, y: Math.max(0.05, sd.y), z: sd.z };
    rt.sunDirection = keyDir;
    const golden = goldenHourFactor(rt.hours);
    const sc = sunColor(rt.hours);
    const overcast = THREE.MathUtils.smoothstep(b.cloudCover, 0.45, 1);
    const sunStrength = (1 - night) * (1 - 0.82 * overcast) * (0.35 + 0.65 * THREE.MathUtils.smoothstep(sd.y, -0.02, 0.35));
    const moonStrength = night * 0.32 * (1 - 0.7 * overcast);
    sun.intensity = 3.1 * sunStrength + moonStrength;
    // PCF kernel radius (three r185 deprecates PCFSoftShadowMap).
    // PCSS (HIGH+) selects its branch through the radius uniform (see pcss.ts).
    sun.shadow.radius = quality.pcss && settings.graphics.pcss && pcssInstalled()
      ? pcssShadowRadius(sun.shadow.camera)
      : settings.graphics.softShadows ? 3 : 1;
    sun.color.setRGB(
      THREE.MathUtils.lerp(sc.x, 0.62, night),
      THREE.MathUtils.lerp(sc.y, 0.72, night),
      THREE.MathUtils.lerp(sc.z, 1.0, night),
    );
    // Shadow frustum follows the focus, snapped to texels to avoid shimmer.
    const focus = getFocus();
    const half = (sun.shadow.camera.right - sun.shadow.camera.left) / 2;
    const texel = (half * 2) / sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    sun.target.position.set(fx, 0, fz);
    sun.position.set(fx + keyDir.x * SHADOW_DISTANCE, keyDir.y * SHADOW_DISTANCE, fz + keyDir.z * SHADOW_DISTANCE);
    sun.target.updateMatrixWorld();

    // --- Sky (Preetham) parameters.
    for (const s of [sky, envSky]) {
      const u = (s.material as THREE.ShaderMaterial).uniforms;
      u.sunPosition.value.set(sd.x, sd.y, sd.z);
      u.turbidity.value = 2.2 + 7 * overcast + 2 * b.fog;
      u.rayleigh.value = 1.0 + 1.6 * golden + 0.8 * overcast;
      u.mieCoefficient.value = 0.004 + 0.006 * b.fog;
      u.mieDirectionalG.value = 0.82;
    }
    const du = domeMat.uniforms;
    du.uTime.value = rt.time;
    du.uSunDir.value.set(sd.x, sd.y, sd.z);
    du.uSunColor.value.setRGB(sc.x, sc.y, sc.z);
    du.uNight.value = night * (1 - 0.85 * overcast);
    // Settings → Graphics → Clouds off keeps stars/sky gradient, drops the cloud layer.
    du.uCover.value = settings.graphics.clouds ? b.cloudCover : 0;
    du.uMarch.value = settings.graphics.volumetricClouds && quality.cloudMarchSteps > 0 ? 1 : 0;
    du.uWind.value.set(0.003 + 0.006 * b.wind, 0.0012 + 0.002 * b.wind);
    du.uCloudDark.value.setRGB(0.42 + 0.1 * (1 - overcast), 0.46 + 0.1 * (1 - overcast), 0.52 + 0.1 * (1 - overcast));

    // --- Fog & ambient: coloured like the horizon.
    const day = new THREE.Color("#b6c9d8").lerp(new THREE.Color("#e7a77c"), golden * 0.75).lerp(new THREE.Color("#9aa3aa"), overcast * 0.8);
    const fogColor = day.lerp(new THREE.Color("#0b1220"), night);
    fog.color.copy(fogColor);
    fog.density = 0.0009 + 0.011 * b.fog * b.fog + 0.0035 * rt.rain;
    (scene.background as THREE.Color).copy(fogColor);
    hemi.color.set("#cfe3ff").lerp(new THREE.Color("#25324a"), night);
    hemi.groundColor.set("#5a5443").lerp(new THREE.Color("#0c0d10"), night);
    // Twilight fill: after sunset the Preetham sky (and so the IBL) goes
    // almost black while the real sky still lights the street; peak at
    // night ≈ 0.5 (civil twilight).
    const twilight = 4 * night * (1 - night);
    hemi.intensity = 0.18 + 0.12 * overcast + 0.55 * twilight;
    // City glow: a lit city is never black at street level. Presets without
    // enough pooled lamps (LOW has none) get more of it, standing in for the
    // lamp pools they cannot draw. Uniforms only: no recompiles.
    const glow = night * (0.22 + 0.42 * rt.streetFill);
    if (glow > 0.001) {
      hemi.color.lerp(CITY_GLOW_SKY, Math.min(1, glow * 1.4));
      hemi.groundColor.lerp(CITY_GLOW_GROUND, Math.min(1, glow * 1.4));
      hemi.intensity += glow;
    }
    // LOW-preset interior fallback (no pooled point lights): after dark the
    // ambient term turns into warm 2700 K room light while the player is
    // indoors. Only uniforms change, so no shader recompiles.
    interiorFill.current += (rt.interiorFill - interiorFill.current) * (1 - Math.exp(-3 * dt));
    const fill = interiorFill.current * THREE.MathUtils.smoothstep(night, 0.1, 0.6);
    if (fill > 0.001) {
      hemi.color.lerp(INTERIOR_SKY, fill);
      hemi.groundColor.lerp(INTERIOR_GROUND, fill);
      hemi.intensity += 1.1 * fill;
    }

    // --- Auto exposure (eye adaptation approximation).
    const targetExposure = THREE.MathUtils.lerp(0.82 + 0.25 * overcast, 1.9, night);
    rt.exposure += (targetExposure - rt.exposure) * (1 - Math.exp(-1.2 * dt));
    // Renderer ACES (used when the composer is off, e.g. LOW) multiplies by
    // exposure / 0.6 internally; the composer's FilmicToneMapEffect does not.
    // Scale so both paths produce the same image for the same rt.exposure.
    gl.toneMappingExposure = rt.exposure * 0.6;

    // --- Re-bake the IBL environment when the sky changed visibly.
    const le = lastEnv.current;
    le.t += dt;
    const moved = Math.hypot(sd.x - le.sx, sd.y - le.sy, sd.z - le.sz) > 0.02;
    const changed = Math.abs(b.cloudCover - le.cover) > 0.08 || Math.abs(night - le.night) > 0.08;
    if ((moved || changed || le.cover < 0) && le.t > 0.5) {
      le.sx = sd.x; le.sy = sd.y; le.sz = sd.z; le.cover = b.cloudCover; le.night = night; le.t = 0;
      const next = pmrem.fromScene(envScene, 0, 0.1, 1000, { size: quality.level === "LOW" ? 64 : 128 });
      scene.environment = next.texture;
      scene.environmentIntensity = THREE.MathUtils.lerp(0.55, 0.3, night) * (1 - 0.2 * overcast) * skyIrradianceScale(sd.y);
      envTarget.current?.dispose();
      envTarget.current = next;
    }
  });

  return null;
}

const WEATHER_CHAIN: Record<WeatherKind, Array<[WeatherKind, number]>> = {
  clear: [["clear", 0.55], ["cloudy", 0.35], ["fog", 0.1]],
  cloudy: [["clear", 0.35], ["cloudy", 0.25], ["rain", 0.3], ["fog", 0.1]],
  rain: [["cloudy", 0.55], ["rain", 0.3], ["clear", 0.15]],
  fog: [["clear", 0.5], ["cloudy", 0.5]],
};

/** Markov weather transitions so rain follows clouds rather than clear skies. */
export function rollWeather(current: WeatherKind, r = Math.random()): WeatherKind {
  let acc = 0;
  for (const [next, p] of WEATHER_CHAIN[current]) {
    acc += p;
    if (r < acc) return next;
  }
  return current;
}
