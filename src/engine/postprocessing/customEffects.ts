import { BlendFunction, Effect, EffectAttribute } from "postprocessing";
import * as THREE from "three";

/**
 * Final HDR → display transform: exposure + ACES filmic (Stephen Hill's
 * fitted RRT/ODT). @react-three/postprocessing's EffectComposer forces the
 * renderer to NoToneMapping while mounted, so tone mapping must be the
 * last effect in the chain (the renderer's ACES is used only when the
 * composer is disabled, e.g. on LOW).
 */
const toneMapFragment = /* glsl */ `
uniform float exposure;
const mat3 ACESInputMat = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
const mat3 ACESOutputMat = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb * exposure;
  c = ACESInputMat * c;
  c = RRTAndODTFit(c);
  c = ACESOutputMat * c;
  outputColor = vec4(clamp(c, 0.0, 1.0), inputColor.a);
}`;

export class FilmicToneMapEffect extends Effect {
  constructor(exposure = 1) {
    super("FilmicToneMapEffect", toneMapFragment, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([["exposure", new THREE.Uniform(exposure)]]),
    });
  }
  set exposure(value: number) {
    this.uniforms.get("exposure")!.value = value;
  }
}

/**
 * Per-pixel *camera* motion blur by depth reprojection: each pixel's world
 * position is reconstructed from the depth buffer, re-projected with the
 * previous frame's view-projection matrix, and the colour is sampled
 * along the resulting screen-space velocity. Captures camera rotation and
 * translation (driving, fast turns); it does not blur independently
 * moving objects (no per-object velocity buffer).
 */
const motionBlurFragment = /* glsl */ `
uniform mat4 prevViewProjection;
uniform mat4 invViewProjection;
uniform float strength;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (depth >= 0.9999) { outputColor = inputColor; return; }
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 world = invViewProjection * clip;
  world /= world.w;
  vec4 prev = prevViewProjection * world;
  vec2 prevUv = (prev.xy / prev.w) * 0.5 + 0.5;
  vec2 velocity = (uv - prevUv) * strength;
  float len = length(velocity);
  if (len > 0.04) velocity *= 0.04 / len;
  vec4 acc = inputColor;
  const int SAMPLES = 8;
  for (int i = 1; i < SAMPLES; i++) {
    float t = float(i) / float(SAMPLES - 1) - 0.5;
    acc += texture2D(inputBuffer, uv + velocity * t);
  }
  outputColor = acc / float(SAMPLES);
}`;

export class CameraMotionBlurEffect extends Effect {
  private prev = new THREE.Matrix4();
  private current = new THREE.Matrix4();
  private initialized = false;
  constructor(strength = 0.6) {
    super("CameraMotionBlurEffect", motionBlurFragment, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ["prevViewProjection", new THREE.Uniform(new THREE.Matrix4())],
        ["invViewProjection", new THREE.Uniform(new THREE.Matrix4())],
        ["strength", new THREE.Uniform(strength)],
      ]),
    });
  }
  /** Call once per frame after the camera has moved, before rendering. */
  updateCamera(camera: THREE.Camera): void {
    // matrixWorldInverse is normally refreshed during render(); we run before it.
    camera.updateMatrixWorld();
    this.current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.initialized) {
      this.prev.copy(this.current);
      this.initialized = true;
    }
    this.uniforms.get("prevViewProjection")!.value.copy(this.prev);
    this.uniforms.get("invViewProjection")!.value.copy(this.current).invert();
    this.prev.copy(this.current);
  }
}

/**
 * Volumetric-light approximation (screen space, not a ray-marched volume):
 *
 * 1. Sun in-scattering: every pixel adds sun-coloured light scattered by
 *    the air between the camera and the surface, `(1 - exp(-d * density))`
 *    weighted by a Henyey-Greenstein phase function of the angle between
 *    the view ray and the sun (g = 0.76), so haze glows towards the sun.
 * 2. Light shafts: a radial march from each pixel towards the sun's screen
 *    position, accumulating only samples whose depth is sky (unoccluded),
 *    with exponential decay. Buildings and trees in front of the sun cut
 *    visible shafts. Fades out as the sun leaves the screen or sets.
 *
 * Limitations: shafts only exist while the sun is near the frame; no
 * shadowed scattering for light behind the camera; no local lights.
 */
