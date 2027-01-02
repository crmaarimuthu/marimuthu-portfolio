# Vehicle lifecycle: getting in, driving, getting out

Status: implemented and verified in the browser (production build, Intel UHD 620, LOW).
The evidence is in the last section.

## Why

In the live audit of the earlier build (`docs/testing/audit/baseline`), the player's group was
`visible={!driving}`. All 1,230 driving samples therefore had no visible driver. Pressing E also
teleported the player out instantly. Section 3 of the master prompt asks for
`ON_FOOT → APPROACHING → ENTERING → DRIVING → EXITING → ON_FOOT`, a visible seated driver, and
a camera that never ends up inside the player or the vehicle.

## State machine (`src/vehicles/vehicleLifecycle.ts`, pure)

| Phase | Duration | What happens | Controls |
|---|---|---|---|
| `ON_FOOT` | — | normal movement; E gets in when the player is within 2.0 m of a vehicle's body (see "Which vehicle") | on foot |
| `APPROACHING` | path length / 1.8 m/s, at most 2.6 s (skipped if ≤ 0.05 s) | walks to the door (mount point), round the body's corners if needed, turning to the vehicle's heading over the last 25 % | none |
| `ENTERING` | car: door open 0.32 s + sit 0.62 s + door close 0.30 s; bike: mount 0.75 s | the door swings, then the hips move from the mount point onto the seat while the IK weight blends in | none (handbrake held) |
| `DRIVING` | until E | seated pose follows steering, lean and braking | vehicle |
| `EXITING` | the same as `ENTERING`, played backwards | out to the exit spot | none (handbrake held) |

- `stepLifecycle(state, dt)` carries leftover time across phases and returns the phases entered
  during the step.
- CityVehicles reacts to those phases: entering `ENTERING` puts the player in the vehicle store,
  and entering `ON_FOOT` teleports the player to the exit spot and clears the store.
- `lifecyclePose(state)` gives `seat`, `door`, `along`, `approach`, `walking`, `controls` and
  `attached`, all between 0 and 1 or boolean.
- Unit tests are in `vehicleLifecycle.test.ts`: 10 tests.

## Which vehicle, and the walk to its door

- `vehicleReach.ts`: reach is measured to the body footprint, an oriented rectangle of the
  measured half-width and half-length, not to the centre. E gets in within 2.0 m of the body;
  the closest body wins, ties go to the nearer centre.
  - The old 3.2 m centre radius failed in the 20-cycle audit (after-fix-2). The truck and the
    delivery truck were reached in 1 of 20 cycles each, because the 6.6 m delivery truck's ends
    are 3.3 m from its centre. my-car went to my-bike in 10 of 20 cycles, because the bike parked
    beside it had the nearer centre.
- `approachPath.ts`: if the straight line to the door crosses the body, the walk goes round one
  or two of its corners, 0.45 m out. It takes the shortest clear route; `pointAlongPath` moves at
  constant speed along it. `lifecycleRuntime.approachPath` holds the route.
- `CityVehicles.startEntry`: if another wall blocks the door side, the player gets in from where
  they stand.

## Anchors measured from the models (`tools/measure-vehicle-anchors.mjs`)

The far LODs (the only ones LOW loads) have no interiors. The anchors are therefore measured once
from the close GLBs into vehicle-group space and stored in `src/vehicles/vehicleAnchors.json`.
In that space, +Z is forward, +X is the vehicle's left (left-hand drive) and y = 0 is the ground.

- Cars:
  - steering-wheel centre and radius
  - hip = steering + (0, −0.33, −0.5)
    - the concept car's is the seat cushion + 0.1, because its wheel is central
  - pedals = hip height − 0.38, steering + 0.3 forward
  - driver-door hinge
  - mount = steering.x + 0.95 sideways
- Motorcycle:
  - grips at the fork top
  - hip on the hull top, 0.62 m behind the grips
  - footpegs at 42 % of the rear-wheel height
