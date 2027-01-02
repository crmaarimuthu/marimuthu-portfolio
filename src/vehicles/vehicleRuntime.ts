/**
 * Read-only per-frame view of the player's vehicle for camera, HUD,
 * audio and debugging. Written by CityVehicles; never triggers renders.
 */
export const vehicleRuntime = {
  drivingId: null as string | null,
  model: null as string | null,
  speed: 0,
  rpm: 0,
  gear: 1,
  redlineRpm: 7000,
  idleRpm: 900,
  tireSlip: 0,
  throttle: 0,
  braking: false,
  handbrake: false,
  steerAngle: 0,
  x: 0,
  /** Ground height under the driven vehicle (see vehicleGround.ts). */
  y: 0,
  z: 0,
  heading: 0,
  headlights: false,
};
