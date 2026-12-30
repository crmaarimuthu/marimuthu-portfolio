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
