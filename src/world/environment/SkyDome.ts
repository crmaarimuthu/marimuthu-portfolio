import * as THREE from "three";

/**
 * Night sky + procedural cloud layer, drawn as a transparent dome over the
 * Preetham sky. Clouds are fBm value noise projected onto a slab at
 * cloud altitude, with a short march toward the sun for self-shadowing
 * (`steps` light samples). It is a 2.5D cloud layer — not a full
 * volumetric ray-marched cloudscape — chosen for integrated-GPU budgets.
 */
export function createSkyDomeMaterial(octaves: number, lightSteps: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: "SkyDome",
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uNight: { value: 0 },
      uCover: { value: 0.3 },
      uWind: { value: new THREE.Vector2(0.004, 0.0015) },
      uCloudBright: { value: new THREE.Color(1, 1, 1) },
      uCloudDark: { value: new THREE.Color(0.55, 0.6, 0.68) },
    },
    defines: { OCTAVES: Math.max(0, octaves), LIGHT_STEPS: Math.max(0, lightSteps) },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uCover;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor, uCloudBright, uCloudDark;
      uniform vec2 uWind;
      varying vec3 vDir;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < OCTAVES; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
        return s;
      }
      float density(vec2 p) {
        float d = fbm(p);
        float threshold = mix(0.78, 0.38, uCover);
        return smoothstep(threshold, threshold + 0.28, d);
      }
      void main() {
        vec3 dir = normalize(vDir);
        vec4 col = vec4(0.0);
        // Stars + faint night gradient (fade out at dawn, hidden by clouds).
        if (uNight > 0.01 && dir.y > 0.0) {
          vec3 cell = floor(dir * 320.0);
          float star = step(0.9965, hash3(cell));
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.3 + hash3(cell + 7.0) * 40.0);
          float horizonFade = smoothstep(0.02, 0.25, dir.y);
          vec3 night = mix(vec3(0.012, 0.02, 0.045), vec3(0.002, 0.004, 0.012), dir.y);
          col.rgb = night + vec3(star * twinkle * horizonFade * 1.6);
          col.a = uNight * 0.97;
        }
        #if OCTAVES > 0
        if (dir.y > 0.015) {
          // Project onto a cloud slab at ~1.5 km altitude.
          vec2 p = dir.xz / (dir.y + 0.08) * 1.6 + uWind * uTime * 60.0;
          float d = density(p);
          if (d > 0.002) {
            float light = 1.0;
            #if LIGHT_STEPS > 0
              vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.08;
              float occl = 0.0;
              for (int i = 1; i <= LIGHT_STEPS; i++) occl += density(p + toSun * float(i));
              light = exp(-occl * 1.4 / float(LIGHT_STEPS));
            #endif
            float sunUp = clamp(uSunDir.y * 4.0 + 0.3, 0.0, 1.0);
            float silver = pow(max(dot(dir, uSunDir), 0.0), 12.0) * 0.6;
            vec3 lit = mix(uCloudDark, uCloudBright * uSunColor, light) * mix(0.08, 1.0, sunUp) + silver * uSunColor * sunUp;
            float alpha = d * smoothstep(0.015, 0.18, dir.y);
            col.rgb = mix(col.rgb, lit, alpha);
            col.a = max(col.a, alpha);
          }
        }
        #endif
        gl_FragColor = col;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
