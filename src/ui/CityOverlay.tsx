"use client";

import Link from "next/link";
import type { QualityLevel } from "@/config/quality";
import { useVehicleStore } from "@/state/useVehicleStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import "./cityOverlay.css";

/**
 * Overlay contains orientation, actual available controls, and a reliable
 * back link. It never intercepts scene pointer input outside its panels.
 */
export function CityOverlay({ qualityLevel }: { qualityLevel: QualityLevel }) {
  const driving = useVehicleStore((s) => s.drivingVehicleId !== null);
  const zone = useOfficeStore((s) => s.zone);
  return (
    <div className="city-shell" aria-label="Interactive city interface">
      <header className="city-topbar">
        <Link href="/" className="city-exit" aria-label="Return to portfolio">← PORTFOLIO</Link>
        <div className="city-brand"><span className="city-live-dot" /> MARIMUTHU <span className="city-brand-muted">/ WORLD</span></div>
        <div className="city-quality">GRAPHICS {qualityLevel}</div>
      </header>
      <div className="city-location">
        <span className="city-loc-kicker">CURRENT LOCATION</span>
        <strong>{zone === "exterior" ? "OPEN CITY" : zone.replace(/([A-Z])/g, " $1").toUpperCase()}</strong>
        <span className="city-loc-desc">{driving ? "VEHICLE MODE" : "FREE ROAM · ENGINEERING WORLD"}</span>
      </div>
      <div className="city-bottom-note" aria-hidden="true">
        <div className="city-compass">N <span>✦</span></div>
        <div className="city-bottom-text">EXPLORE · INTERACT · DISCOVER</div>
      </div>
    </div>
  );
}
