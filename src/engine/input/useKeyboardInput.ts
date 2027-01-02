"use client";

import { useEffect } from "react";
import type { InputManager } from "./InputManager";

const PREVENT_DEFAULT = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "AltLeft", "Tab"]);

/**
 * Wires browser keyboard, wheel and Gamepad API events into InputManager.
 * - Keys typed into form fields/overlays never drive the player.
 * - Window blur / tab hide clears held keys (prevents "stuck W").
 * - Wheel zoom only counts when the wheel is over the 3D canvas.
 */
export function useKeyboardInput(inputManager: InputManager, canvas?: HTMLCanvasElement | null) {
  useEffect(() => {
    function isEditable(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      return Boolean(el?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]'));
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (isEditable(e.target)) return;
      // Ctrl/Meta chords belong to the browser (Ctrl+R, Ctrl+W...).
      if (e.ctrlKey || e.metaKey) return;
      if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
      inputManager.handleKeyDown(e.code);
    }
    function handleKeyUp(e: KeyboardEvent) {
      // Always release, even from editable targets, so no key stays latched.
      inputManager.handleKeyUp(e.code);
    }
    function handleWheel(e: WheelEvent) {
      if (canvas && e.target !== canvas) return;
      const notches = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;
      inputManager.addZoomDelta(Math.max(-3, Math.min(3, notches)));
    }
    function resetInput() {
      inputManager.reset();
    }
    function onVisibility() {
      if (document.hidden) resetInput();
    }

    if (typeof navigator !== "undefined" && typeof navigator.getGamepads === "function") {
      inputManager.setGamepadSource(() => navigator.getGamepads());
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("blur", resetInput);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("blur", resetInput);
      document.removeEventListener("visibilitychange", onVisibility);
      inputManager.setGamepadSource(null);
      inputManager.reset();
    };
  }, [inputManager, canvas]);
}
