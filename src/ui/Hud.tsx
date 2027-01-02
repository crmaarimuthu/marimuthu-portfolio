"use client";

import { useEffect, type CSSProperties, type PointerEvent } from "react";
import type { InputManager } from "@/engine/input/InputManager";
import type { DeviceClass } from "@/state/useAppStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { useVehicleStore } from "@/state/useVehicleStore";
import { VirtualJoystick } from "./VirtualJoystick";
import { TouchLookArea } from "./TouchLookArea";

const INTENT_MOBILE_LABEL: Record<string, string> = {
  OPEN_DOOR: "OPEN",
  CLOSE_DOOR: "CLOSE",
  SIT_AT_CHAIR: "SIT",
  USE_WORKSTATION: "USE",
  EXIT_WORKSTATION: "EXIT",
  STAND_FROM_CHAIR: "STAND",
  TALK_TO_NPC: "TALK",
};

export function Hud({
  inputManager,
  deviceClass,
}: {
  inputManager: InputManager;
  deviceClass: DeviceClass;
}) {
  const isTouchDevice = deviceClass === "MOBILE" || deviceClass === "TABLET";
  const interactionPrompt = useOfficeStore((s) => s.interactionPrompt);
  const seated = useOfficeStore((s) => s.chair.playerState === "SEATED");
  // While the workstation IDE overlay is open, movement/interaction
  // controls are hidden — normal locomotion is already paused (the
  // player is SEATED), and the joystick/context-button footprint would
  // otherwise sit underneath the full-screen IDE panel. See
  // docs/WORKSTATION_IDE.md "Mobile input isolation".
  const workstationActive = useOfficeStore((s) => s.workstation.mode === "ACTIVE");
  // While a dialogue session is open, the DialogueUI overlay covers the
  // same screen region and movement is suspended (see PlayerCapsule) —
  // same rationale as workstation mode. See docs/DIALOGUE_SYSTEM.md
  // "Mobile dialogue".
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);
  const driving = useVehicleStore((s) => s.drivingVehicleId !== null);
  const nearbyVehicleLabel = useVehicleStore((s) => s.nearbyVehicleLabel);
  const exitNotice = useVehicleStore((s) => s.exitNotice);

  // Touch handlers must never leave "RUN" held when an overlay opens.
  useEffect(() => {
    return () => {
      inputManager.setMobileRunning(false);
      inputManager.setJoystick(0, 0);
    };
  }, [inputManager]);

  function stopRun(e: PointerEvent<HTMLButtonElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    inputManager.setMobileRunning(false);
  }

  if (workstationActive || dialogueActive) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        pointerEvents: "none",
        fontFamily: "system-ui, sans-serif",
        color: "#e7ebef",
      }}
    >
      {!isTouchDevice && (
        <div
          style={{
            position: "absolute",
            top: 105,
            left: 36,
            fontSize: 12,
            opacity: 0.88,
            lineHeight: 1.7,
            maxWidth: 410,
            padding: "15px 20px",
            borderRadius: 10,
            border: "1px solid rgba(125,225,225,.19)",
            background: "rgba(6,17,30,.62)",
            backdropFilter: "blur(10px)",
          }}
        >
          {driving ? (
            <div>W/S THROTTLE / BRAKE · A/D STEER · SPACE HANDBRAKE · E EXIT · L LIGHTS</div>
          ) : (
            <>
              <div>WASD MOVE · SHIFT SPRINT · ALT WALK · SPACE JUMP · C CROUCH · E INTERACT</div>
              <div>Walk to a parked vehicle and press E to drive</div>
            </>
          )}
          <div>CLICK SCENE TO LOOK · V CAMERA · M MAP · ESC PAUSE &amp; SETTINGS</div>
        </div>
      )}

      {!isTouchDevice && driving && (
        <div style={desktopPromptStyle} role="status">
          {exitNotice === "braking" ? "Stopping to get out…" : exitNotice === "blocked" ? "No room to get out here" : <>E &mdash; Exit Vehicle</>}
        </div>
      )}
      {!isTouchDevice && !driving && !nearbyVehicleLabel && interactionPrompt && (
        <div style={desktopPromptStyle}>E &mdash; {interactionPrompt.label}</div>
      )}
      {!isTouchDevice && !driving && nearbyVehicleLabel && (
        <div style={desktopPromptStyle}>E &mdash; {nearbyVehicleLabel}</div>
      )}
      {!isTouchDevice && seated && (
        <div style={{ ...desktopPromptStyle, bottom: 84 }}>F &mdash; Stand</div>
      )}

      {/* Rendered before the joystick/buttons below so it sits underneath
          them in stacking order — see TouchLookArea.tsx. */}
      {isTouchDevice && (
        <TouchLookArea onLookDelta={(dx, dy) => inputManager.addLookDelta(dx * 2.2, dy * 2.2)} />
      )}

      {isTouchDevice && (
        <div
          style={{
            position: "absolute",
            bottom: "max(64px, env(safe-area-inset-bottom))",
            left: "max(20px, env(safe-area-inset-left))",
            pointerEvents: "auto",
            zIndex: 3,
          }}
        >
          <VirtualJoystick onChange={(x, y) => inputManager.setJoystick(x, y)} />
        </div>
      )}

      {isTouchDevice && (
        <div
          style={{
            position: "absolute",
            bottom: "max(70px, env(safe-area-inset-bottom))",
            right: "max(20px, env(safe-area-inset-right))",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 14,
            pointerEvents: "auto",
            zIndex: 3,
          }}
        >
          <div style={{ display: "flex", gap: 12 }}>
            {!driving && (
              <>
                <button
                  type="button"
                  aria-label="Hold to sprint"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    inputManager.setMobileRunning(true);
                  }}
                  onPointerUp={stopRun}
                  onPointerCancel={stopRun}
                  onLostPointerCapture={() => inputManager.setMobileRunning(false)}
                  style={buttonStyle}
                >
                  SPRINT
                </button>
                <button type="button" aria-label="Jump" onPointerDown={() => inputManager.triggerJump()} style={buttonStyle}>
                  JUMP
                </button>
              </>
            )}
            {driving && (
              <button type="button" onPointerDown={(e) => { e.preventDefault(); inputManager.triggerInteract(); }} style={contextButtonStyle}>
                EXIT
              </button>
            )}
            {!driving && !nearbyVehicleLabel && interactionPrompt && (
              <button type="button" onPointerDown={(e) => { e.preventDefault(); inputManager.triggerInteract(); }} style={contextButtonStyle}>
                {INTENT_MOBILE_LABEL[interactionPrompt.intent] ?? "USE"}
              </button>
            )}
            {!driving && nearbyVehicleLabel && (
              <button type="button" onPointerDown={(e) => { e.preventDefault(); inputManager.triggerInteract(); }} style={contextButtonStyle}>
                DRIVE
              </button>
            )}
          </div>
          {seated && (
            <button type="button" onPointerDown={() => inputManager.triggerSitToggle()} style={contextButtonStyle}>
              STAND
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const buttonStyle: CSSProperties = {
  width: 72,
  height: 72,
  borderRadius: "22px",
  background: "linear-gradient(150deg,rgba(31,68,98,.95),rgba(9,24,48,.9))",
  border: "1px solid rgba(106,228,239,.65)",
  color: "#e8ffff",
  boxShadow: "inset 0 1px 1px rgba(255,255,255,.18),0 8px 26px rgba(0,0,0,.35)",
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: 0.9,
  touchAction: "none",
  userSelect: "none",
  WebkitTapHighlightColor: "transparent",
  backdropFilter: "blur(12px)",
};

const contextButtonStyle: CSSProperties = {
  ...buttonStyle,
  background: "linear-gradient(145deg,rgba(36,181,168,.88),rgba(10,81,104,.94))",
  border: "1px solid rgba(161,255,235,.86)",
  boxShadow: "0 0 22px rgba(13,212,192,.24),inset 0 1px 2px rgba(255,255,255,.18)",
  fontWeight: 800,
};

const desktopPromptStyle: CSSProperties = {
  position: "absolute",
  bottom: 48,
  left: "50%",
  transform: "translateX(-50%)",
  background: "rgba(11,13,16,0.72)",
  border: "1px solid rgba(255,255,255,0.2)",
  borderRadius: 6,
  padding: "6px 14px",
  fontSize: 13,
  fontWeight: 600,
  letterSpacing: 0.3,
};
