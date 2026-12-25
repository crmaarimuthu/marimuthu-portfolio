"use client";

import { useEffect } from "react";
import type { InputManager } from "./InputManager";

/** Prevent stuck movement on blur and avoid stealing shortcuts from overlays. */
export function useKeyboardInput(inputManager: InputManager) {
  useEffect(() => {
    function isEditable(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      return Boolean(el?.closest?.('input,textarea,select,[contenteditable="true"],[role="textbox"]'));
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (isEditable(e.target)) return;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      inputManager.handleKeyDown(e.code);
    }
    function handleKeyUp(e: KeyboardEvent) {
      inputManager.handleKeyUp(e.code);
    }
    function resetInput() {
      inputManager.reset();
    }
    function onVisibility() {
      if (document.hidden) resetInput();
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", resetInput);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", resetInput);
      document.removeEventListener("visibilitychange", onVisibility);
      inputManager.reset();
    };
  }, [inputManager]);
}
