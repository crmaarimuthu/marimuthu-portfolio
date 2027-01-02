import * as THREE from "three";

/**
 * Percentage-closer soft shadows for three r185's hardware-compare PCF.
 *
 * r185 samples PCF shadow maps through a `sampler2DShadow` (depth compare),
 * so the classic PCSS blocker search (reading raw depths) is not possible
 * and drei's SoftShadows patch no longer applies. This variant estimates the
 * average blocker distance from comparison results instead: the search
 * region is tested at four receiver-depth offsets (0, D/4, D/2, D), which
 * gives the cumulative distribution of blocker distance; its integral is
 * the mean blocker distance. The penumbra is that distance times the
 * light's angular size, and the final filter is a Vogel disk of that
 * radius (12 hardware-filtered taps).
 *
 * Switching: the branch is chosen per light by the dynamic `shadowRadius`
 * uniform. `radius >= 100` means PCSS with
 * `penumbraScale = (radius - 100) / 1000` (UV per depth unit). Below 100
 * the stock PCF code runs unchanged. Toggling therefore never recompiles.
 *
 * Installed once at module load, before any program compiles.
 */
const PCF_SIGNATURE = "float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {";

const PCSS_FUNCTION = /* glsl */ `
		float getShadowPCSS( sampler2DShadow shadowMap, vec2 shadowMapSize, float penumbraScale, vec4 shadowCoord ) {
			vec2 texel = vec2( 1.0 ) / shadowMapSize;
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			// Blocker search: up to D depth units (~20 m for the sun's 263 m range).
			const float D = 0.08;
			float searchR = 16.0 * texel.x;
			float l0 = 0.0, l1 = 0.0, l2 = 0.0, l3 = 0.0;
			for ( int i = 0; i < 8; i ++ ) {
				vec2 p = shadowCoord.xy + vogelDiskSample( i, 8, phi ) * searchR;
				l0 += texture( shadowMap, vec3( p, shadowCoord.z ) );
				l1 += texture( shadowMap, vec3( p, shadowCoord.z - D * 0.25 ) );
				l2 += texture( shadowMap, vec3( p, shadowCoord.z - D * 0.5 ) );
				l3 += texture( shadowMap, vec3( p, shadowCoord.z - D ) );
			}
			// Fraction of the region blocked by something at least d closer to the light.
			float b0 = 1.0 - l0 / 8.0, b1 = 1.0 - l1 / 8.0, b2 = 1.0 - l2 / 8.0, b3 = 1.0 - l3 / 8.0;
			if ( b0 < 0.01 ) return 1.0;
			float meanD = ( D * 0.125 * ( b0 + b1 ) + D * 0.125 * ( b1 + b2 ) + D * 0.25 * ( b2 + b3 ) + D * 0.5 * b3 ) / b0;
			float radius = clamp( meanD * penumbraScale, 1.0 * texel.x, 20.0 * texel.x );
			float phi2 = phi + 1.7;
			float s = 0.0;
			for ( int i = 0; i < 12; i ++ ) {
				s += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 12, phi2 ) * radius, shadowCoord.z ) );
			}
			return s / 12.0;
		}
`;

const PCSS_DISPATCH = /* glsl */ `
			if ( shadowRadius >= 100.0 ) {
				vec4 sc = shadowCoord;
				sc.xyz /= sc.w;
				sc.z += shadowBias;
				bool inside = sc.x >= 0.0 && sc.x <= 1.0 && sc.y >= 0.0 && sc.y <= 1.0 && sc.z <= 1.0;
				float lit = inside ? getShadowPCSS( shadowMap, shadowMapSize, ( shadowRadius - 100.0 ) / 1000.0, sc ) : 1.0;
				return mix( 1.0, lit, shadowIntensity );
			}
`;

let installed: boolean | null = null;

/** Patches the shadow chunk once. Returns false if r185's PCF code was not found. */
export function installPcss(): boolean {
  if (installed !== null) return installed;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const at = chunk.indexOf(PCF_SIGNATURE);
  if (at < 0) {
    installed = false;
    return false;
  }
  THREE.ShaderChunk.shadowmap_pars_fragment =
    chunk.slice(0, at) + PCSS_FUNCTION + PCF_SIGNATURE + PCSS_DISPATCH + chunk.slice(at + PCF_SIGNATURE.length);
  installed = true;
  return true;
}

export function pcssInstalled(): boolean {
  return installed === true;
}

/**
 * Shadow radius value that selects PCSS for an orthographic (directional)
 * shadow camera: penumbra(UV) = blockerDepth(0..1) * depthRange * tan(a) / width.
 */
export function pcssShadowRadius(cam: THREE.OrthographicCamera, lightAngularRadius = 0.03): number {
  const depthRange = cam.far - cam.near;
  const width = cam.right - cam.left;
  const penumbraScale = (depthRange * lightAngularRadius) / width;
  return 100 + penumbraScale * 1000;
}

installPcss();
