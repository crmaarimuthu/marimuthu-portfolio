# Physics and controls

## Coordinate frame (single source: `player/cameraBasis.ts`)

| Quantity | Formula |
|---|---|
| Heading `h` | 0 faces +Z (north) |
| Forward | `(sin h, cos h)` |
| Right | `(−cos h, sin h)`, which is −X at `h = 0` (east = −X) |
| Turning right | heading **decreases** |

The baseline mixed these conventions: A and D moved the player the wrong
way, and steering was mirrored. Every system now uses this one frame,
and the unit tests check it per direction.

## Input (`engine/input/`)

- `keyBindings.ts`
  - Rebindable action map keyed by `KeyboardEvent.code` (physical keys, so it is layout-independent).
  - Persisted under `portfolio.keyBindings.v1` and sanitised on load.
  - `rebind()` takes the key away from any other action and never leaves an action unbound.
- `InputManager.ts`
  - Merges keyboard, the virtual joystick and touch-look, and the Gamepad API (standard mapping, radial deadzone) into one `InputState`.
  - Diagonal input is normalised.
  - OS key auto-repeat is ignored for one-shot actions.
- `useKeyboardInput.ts`
  - Ignores key-downs aimed at `input`, `textarea`, `select`, contenteditable elements and `role="textbox"`. Key-ups always release.
  - Clears all held keys on window `blur` and on `visibilitychange`, which prevents "stuck W".
- `GameHud` rebinding
  - Uses a capture-phase listener with `stopImmediatePropagation`, so the key pressed while rebinding never reaches gameplay.
  - Esc cancels the rebind. The pause key cannot be rebound.

### Default bindings

| Action | Keys |
|---|---|
| Move / throttle–brake / steer | W A S D, arrows |
| Sprint | Shift |
| Walk | Alt |
| Jump / handbrake | Space |
| Crouch (toggle) | C |
| Interact / enter–exit vehicle | E |
| Context action (sit, stand) | F |
| Camera | V |
| Map | M |
| Pause | Esc, P |
| Reset camera | R |
| Horn | H |
| Headlights | L |

## Character (`player/playerMovement.ts`)

Pure, unit-tested functions.

- **Speeds** (m/s): crouch 1.35, walk 1.6, run 3.9, sprint 6.4.
- **Movement**: camera-relative, with acceleration 9 and deceleration 12, air control 0.18, gravity −20 and jump speed 6.
- **Steps**: step-up 0.4 m and step-down 0.35 m.
- **Collision**: slides along AABB contacts (`slideVelocityAlongContact`).
- **Animation states**: `animationState.ts` covers idle, walk, sit, work and celebrate.
- **Not built**:
  - one walk clip is time-scaled; there is no blend tree
  - no IK
  - no stairs-specific handling beyond step-up
  - no swimming, climbing or ragdoll

## Vehicles (`vehicles/vehiclePhysics.ts`)

Planar **dynamic bicycle model**, pure TypeScript, run at 1/120 s
internal steps:

- Slip-angle tyre forces saturated at μ·Fz, with a friction circle on the driven axle.
- Longitudinal load transfer.
- Yaw inertia, aerodynamic drag and rolling resistance.
- Engine torque curve, automatic gearbox, rev limiter and reverse.
- Handbrake: rear lock with reduced rear grip.
- Traction control:
  - Engine force on a driven axle is capped so that axle's cornering
    demand keeps priority, as a production TCS/ESC does.
  - Without it, full throttle in first gear used the whole friction
    circle: the RWD concept car spun at about 1.5 rad/s, and an FWD sedan
    did not steer at all. The browser check caught this.
  - The handbrake is exempt, so drifts still work.
- Speed-sensitive, rate-limited steering.
- Below ~4 m/s it blends into a kinematic bicycle model.

| Spec | Used by | Mass | Drive | Top speed |
|---|---|---|---|---|
| `CAR_SPEC` | sedan, SUV, taxi, van | 1450 kg | FWD | 38 m/s |
| `SPORTS_CAR_SPEC` | sports sedan, hot hatch, police, race | 1380 kg | RWD | 50 m/s |
| `TRUCK_SPEC` | delivery, truck | 4200 kg | RWD | 27 m/s |
| `MOTORCYCLE_SPEC` | motorcycle | 270 kg | RWD | 45 m/s |

- **Motorcycle**: `motorcycleLean(state)` rolls the bike around the tyre contact line.
- **Visual body motion**: brake dive and squat, and body roll.
- **Suspension**: there are no suspension springs. Pitch and roll are visual only, and an SUV uses the car spec.
- **Collisions**: AABB contact response with walls, buildings and traffic.

## Cameras (`player/CameraController.tsx`)

On foot:

- third-person orbit, with zoom from 1.8 to 9 m, shoulder offset and collision pull-in
- first person (V)
- a cinematic idle drift after several seconds without input, skipped when reduced motion is set

In vehicles, V cycles through three cameras, all with speed-dependent FOV:

- chase
- far chase
- hood

There is no free orbit or photo-mode camera.

## Verification

- **Unit tests**:
  - `playerMovement` (30)
  - `vehiclePhysics` (28). These include traction-control regressions
    that replay the browser input (W, then W+D, then W+A) for the RWD,
    FWD and truck specs.
  - `InputManager` (17)
  - `keyBindings` (10). Writing these exposed a bug: rebinding a key could leave another action with no key at all. Now fixed, the stolen action swaps to the rebound action's old key.
- **Browser** (`npm run test:world`):
  - W/A/S/D move the player camera-relative with alignment 1.000
  - steering right and left is checked by sign. The car is first placed
    on open ground (`placeDrivenVehicle`), and each steer is held until the
    heading moves, so the check measures direction, not frame rate, and a
    parked car cannot get in the way.
  - the handbrake stops the car: Space is held until the speed drops below
    0.5 m/s, for at most 6 s
  - holding W while paused moves the player 0 m

Results are in `docs/testing/TEST_REPORT.md`.
