import * as THREE from "three";

/**
 * Night sky + procedural cloud layer, drawn as a transparent dome over the
 * Preetham sky. Clouds are fBm value noise projected onto a slab at
 * cloud altitude, with a short march toward the sun for self-shadowing
 * (`steps` light samples): a 2.5D layer for integrated-GPU budgets.
 *
 * With `marchSteps > 0` (HIGH/ULTRA) and `uMarch = 1`, clouds are instead
 * ray-marched through a 1.2–2.6 km slab: density = 2D fBm coverage shaped
 * by a height profile and eroded by 3D value noise; lighting is Beer–Lambert
 * transmittance with a 3-sample march toward the sun, a powder term and a
 * dual-lobe Henyey-Greenstein phase. Limitations: no temporal reprojection
 * (full cost every frame), single scattering only, no cloud shadows on the
 * ground, camera always below the slab.
 */
export function createSkyDomeMaterial(octaves: number, lightSteps: number, marchSteps = 0): THREE.ShaderMaterial {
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
      uMarch: { value: marchSteps > 0 ? 1 : 0 },
    },
    defines: { OCTAVES: Math.max(0, octaves), LIGHT_STEPS: Math.max(0, lightSteps), MARCH_STEPS: Math.max(0, marchSteps) },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // at the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uNight, uCover, uMarch;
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
      #if MARCH_STEPS > 0
      float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        vec3 u = f * f * (3.0 - 2.0 * f);
        float n000 = hash3(i), n100 = hash3(i + vec3(1, 0, 0)), n010 = hash3(i + vec3(0, 1, 0)), n110 = hash3(i + vec3(1, 1, 0));
        float n001 = hash3(i + vec3(0, 0, 1)), n101 = hash3(i + vec3(1, 0, 1)), n011 = hash3(i + vec3(0, 1, 1)), n111 = hash3(i + vec3(1, 1, 1));
        return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
      }
      // Domain rotation between octaves hides the axis-aligned value-noise grid.
      float fbmRot(vec2 p) {
        float a = 0.5, s = 0.0;
        mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < OCTAVES + 1; i++) { s += a * noise(p); p = r * p * 2.07 + vec2(1.7, 9.2); a *= 0.5; }
        return s;
      }
      const mat3 ROT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
      float hgPhase(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566371 * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
      // q in km, camera at the origin.
      float cloudDensity(vec3 q) {
        float h = (q.y - 1.2) / 1.4;
        if (h < 0.0 || h > 1.0) return 0.0;
        float base = fbmRot(q.xz * 0.9 + uWind * uTime * 60.0);
        float threshold = mix(0.78, 0.38, uCover);
        float cov = smoothstep(threshold, threshold + 0.3, base);
        // Cumulus shape: denser cells grow taller, with rounded tops.
        float top = 0.2 + 0.8 * cov;
        float profile = smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(top * 0.55, top, h));
        float d = cov * profile;
        vec3 qr = ROT3 * q;
        d -= (noise3(qr * 3.1 + vec3(uTime * 0.01, 0.0, uTime * 0.004)) * 0.6 + noise3(ROT3 * qr * 7.3) * 0.25) * 0.45 * (1.0 - d);
        return clamp(d, 0.0, 1.0);
      }
      vec4 marchClouds(vec3 dir) {
        float t0 = 1.2 / dir.y;
        float t1 = min(2.6 / dir.y, 30.0);
        if (t0 > 30.0) return vec4(0.0);
        float dt = (t1 - t0) / float(MARCH_STEPS);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float mu = dot(dir, uSunDir);
        float phase = mix(hgPhase(mu, 0.65), hgPhase(mu, -0.2), 0.35);
        float sunUp = clamp(uSunDir.y * 4.0 + 0.3, 0.0, 1.0);
        float T = 1.0;
        vec3 L = vec3(0.0);
        for (int i = 0; i < MARCH_STEPS; i++) {
          vec3 q = dir * (t0 + (float(i) + jitter) * dt);
          float d = cloudDensity(q);
          if (d < 0.01) continue;
          float od = 0.0;
          for (int j = 1; j <= 3; j++) od += cloudDensity(q + uSunDir * 0.16 * float(j));
          float beer = exp(-od * 1.6);
          float powder = 1.0 - exp(-d * 5.0);
          vec3 direct = uCloudBright * uSunColor * beer * (0.55 + 0.45 * powder) * (0.5 + phase * 3.0);
          vec3 ambient = uCloudDark * (0.55 + 0.45 * (q.y - 1.2) / 1.4);
          vec3 lit = (direct + ambient) * mix(0.08, 1.0, sunUp);
          float a = exp(-d * 3.2 * dt);
          L += T * (1.0 - a) * lit;
          T *= a;
          if (T < 0.03) break;
        }
        float alpha = (1.0 - T) * smoothstep(0.02, 0.12, dir.y);
        return vec4(L / max(1.0 - T, 1e-3), alpha);
      }
      #endif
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
        #if MARCH_STEPS > 0 && OCTAVES > 0
        if (uMarch > 0.5) {
          if (dir.y > 0.02) {
            vec4 c = marchClouds(dir);
            col.rgb = mix(col.rgb, c.rgb, c.a);
            col.a = max(col.a, c.a);
          }
          gl_FragColor = col;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        #endif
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
