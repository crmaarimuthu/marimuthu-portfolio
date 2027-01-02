"use client";

import Link from "next/link";
import { useState } from "react";
import type { QualityLevel } from "@/config/quality";
import { useAppStore } from "@/state/useAppStore";
import { useVehicleStore } from "@/state/useVehicleStore";
import { useOfficeStore } from "@/state/useOfficeStore";
import { useNpcStore } from "@/state/useNpcStore";
import { CITY_DESTINATIONS, useCityTravelStore } from "@/state/useCityTravelStore";
import "./cityOverlay.css";

/**
 * Overlay contains orientation, actual available controls, and a reliable
 * back link. It never intercepts scene pointer input outside its panels.
 */
export function CityOverlay({ qualityLevel }: { qualityLevel: QualityLevel }) {
  const driving = useVehicleStore((s) => s.drivingVehicleId !== null);
  const setQualityLevel = useAppStore((s) => s.setQualityLevel);
  const qualityOverridden = useAppStore((s) => s.qualityOverridden);
  const resetQualityOverride = useAppStore((s) => s.resetQualityOverride);
  const zone = useOfficeStore((s) => s.zone);
  const chairBusy = useOfficeStore((s) => s.chair.playerState !== "NORMAL");
  const dialogueActive = useNpcStore((s) => s.dialogue !== null);
  const currentProperty = useCityTravelStore((s) => s.currentProperty);
  const [menuOpen, setMenuOpen] = useState(false);
  const travelBlocked = driving || chairBusy || dialogueActive;
  const currentName = currentProperty ? CITY_DESTINATIONS.find((p) => p.id === currentProperty)?.label : null;
  return (
    <div className="city-shell" aria-label="Interactive city interface">
      <header className="city-topbar">
        <Link href="/" className="city-exit" aria-label="Return to portfolio">← PORTFOLIO</Link>
        <div className="city-brand"><span className="city-live-dot" /> MARIMUTHU <span className="city-brand-muted">/ WORLD</span></div>
        <label className="city-quality" aria-label="Graphics quality">
          GRAPHICS
          <select value={qualityOverridden ? qualityLevel : "AUTO"}
            aria-label="Select graphics quality"
            onChange={(event) => {
              const v = event.target.value;
              if (v === "AUTO") resetQualityOverride();
              else setQualityLevel(v as QualityLevel, true);
            }}
            className="city-graphics-select">
            <option value="AUTO">AUTO · {qualityLevel}</option>
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="ULTRA">ULTRA</option>
          </select>
        </label>
      </header>
      <div className="city-fast-travel">
        <button type="button" className="city-fast-travel-toggle"
          disabled={travelBlocked} aria-expanded={menuOpen && !travelBlocked}
          aria-controls="city-destinations"
          onClick={() => setMenuOpen((open) => !open)}>
          EXPLORE DISTRICTS
        </button>
        {menuOpen && !travelBlocked && (
          <nav id="city-destinations" className="city-destination-list" aria-label="Quick travel destinations">
            {CITY_DESTINATIONS.map((destination) => (
              <button key={destination.id} type="button" className="city-destination"
                onClick={() => {
                  useCityTravelStore.getState().requestTravel(destination.id);
                  setMenuOpen(false);
                }}>
                {destination.label}
              </button>
            ))}
          </nav>
        )}
      </div>
      <div className="city-location">
        <span className="city-loc-kicker">CURRENT LOCATION</span>
        <strong>{currentName ? currentName.toUpperCase() : zone === "exterior" ? "OPEN CITY" : zone.replace(/([A-Z])/g, " $1").toUpperCase()}</strong>
        <span className="city-loc-desc">{driving ? "VEHICLE MODE" : "FREE ROAM · ENGINEERING WORLD"}</span>
      </div>
      <div className="city-bottom-note" aria-hidden="true">
        <div className="city-compass">N <span>✦</span></div>
        <div className="city-bottom-text">EXPLORE · INTERACT · DISCOVER</div>
      </div>
    </div>
  );
}
