"use client";

import { useEffect, useMemo, useState } from "react";
import { useGameStore } from "@/state/useGameStore";
import { useSettingsStore, type GraphicsToggles } from "@/state/useSettingsStore";
import { useEnvironmentStore, type WeatherKind } from "@/state/useEnvironmentStore";
import { useVehicleStore } from "@/state/useVehicleStore";
import { ACTION_LABELS, keyLabel, type InputAction } from "@/engine/input/keyBindings";
import { performanceRuntime } from "@/engine/performance/DynamicResolution";
import { CITY_ROADS, CITY_SIDEWALKS } from "@/world/city/cityLayout";
import { BUILDING_ARCHETYPES } from "@/world/city/buildingArchetypes";
import { WALKABLE_PROPERTIES } from "@/world/city/walkableLayout";
import { BEACH_START_Z, SEA_WALL_Z } from "@/world/terrain/terrain";
import "./gameHud.css";

/**
 * Game HUD layered over the canvas: minimap + compass, speedometer while
 * driving, a full map (M) with click-to-set waypoint, the pause menu
 * (Esc / pointer-lock release) with settings, and an optional FPS
 * counter. Pure DOM/SVG, so it never costs GPU draw calls. All state
 * lives in the zustand stores the world already uses.
 *
 * Map frame: world north = +Z (up), east = −X (right); see solar.ts.
 * The SVG maps world (x, z) to screen (−x, −z).
 */
export function GameHud() {
  const paused = useGameStore((s) => s.paused);
  const mapOpen = useGameStore((s) => s.mapOpen);
  const driving = useVehicleStore((s) => s.drivingVehicleId !== null);
  return (
    <div className="game-hud" aria-live="polite">
      {!mapOpen && <Minimap />}
      {!paused && !mapOpen && (
        <div className="hud-quick">
          <button type="button" onClick={() => useGameStore.getState().toggleMap()} aria-label="Open map (M)">MAP</button>
          <button type="button" onClick={() => useGameStore.getState().setPaused(true)} aria-label="Pause and settings (Esc)">MENU</button>
        </div>
      )}
      {driving && !paused && <Speedometer />}
      <FpsCounter />
      {mapOpen && <MapOverlay />}
      {paused && <PauseMenu />}
    </div>
  );
}

const MAP_EXTENT = 170;

function MapLayer() {
  return (
    <g>
      <rect x={-MAP_EXTENT} y={BEACH_START_Z} width={MAP_EXTENT * 2} height={SEA_WALL_Z - BEACH_START_Z} className="map-beach" />
      <rect x={-MAP_EXTENT * 4} y={SEA_WALL_Z} width={MAP_EXTENT * 8} height={MAP_EXTENT * 4} className="map-sea" />
      {CITY_SIDEWALKS.map((s, i) => (
        <rect key={`s${i}`} x={s.minX} y={s.minZ} width={s.maxX - s.minX} height={s.maxZ - s.minZ} className="map-sidewalk" />
      ))}
      {CITY_ROADS.map((r) => (
        <rect key={r.id} x={r.bounds.minX} y={r.bounds.minZ} width={r.bounds.maxX - r.bounds.minX} height={r.bounds.maxZ - r.bounds.minZ} className="map-road" />
      ))}
      {BUILDING_ARCHETYPES.map((b) => (
        <rect key={b.id} x={b.x - b.width / 2} y={b.z - b.depth / 2} width={b.width} height={b.depth}
          transform={`rotate(${(-b.rotationY * 180) / Math.PI} ${b.x} ${b.z})`} className={`map-building map-${b.district}`} />
      ))}
      <rect x={-14} y={-34} width={28} height={20} className="map-office" />
      {WALKABLE_PROPERTIES.map((p) => <circle key={p.id} cx={p.x} cy={p.z} r={3.2} className="map-poi" />)}
    </g>
  );
}

function PlayerMarker({ x, z, heading, scale = 1 }: { x: number; z: number; heading: number; scale?: number }) {
  // Tip along local +Y; rotate(a) maps (0,1) → (−sin a, cos a); we want (sin h, cos h).
  return (
    <g transform={`translate(${x} ${z}) rotate(${(-heading * 180) / Math.PI}) scale(${scale})`}>
      <path d="M0 4.5 L3 -3 L0 -1.6 L-3 -3 Z" className="map-player" />
    </g>
  );
}

function WaypointMarker({ scale = 1 }: { scale?: number }) {
  const waypoint = useGameStore((s) => s.waypoint);
  if (!waypoint) return null;
  return (
    <g transform={`translate(${waypoint.x} ${waypoint.z}) scale(${scale})`}>
      <circle r={3.2} className="map-waypoint" />
      <circle r={1.2} className="map-waypoint-dot" />
    </g>
  );
}

