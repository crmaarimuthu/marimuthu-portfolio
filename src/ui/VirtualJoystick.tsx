"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { normalizeJoystickDelta } from "./joystickMath";

const RADIUS = 66;

/**
 * Thumbstick stays under the user's thumb. Pointer capture keeps it moving
 * even if the finger slides outside the visual ring; releasing, hiding the tab,
 * or unmounting always clears the input to prevent stuck walking/driving.
 */
export function VirtualJoystick({ onChange }: { onChange: (x: number, y: number) => void }) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerId = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const reset = () => {
      pointerId.current = null;
      onChangeRef.current(0, 0);
      setKnob({ x: 0, y: 0 });
      setActive(false);
    };
    const onVisibility = () => {
      if (document.hidden) reset();
    };
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", onVisibility);
      onChangeRef.current(0, 0);
    };
  }, []);

  function update(e: ReactPointerEvent<HTMLDivElement>) {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const vector = normalizeJoystickDelta(dx, dy, RADIUS);
    setKnob({ x: vector.x * RADIUS, y: -vector.y * RADIUS });
    onChangeRef.current(vector.x, vector.y);
  }

  function start(e: ReactPointerEvent<HTMLDivElement>) {
    if (pointerId.current !== null || e.button > 0) return;
    pointerId.current = e.pointerId;
    setActive(true);
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    update(e);
  }

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (pointerId.current !== e.pointerId) return;
    e.preventDefault();
    update(e);
  }

  function stop(e: ReactPointerEvent<HTMLDivElement>) {
    if (pointerId.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointerId.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChangeRef.current(0, 0);
  }

  return (
    <div
      ref={baseRef}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      role="group"
      aria-label="Move: drag the left joystick"
      style={{
        width: RADIUS * 2,
        height: RADIUS * 2,
        borderRadius: "50%",
        position: "relative",
        touchAction: "none",
        userSelect: "none",
        background: "radial-gradient(circle,rgba(67,225,220,.15),rgba(6,18,38,.72) 72%)",
        border: "2px solid rgba(104,240,231,.55)",
        boxShadow: "0 0 28px rgba(27,218,218,.15),inset 0 0 26px rgba(84,190,228,.14)",
        backdropFilter: "blur(10px)",
      }}
    >
      <div style={{ position: "absolute", inset: 15, border: "1px dashed rgba(143,241,243,.3)", borderRadius: "50%", pointerEvents: "none" }} />
      <div style={{
        position: "absolute", left: "50%", top: "50%", width: 58, height: 58,
        borderRadius: "50%", transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
        background: "radial-gradient(circle at 30% 25%,#78f8f0,#14789b 80%)",
        border: "2px solid #a9fffd", boxShadow: "0 3px 18px #041a31,0 0 22px rgba(60,244,231,.45)",
        pointerEvents: "none", transition: active ? "none" : "transform 100ms ease-out",
      }} />
      <span style={{ position: "absolute", bottom: -24, left: 0, width: "100%", textAlign: "center", fontSize: 10, letterSpacing: 2, fontWeight: 700, color: "#b8edeb", pointerEvents: "none" }}>MOVE</span>
    </div>
  );
}