const volumetricLightFragment = /* glsl */ `
uniform vec2 sunUv;
uniform vec3 sunDirView;
uniform vec3 sunColor;
uniform float shaftStrength;
uniform float scatterStrength;
uniform float density;
uniform mat4 invProjection;
#ifndef SHAFT_SAMPLES
#define SHAFT_SAMPLES 24
#endif
float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (12.566371 * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 ndc = vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  vec4 viewRay = invProjection * ndc;
  vec3 dir = normalize(viewRay.xyz / viewRay.w);
  float cosTheta = dot(dir, sunDirView);
  bool sky = depth >= 0.9999;
  float dist = sky ? 3000.0 : -getViewZ(depth) / max(1e-3, -dir.z);
  float haze = 1.0 - exp(-dist * density);
  vec3 scatter = sunColor * haze * hg(cosTheta, 0.76) * scatterStrength;

  vec3 shafts = vec3(0.0);
  if (shaftStrength > 0.0) {
    vec2 delta = (sunUv - uv) / float(SHAFT_SAMPLES);
    vec2 p = uv;
    float decay = 1.0;
    float acc = 0.0;
    float dither = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453);
    p += delta * dither;
    for (int i = 0; i < SHAFT_SAMPLES; i++) {
      p += delta;
      if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) break;
      float s = step(0.9999, readDepth(p));
      acc += s * decay;
      decay *= 0.955;
    }
    acc /= float(SHAFT_SAMPLES);
    float radial = clamp(1.0 - length((uv - sunUv) * vec2(1.6, 1.0)) * 0.9, 0.0, 1.0);
    shafts = sunColor * acc * radial * radial * shaftStrength;
  }
  outputColor = vec4(inputColor.rgb + scatter + shafts, inputColor.a);
}`;

export class VolumetricLightEffect extends Effect {
  private readonly sunWorld = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  constructor(samples = 24) {
    super("VolumetricLightEffect", volumetricLightFragment, {
      attributes: EffectAttribute.DEPTH,
      defines: new Map([["SHAFT_SAMPLES", String(samples)]]),
      uniforms: new Map<string, THREE.Uniform>([
        ["sunUv", new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ["sunDirView", new THREE.Uniform(new THREE.Vector3(0, 0, -1))],
        ["sunColor", new THREE.Uniform(new THREE.Color(1, 0.95, 0.85))],
        ["shaftStrength", new THREE.Uniform(0)],
        ["scatterStrength", new THREE.Uniform(0)],
        ["density", new THREE.Uniform(0.0015)],
        ["invProjection", new THREE.Uniform(new THREE.Matrix4())],
      ]),
    });
  }

  /**
   * @param sunDir world-space direction towards the sun (normalised)
   * @param sunStrength 0..1 (0 at night / under heavy overcast)
   * @param haze 0..1 extra fog/rain
   */
  setSun(camera: THREE.Camera, sunDir: { x: number; y: number; z: number }, color: THREE.Color, sunStrength: number, haze: number): void {
    camera.updateMatrixWorld();
    const u = this.uniforms;
    u.get("invProjection")!.value.copy((camera as THREE.PerspectiveCamera).projectionMatrixInverse);
    // View-space sun direction.
    this.tmp.set(sunDir.x, sunDir.y, sunDir.z).transformDirection(camera.matrixWorldInverse);
    u.get("sunDirView")!.value.copy(this.tmp);
    // Screen position of a point far along the sun direction.
    this.sunWorld.set(sunDir.x, sunDir.y, sunDir.z).multiplyScalar(5000).add(camera.position);
    const facing = this.tmp.z < 0 ? 1 : 0;
    this.sunWorld.project(camera);
    u.get("sunUv")!.value.set(this.sunWorld.x * 0.5 + 0.5, this.sunWorld.y * 0.5 + 0.5);
    const offscreen = Math.max(Math.abs(this.sunWorld.x), Math.abs(this.sunWorld.y));
    const onScreen = facing * THREE.MathUtils.clamp(1.6 - offscreen, 0, 1);
    const elevation = THREE.MathUtils.smoothstep(sunDir.y, -0.03, 0.12);
    u.get("sunColor")!.value.copy(color);
    u.get("shaftStrength")!.value = 0.55 * sunStrength * elevation * onScreen;
    u.get("scatterStrength")!.value = (0.9 + 3.0 * haze) * sunStrength * elevation;
    u.get("density")!.value = 0.0006 + 0.004 * haze;
  }
}
