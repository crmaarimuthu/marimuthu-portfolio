import type * as THREE from "three";

/** Where a material's shader program stands. */
export type ProgramState = "ready" | "pending" | "gone";

export interface CompileWait {
  /** Settles once every program is ready or gone, or on cancel. Never rejects. */
  promise: Promise<void>;
  /** Stop polling (the owner unmounted); the promise settles. */
  cancel: () => void;
}

/**
 * Poll until no material is still compiling. A material whose program is
 * gone (disposed while the driver compiled) counts as done, and a state
 * check that throws counts as gone.
 */
export function waitForPrograms<T>(
  materials: Set<T>,
  state: (material: T) => ProgramState,
  schedule: (check: () => void) => unknown = (check) => window.setTimeout(check, 10),
): CompileWait {
  let cancelled = false;
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  const check = () => {
    if (cancelled) return;
    for (const m of [...materials]) {
      let s: ProgramState;
      try { s = state(m); } catch { s = "gone"; }
      if (s !== "pending") materials.delete(m);
    }
    if (materials.size === 0) resolve();
    else schedule(check);
  };
  check();
  return { promise, cancel: () => { cancelled = true; resolve(); } };
}

/**
 * `renderer.compileAsync`, made safe against disposal. three 0.185's own
 * poll reads `properties.get(material).currentProgram.isReady()`; when a
 * streamed region unmounts while its shaders compile, the material is
 * disposed, `currentProgram` is undefined and the poll throws from a
 * timer: a page error, and a promise that never settles (it held the
 * resolution governor for the rest of the session).
 */
export function compileSafely(gl: THREE.WebGLRenderer, object: THREE.Object3D, camera: THREE.Camera, target: THREE.Scene | null = null): CompileWait {
  const materials = gl.compile(object, camera, target);
  return waitForPrograms(materials, (m) => {
    const program = (gl.properties.get(m) as { currentProgram?: { isReady: () => boolean } }).currentProgram;
    if (!program) return "gone";
    return program.isReady() ? "ready" : "pending";
  });
}
