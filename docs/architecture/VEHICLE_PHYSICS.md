# Vehicle physics

This document covers the source, the specs, what is and is not modelled, and the tests. The
motorcycle has its own page: `MOTORCYCLE_PHYSICS.md`.
`PHYSICS_AND_CONTROLS.md` covers the coordinate frame and the input mapping.

## Model (`src/vehicles/vehiclePhysics.ts`, pure TypeScript)

- **Chassis:** a planar dynamic bicycle model (single track), integrated at a fixed 120 Hz step
  (`FixedStepper` in CityVehicles, with interpolation for rendering).
  - Frames: forward = (sin h, cos h). Lateral velocity and yaw rate are positive to the right.
  - Below about 4 m/s it blends into the kinematic bicycle model, where slip angles are
    ill-conditioned.
- **Tyres:** lateral force from the slip angle, saturated smoothly at μ·Fz (tanh curve). A
  friction circle on each axle shares the grip between drive, braking and cornering.
- **Load transfer:** longitudinal weight transfer from acceleration (`mass × accel × cgHeight /
  wheelbase`). Braking loads the nose; lifting off loosens the rear.
- **Powertrain:**
  - engine torque curve
  - automatic gearbox with hysteresis (up at 92 % of redline, down at 38 %)
  - 0.32 s shift with a torque dip while the clutch is open
  - rev limiter
  - drivetrain efficiency 0.85
  - governors for forward and reverse top speed
  - reverse gear, or rider push-back for the motorcycle
- **Traction and stability control:** drive force on a driven axle is cut so the cornering force
  that axle needs keeps priority. The handbrake is exempt, so drifts still work.
- **Brakes:**
  - split 60/40 front/rear
  - the handbrake locks the rear: brake force, plus rear lateral grip reduced to 38 %
  - engine braking when off-throttle
  - braking never reverses the vehicle by itself
- **Resistance:** aerodynamic drag (∝ u²) and rolling resistance.
- **Steering:** rate-limited and speed-sensitive, with a faster return to centre.
- **Collisions:** swept test against the collision walls, then a contact response: the normal
  velocity is reflected with restitution and tangential friction is applied, instead of zeroing
  the speed. The walls are axis-aligned or oriented boxes (`setOrientedWall`); parked and traffic
  cars are oriented boxes of their measured size.

## Specs

| Spec | Used by | Mass | Drive | Torque | Top / reverse speed (m/s) |
|---|---|---|---|---|---|
| `CAR_SPEC` | sedan, SUV, taxi, van | 1450 kg | FWD | 300 N·m | 38 / 7 |
| `SPORTS_CAR_SPEC` | concept, police | 1380 kg | RWD | 470 N·m | 50 / 8 |
| `TRUCK_SPEC` | pickup, box truck | 4200 kg | RWD | 750 N·m | 27 / 5 |
| `MOTORCYCLE_SPEC` | motorcycle | 270 kg | RWD | 105 N·m | 45 / 2 (paddled) |

Four specs cover nine models. The SUV and the van share the sedan's numbers, so they drive
alike. Per-model specs are not done.

## Ground

- `vehicleGround.ts`: every vehicle body sits on the mean terrain height under its four wheels
  (0.36 × length ahead and behind, the track apart). It is pitched and rolled to the slope between
  them and eased in at rate 8/s.
- Before this, vehicles were drawn at y = 0. The flat plateau ends at |x| = 150 m, the drivable
  bound is 158 m, and the hills have risen about 0.5 m by then (measured 0.46–0.52 m); the beach
  falls to −0.36 m at z = 116. Vehicles sank into the hillside, with 904 audit samples of
  "vehicle occluded by terrain".
- The camera pivot follows `vehicleRuntime.y`.

## Not modelled

- Slopes in the driving model: it is planar, so there is no gravity along a slope and no speed
  change uphill; the ground fit above is visual.
- Spring-damper suspension and per-wheel ground contact: body pitch and roll (brake dive, cornering
  roll) are visual only.
- Per-wheel longitudinal slip, differential, ABS and engine inertia.
- Damage, fuel.

## Verification

- Unit: `vehiclePhysics.test.ts`, 29 tests, including:
  - steering signs, reverse cap and braking that does not reverse
  - weight transfer and traction-control regressions for RWD, FWD and the truck
  - contact response
  - the motorcycle paddle-back
- Browser (`npm run test:world`): "steer right turns right", "steer left turns left" and
  "handbrake stops the car".
- Play audit (`tools/world-play-audit.mjs`), for every vehicle:
  - forward distance and speed over 2.5 s
  - reverse speed
  - left and right turn angles
  - the road circuit's top speed
  - brake and handbrake
  - results in `docs/testing/audit/after-fix/report.json` → `vehicles.<id>.drives`