function Minimap() {
  const t = useGameStore((s) => s.telemetry);
  const waypoint = useGameStore((s) => s.waypoint);
  const R = 55;
  // Bearing to waypoint in compass degrees (0 = north, 90 = east).
  const distance = waypoint ? Math.hypot(waypoint.x - t.x, waypoint.z - t.z) : 0;
  const headingDeg = ((((-t.heading * 180) / Math.PI) % 360) + 360) % 360;
  return (
    <div className="hud-minimap" aria-label="Minimap">
      <svg viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`} role="img" aria-label="Minimap, north up">
        <clipPath id="minimap-clip"><circle r={R} /></clipPath>
        <g clipPath="url(#minimap-clip)">
          <g transform={`scale(-1 -1) translate(${-t.x} ${-t.z})`}>
            <MapLayer />
            <WaypointMarker scale={0.7} />
            <PlayerMarker x={t.x} z={t.z} heading={t.heading} scale={0.8} />
          </g>
        </g>
        <circle r={R - 0.5} className="hud-minimap-ring" />
        <text x={0} y={-R + 9} className="hud-minimap-n">N</text>
      </svg>
      <div className="hud-minimap-caption">
        {Math.round(headingDeg)}° {waypoint ? `· ${waypoint.label} ${Math.round(distance)} m` : "· M map"}
      </div>
    </div>
  );
}

function Speedometer() {
  const t = useGameStore((s) => s.telemetry);
  const rpmFrac = Math.min(1, t.rpm / Math.max(1, t.redlineRpm));
  return (
    <div className="hud-speedo" aria-label="Speedometer">
      <div className="hud-speedo-value">{Math.round(t.speedKmh)}<span>km/h</span></div>
      <div className="hud-speedo-gear">{t.gear < 0 ? "R" : t.gear === 0 ? "N" : t.gear}</div>
      <div className="hud-speedo-rpm" aria-label={`Engine ${Math.round(t.rpm)} rpm`}>
        <div style={{ width: `${rpmFrac * 100}%` }} className={rpmFrac > 0.9 ? "hud-redline" : undefined} />
      </div>
    </div>
  );
}

function FpsCounter() {
  const show = useSettingsStore((s) => s.showFps);
  const [text, setText] = useState("");
  useEffect(() => {
    if (!show) return;
    const id = window.setInterval(() => {
      const p = performanceRuntime;
      setText(`${p.fps.toFixed(0)} FPS · ${p.frameMs.toFixed(1)} ms · ${Math.round(p.renderScale * 100)}% res`);
    }, 500);
    return () => window.clearInterval(id);
  }, [show]);
  if (!show) return null;
  return <div className="hud-fps">{text}</div>;
}

function MapOverlay() {
  const t = useGameStore((s) => s.telemetry);
  const setWaypoint = useGameStore((s) => s.setWaypoint);
  const toggleMap = useGameStore((s) => s.toggleMap);
  const E = MAP_EXTENT;
  return (
    <div className="hud-map" role="dialog" aria-label="City map">
      <div className="hud-map-panel">
        <div className="hud-map-head">
          <strong>CITY MAP</strong>
          <span>Click to set a waypoint · right-click to clear · M to close</span>
          <button type="button" onClick={toggleMap}>Close</button>
        </div>
        <svg viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`} className="hud-map-svg"
          onContextMenu={(e) => { e.preventDefault(); setWaypoint(null); }}
          onClick={(e) => {
            const svg = e.currentTarget;
            const pt = svg.createSVGPoint();
            pt.x = e.clientX; pt.y = e.clientY;
            const local = pt.matrixTransform(svg.getScreenCTM()!.inverse());
            // Screen → world: undo scale(-1,-1).
            setWaypoint({ x: -local.x, z: -local.y, label: "Waypoint" });
          }}>
          <g transform="scale(-1 -1)">
            <MapLayer />
            <WaypointMarker scale={1.6} />
            <PlayerMarker x={t.x} z={t.z} heading={t.heading} scale={1.8} />
          </g>
          <text x={0} y={-E + 10} className="hud-map-n">N</text>
        </svg>
        <div className="hud-map-legend">
          <span className="lg lg-downtown" />Downtown <span className="lg lg-commercial" />Commercial
          <span className="lg lg-residential" />Residential <span className="lg lg-suburb" />Houses
          <span className="lg lg-office" />Engineering office <span className="lg lg-poi" />Open buildings
        </div>
      </div>
    </div>
  );
}

