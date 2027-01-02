"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import type { InputManager } from "@/engine/input/InputManager";

/**
 * Desktop mouse-look via the Pointer Lock API: clicking the canvas
 * requests pointer lock; while locked, `mousemove`'s `movementX/Y`
 * feed `InputManager.addLookDelta`, consumed by CameraController for
 * full 360-degree orbit. The browser itself releases pointer lock on
 * Escape — no extra handling needed for that.
 *
 * `enabled=false` (workstation mode, an open dialogue, or a 2D
 * fallback) actively exits pointer lock so the real cursor is usable
 * for UI — see docs/PLAYER_SYSTEM.md "Mouse look".
 */
export function MouseLookController({
  inputManager,
  enabled,
  onUnexpectedUnlock,
}: {
  inputManager: InputManager;
  enabled: boolean;
  /** Pointer lock released by the browser (Esc) rather than by us → pause. */
  onUnexpectedUnlock?: () => void;
}) {
  const { gl } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;

    if (!enabled) {
      if (document.pointerLockElement === canvas) {
        document.exitPointerLock();
      }
      return;
    }

    function requestLock() {
      if (document.pointerLockElement !== canvas) {
        // Legacy Safari implementations return void, while Chromium
        // returns a Promise; never call .catch on an undefined result.
        try {
          const pending = canvas.requestPointerLock();
          pending?.catch?.(() => {
            // Another click can retry after a rejected lock request.
          });
        } catch {
          // Unsupported or transiently disallowed: keep keyboard/touch usable.
        }
      }
    }

    function handleMouseMove(e: MouseEvent) {
      if (document.pointerLockElement !== canvas) return;
      inputManager.addLookDelta(e.movementX, e.movementY);
    }

    let wasLocked = document.pointerLockElement === canvas;
    function handleLockChange() {
      const locked = document.pointerLockElement === canvas;
      // Chrome consumes the Esc keydown that releases pointer lock, so the
      // release itself is the "pause" signal while the world is active.
      if (wasLocked && !locked) onUnexpectedUnlock?.();
      wasLocked = locked;
    }

    canvas.addEventListener("click", requestLock);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("pointerlockchange", handleLockChange);

    return () => {
      canvas.removeEventListener("click", requestLock);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("pointerlockchange", handleLockChange);
    };
  }, [gl, inputManager, enabled, onUnexpectedUnlock]);

  return null;
}
