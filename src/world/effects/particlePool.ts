import * as THREE from "three";

/** Particle kinds; each has its own colour, gravity and fade in the shader. */
export const PARTICLE_KIND = { dust: 0, spray: 1, mist: 2, smoke: 3 } as const;
export type ParticleKind = (typeof PARTICLE_KIND)[keyof typeof PARTICLE_KIND];

export interface ParticleSpawn {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  size: number;
  kind: ParticleKind;
}

/**
 * Ring buffer of GPU particles. The CPU only writes the attributes of newly
 * spawned particles (with update ranges, so uploads are a few bytes per
 * frame); motion (ballistic + drag + wind), growth and fading are evaluated
 * in the vertex shader from the birth time, so there is no per-frame
 * simulation cost on the CPU and no allocation.
 */
export class ParticlePool {
  readonly geometry = new THREE.BufferGeometry();
  private readonly spawn: THREE.BufferAttribute;
  private readonly vel: THREE.BufferAttribute;
  private readonly meta: THREE.BufferAttribute; // birth, life, size, kind
  private next = 0;
  private dirtyFrom = -1;
  private dirtyTo = -1;
  emitted = 0;

  constructor(readonly capacity: number) {
    this.spawn = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.vel = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    const meta = new Float32Array(capacity * 4);
    // Born far in the past with zero life: invisible until first use.
    for (let i = 0; i < capacity; i++) meta[i * 4] = -1e6;
    this.meta = new THREE.BufferAttribute(meta, 4);
    for (const a of [this.spawn, this.vel, this.meta]) a.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", this.spawn);
    this.geometry.setAttribute("aVel", this.vel);
    this.geometry.setAttribute("aMeta", this.meta);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  }

  /** Index of the slot that the next emit will use (ring order). */
  get cursor(): number {
    return this.next;
  }

  emit(p: ParticleSpawn, time: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    (this.spawn.array as Float32Array).set([p.x, p.y, p.z], i * 3);
    (this.vel.array as Float32Array).set([p.vx, p.vy, p.vz], i * 3);
    (this.meta.array as Float32Array).set([time, p.life, p.size, p.kind], i * 4);
    if (this.dirtyFrom < 0) { this.dirtyFrom = i; this.dirtyTo = i; }
    else if (i === 0) { this.flush(); this.dirtyFrom = 0; this.dirtyTo = 0; }
    else this.dirtyTo = i;
    this.emitted++;
  }

  /** Uploads the slots written since the last flush (one contiguous range). */
  flush(): void {
    if (this.dirtyFrom < 0) return;
    const n = this.dirtyTo - this.dirtyFrom + 1;
    for (const [a, w] of [[this.spawn, 3], [this.vel, 3], [this.meta, 4]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.dirtyFrom * w, n * w);
      a.needsUpdate = true;
    }
    this.dirtyFrom = this.dirtyTo = -1;
  }

  /** Live particles at `time` (CPU mirror of the shader's visibility test). */
  aliveAt(time: number): number {
    const m = this.meta.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      const age = time - m[i * 4];
      if (age >= 0 && age <= m[i * 4 + 1]) n++;
    }
    return n;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

export function createParticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "GpuParticles",
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: new THREE.Vector3() },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uPixelScale: { value: 600 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aVel;
      attribute vec4 aMeta;
      uniform float uTime;
      uniform vec3 uWind;
      uniform float uPixelScale;
      varying float vT;
      varying float vKind;
      void main() {
        float age = uTime - aMeta.x;
        float life = aMeta.y;
        vT = age / max(life, 1e-3);
        vKind = aMeta.w;
        if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
        // Drag: velocity decays as exp(-k t); displacement is its integral.
        float k = vKind > 1.5 ? 0.25 : 1.8;
        float travel = (1.0 - exp(-k * age)) / k;
        float gravity = vKind < 0.5 ? -0.25 : vKind < 1.5 ? -4.5 : vKind < 2.5 ? 0.08 : 0.35;
        vec3 p = position + aVel * travel + vec3(0.0, gravity * age * age * 0.5, 0.0) + uWind * age;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float grow = vKind > 1.5 ? (0.6 + vT * 1.2) : (0.35 + vT * 1.9);
        gl_PointSize = aMeta.z * grow * uPixelScale / max(1.0, -mv.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      varying float vT;
      varying float vKind;
      void main() {
        vec2 c = gl_PointCoord * 2.0 - 1.0;
        float r = dot(c, c);
        if (r > 1.0) discard;
        float soft = (1.0 - r) * (1.0 - r);
        float fade = smoothstep(0.0, 0.12, vT) * (1.0 - smoothstep(0.55, 1.0, vT));
        vec3 col; float a;
        if (vKind < 0.5) { col = vec3(0.62, 0.53, 0.40); a = 0.38; }       // dust
        else if (vKind < 1.5) { col = vec3(0.9, 0.93, 0.96); a = 0.55; }   // spray
        else if (vKind < 2.5) { col = vec3(0.9, 0.93, 0.96); a = 0.12; }   // mist
        else { col = vec3(0.78, 0.78, 0.8); a = 0.3; }                     // tyre smoke
        gl_FragColor = vec4(col * uLight, a * soft * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