const GRAPHICS_LABELS: Record<keyof GraphicsToggles, string> = {
  ambientOcclusion: "Ambient occlusion (HIGH+)",
  bloom: "Bloom",
  depthOfField: "Depth of field",
  motionBlur: "Motion blur",
  clouds: "Clouds",
  softShadows: "Soft shadow filtering",
  dynamicResolution: "Dynamic resolution",
  volumetricLight: "Light shafts and haze (HIGH+)",
  reflections: "Water reflections (HIGH+)",
  pcss: "Contact-hardening shadows (HIGH+)",
  volumetricClouds: "Ray-marched clouds (HIGH+)",
  particles: "Dust, spray and mist (MEDIUM+)",
  edgeBevel: "Bevelled building edges",
  waterFlow: "Surf-zone water flow",
};

type Tab = "graphics" | "controls" | "camera" | "world" | "credits";

function PauseMenu() {
  const setPaused = useGameStore((s) => s.setPaused);
  const [tab, setTab] = useState<Tab>("controls");
  return (
    <div className="hud-pause" role="dialog" aria-modal="true" aria-label="Paused">
      <div className="hud-pause-panel">
        <div className="hud-pause-head">
          <strong>PAUSED</strong>
          <button type="button" className="hud-primary" autoFocus onClick={() => setPaused(false)}>Resume</button>
        </div>
        <p className="hud-hint">Click the scene after resuming to capture the mouse. Esc pauses again.</p>
        <div className="hud-tabs" role="tablist">
          {(["controls", "camera", "graphics", "world", "credits"] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? "on" : undefined} onClick={() => setTab(t)}>
              {t.toUpperCase()}
            </button>
          ))}
        </div>
        {tab === "controls" && <ControlsTab />}
        {tab === "camera" && <CameraTab />}
        {tab === "graphics" && <GraphicsTab />}
        {tab === "world" && <WorldTab />}
        {tab === "credits" && <CreditsTab />}
      </div>
    </div>
  );
}

/** Third-party asset credits (full list: assets/ASSET_LICENSES.md). */
function CreditsTab() {
  return (
    <div className="hud-credits">
      <p><strong>Concept car</strong>: &ldquo;CarConcept&rdquo; by Eric Chadwick / Darmstadt Graphics Group, from a CC0 model by Unity Fan. Khronos glTF Sample Assets, CC-BY 4.0. Logos removed, compressed.</p>
      <p><strong>People</strong>: Renderpeople free models (Nathan, Sophia), Renderpeople terms.</p>
      <p><strong>Surface scans and furniture</strong>: Poly Haven, CC0. Furniture models by Kirill Sannikov, Amin, Aron Łyczek, Gabriel Radić, James Ray Cock, Caspian Fortune, Joe Seabuhr, Dairon Sanchez, Fran Calvente, Ulan Cabanilla, Vibrant Nordic, Arrangemonk, GurJas Studios, Monsta3D, Kuutti Siitonen, Yann Kervran and PierreB3D.</p>
      <p><strong>Vehicles</strong>: &ldquo;Taxi Saloon&rdquo;, &ldquo;Patrol Saloon&rdquo;, &ldquo;Box Truck&rdquo;, &ldquo;Three-row Luxury SUV&rdquo;, &ldquo;High-roof Lounge Van&rdquo;, &ldquo;Full-size Four-door Pickup&rdquo;, &ldquo;Four-door Electric Fastback&rdquo; and &ldquo;Full-fairing Sport Bike&rdquo; by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0. Reduced to two detail levels and compressed.</p>
      <p><strong>Motion capture</strong>: run, jump and crouch clips from the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), created with funding from NSF EIA-0196217; BVH conversion by B. Hahne. Retargeted to the Renderpeople rigs.</p>
      <p>Sky: three.js Sky (MIT). Everything else is generated in code.</p>
    </div>
  );
}