- Cars, hood camera: rays cast down the centre line find where the windscreen meets the bonnet
  (body top within 0.25 m of the steering wheel's height). The lens sits 0.3 m above that point;
  a cab-over front (the delivery truck) gets a lens just outside the windscreen at eye height.
  `hoodCamera(model)` in `seatTargets.ts`; the motorcycle keeps the default rig (1.22 m, 0.35 m
  ahead of the centre).
- Every model:
  - length, width, wheel track and roof height, used for collision and the camera

## Seated pose (`seatTargets.ts`, `PersonAvatar.tsx`, `twoBoneIK.ts`)

- **Hips:** placed on the seat by moving the avatar's visual root.
- **Spine:** pitch and roll are spread over `spine_01` and `spine_02`.
  - Cars recline −0.24 rad.
  - The bike tucks forward 0.7 rad.
  - Braking adds 0.12 rad.
  - On the bike the rider rolls 0.35 × the bike's lean.
- **Legs:** analytic two-bone IK (law of cosines; the pole sets the bend plane), with the knee
  pole forward and up.
- **Arms:** analytic two-bone IK, with the elbow pole out and down.
  - Car hands sit on the wheel rim at ±58° from the top.
  - The rim is tilted 0.4 rad and turns with `steeringWheelRotation(steer)`: ratio 3.2, at most
    2 rad.
  - Bike grips rotate about the steering head by −steer.
- **Attachment:** the rider is placed rigidly from the vehicle group's `matrixWorld` in the same
  frame, so the pose is consistent whatever order the frame callbacks run in.

## Doors and steering wheel (`realisticCar.ts`)

The driver door (`Door_FL`, `Door_L`, `BodyDoorL*`) and the steering wheel are split off into their
own pivots: the door at its front outer hinge, the wheel at its centre on the tilted column axis.
CityVehicles sets `rotation.y = openSign × door × 1.1` and the wheel angle every frame.

## Getting out

- **E below 1.2 m/s:** getting out starts at once.
- **E at speed:** the vehicle brakes (throttle against the motion, plus the handbrake) and the
  player gets out once it is below 1.2 m/s.
  - The HUD shows "Stopping to get out…".
  - Throttle input or a second E cancels it.
- **Exit spots, in order:**
  1. the driver's door
  2. the passenger side
  3. 0.6 m further out on each side
  4. 1.2 m further back on each side
  5. behind
  6. in front
- Each spot must be clear of all walls **and of the vehicle's own box**. That box is inactive
  while driving and comes back on exit.
- If no spot is clear, the player stays in and the HUD shows "No room to get out here" for 2.5 s.
- **Camera after the exit:** for 0.6 s the on-foot camera takes the nearest yaw whose boom,
  including the shoulder offset, is clear (`clearestBoomYaw`), so the vehicle beside the player
  does not pull the lens into the player's shoulder.

## Collision shapes

Parked and traffic vehicles are oriented boxes of their measured size (`setOrientedWall`), with
`height` = roof height for the camera. Before, they were squares of 0.6–0.64 × their length. A
parked SUV's box reached 0.7 m past its doors, and a turned car's box was 0.8 m wider still.

## Verification

- **Unit tests:**
  - `vehicleLifecycle.test.ts` (10)
  - `twoBoneIK.test.ts` (7)
  - `seatTargets.test.ts` (8)
  - `cameraCollision.test.ts` (15, including exit aim and oriented walls)
  - `collision.test.ts` (oriented walls)
- **Browser suite (`npm run test:world`):** six lifecycle checks. The driver is visible when
  seated and while driving; the camera is outside the vehicle; the exit runs
  `EXITING > ON_FOOT`; the player is on screen with the camera more than 1.5 m away after the
  exit; entries and exits are counted. All six pass; see `docs/testing/VEHICLE_VISIBILITY_REPORT.md`.
- **Seat shots (`tools/world-seat-shots.mjs`):** every vehicle is shot entering, seated from the
  side, in chase view and after the exit (`docs/testing/screenshots/seats-v3/`).