function ControlsTab() {
  const bindings = useSettingsStore((s) => s.bindings);
  const rebindAction = useSettingsStore((s) => s.rebindAction);
  const resetBindings = useSettingsStore((s) => s.resetBindings);
  const [waiting, setWaiting] = useState<InputAction | null>(null);
  useEffect(() => {
    if (!waiting) return;
    function capture(e: KeyboardEvent) {
      // Capture phase + stopImmediatePropagation: the game input layer
      // never sees the key being bound (or the Esc that cancels).
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== "Escape") rebindAction(waiting!, e.code);
      setWaiting(null);
    }
    window.addEventListener("keydown", capture, true);
    return () => window.removeEventListener("keydown", capture, true);
  }, [waiting, rebindAction]);
  const actions = Object.keys(ACTION_LABELS) as InputAction[];
  return (
    <div className="hud-tab-body">
      <table className="hud-bindings">
        <tbody>
          {actions.map((a) => (
            <tr key={a}>
              <td>{ACTION_LABELS[a]}</td>
              <td>{Array.from(new Set(bindings[a].map(keyLabel))).join(" / ")}</td>
              <td>
                <button type="button" disabled={a === "pause"} onClick={() => setWaiting(a)}>
                  {waiting === a ? "Press a key… (Esc cancels)" : a === "pause" ? "Fixed" : "Rebind"}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hud-hint">Mouse: look · wheel: zoom · gamepad: left stick move, right stick look, RT/LT throttle/brake.
        A key already used by another action is moved to the new one.</p>
      <button type="button" onClick={resetBindings}>Reset to defaults</button>
    </div>
  );
}

function Slider({ label, min, max, step, value, onChange, format }: {
  label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  return (
    <label className="hud-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{format ? format(value) : value}</output>
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="hud-row hud-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function CameraTab() {
  const s = useSettingsStore();
  const cycleCamera = useGameStore((g) => g.cycleCamera);
  const footCamera = useGameStore((g) => g.footCamera);
  return (
    <div className="hud-tab-body">
      <Slider label="Mouse sensitivity" min={0.2} max={3} step={0.05} value={s.mouseSensitivity} onChange={(v) => s.update({ mouseSensitivity: v })} format={(v) => v.toFixed(2)} />
      <Toggle label="Invert vertical look" value={s.invertY} onChange={(v) => s.update({ invertY: v })} />
      <Slider label="Field of view" min={45} max={90} step={1} value={s.fieldOfView} onChange={(v) => s.update({ fieldOfView: v })} format={(v) => `${v}°`} />
      <label className="hud-row">
        <span>On-foot camera</span>
        <button type="button" onClick={() => cycleCamera(false)}>{footCamera === "third" ? "Third person" : "First person"} (V)</button>
      </label>
    </div>
  );
}

function GraphicsTab() {
  const graphics = useSettingsStore((s) => s.graphics);
  const setToggle = useSettingsStore((s) => s.setGraphicsToggle);
  const showFps = useSettingsStore((s) => s.showFps);
  const update = useSettingsStore((s) => s.update);
  return (
    <div className="hud-tab-body">
      <p className="hud-hint">The preset (LOW–ULTRA) is chosen in the top bar. These switches refine it. Post effects need MEDIUM or higher.</p>
      {(Object.keys(GRAPHICS_LABELS) as (keyof GraphicsToggles)[]).map((k) => (
        <Toggle key={k} label={GRAPHICS_LABELS[k]} value={graphics[k]} onChange={(v) => setToggle(k, v)} />
      ))}
      <Toggle label="Show FPS counter" value={showFps} onChange={(v) => update({ showFps: v })} />
    </div>
  );
}

const WEATHER: WeatherKind[] = ["clear", "cloudy", "rain", "fog"];

function WorldTab() {
  const env = useEnvironmentStore();
  const secondsPerGameHour = useSettingsStore((s) => s.secondsPerGameHour);
  const masterVolume = useSettingsStore((s) => s.masterVolume);
  const muted = useSettingsStore((s) => s.muted);
  const update = useSettingsStore((s) => s.update);
  const hh = useMemo(() => {
    const h = Math.floor(env.hours);
    const m = Math.floor((env.hours - h) * 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }, [env.hours]);
  return (
    <div className="hud-tab-body">
      <Slider label="Time of day" min={0} max={23.99} step={0.25} value={env.hours} onChange={(v) => env.setHours(v)} format={() => hh} />
      <Toggle label="Freeze time" value={env.timeFrozen} onChange={(v) => env.setTimeFrozen(v)} />
      <Slider label="Day length (s per game hour)" min={10} max={600} step={10} value={secondsPerGameHour} onChange={(v) => update({ secondsPerGameHour: v })} />
      <label className="hud-row">
        <span>Weather</span>
        <select value={env.weather} onChange={(e) => env.setWeather(e.target.value as WeatherKind, true)}>
          {WEATHER.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
      </label>
      <Toggle label="Changing weather" value={env.dynamicWeather} onChange={(v) => env.setDynamicWeather(v)} />
      <Slider label="Volume" min={0} max={1} step={0.05} value={masterVolume} onChange={(v) => update({ masterVolume: v })} format={(v) => `${Math.round(v * 100)}%`} />
      <Toggle label="Mute" value={muted} onChange={(v) => update({ muted: v })} />
    </div>
  );
}
