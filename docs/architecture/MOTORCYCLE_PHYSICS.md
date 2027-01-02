# Motorcycle physics and rider

The sport bike (`motorcycle` model, vinish.dev, CC BY 4.0) uses `MOTORCYCLE_SPEC` in the same
single-track model as the cars (`VEHICLE_PHYSICS.md`). A single-track model describes a
two-wheeler's plan-view dynamics directly. The differences from a car are below.

## What is modelled

| Item | Implementation | Evidence |
|---|---|---|
| Lean angle | `motorcycleLean(state)` = atan(u·r / g), the balance lean for the current speed and yaw rate, faded in from 1.5 to 4.5 m/s and clamped to ±0.8 rad (46°). The body and wheels roll by it. | U `motorcycleLean` |
| Rider lean | The rider's spine rolls by 0.35 × the bike's lean (`lifecycleRuntime.currentSeatPose`). | Seat shots, `my-bike-chase.jpg` |
| Riding posture | Hips on the seat 0.5 m behind the grips; the torso tucks 0.8 rad, plus 0.12 rad under braking (the braking posture), plus whatever extra lean brings the grips within 88 % of the arm. The neck takes back 60 % of the lean. | B "seated hands and feet reach their targets"; `seats-v3/seat-my-bike-side.jpg` |
| Hands on the grips | Two-bone IK to grip points measured from the fork (`vehicleAnchors.json`). The grips rotate about the steering head with the steer angle. | 0 mm residual (`seats-v3/seats.json` → `reach`) |
| Feet on the pegs | Two-bone IK to the measured footpegs (42 % of the rear-wheel height). | 0 mm residual |
| Mounting and dismounting | The lifecycle's bike branch: walk to the left side, then a 0.75 s blend from standing to astride (the IK weight and hips), reversed to dismount. No door. | U `vehicleLifecycle.test.ts`; seat shots |
| Reverse | No reverse gear. The rider paddles it back at about 1 m/s² up to 2 m/s. It used to creep at 0.22 m/s. | U "a motorcycle is paddled backwards" |
| Collision shape | An oriented box of the measured length (2.04 m) and width (0.81 m). Its roof height (1.17 m) is used for the camera. | U `collision.test.ts` |

## What is not modelled

- **Balance:** there is no roll degree of freedom or capsize. The bike cannot fall over; lean
  is the steady-state value, not simulated.
- **Countersteering:** a right turn steers right.
- **Suspension:** fork dive and rear squat are not simulated (visual pitch only).
- **Wheelies and stoppies:** weight transfer changes grip, but not pitch.
- **Mount and dismount clips:** both are procedural blends, not motion capture.

These are recorded as PARTIALLY_IMPLEMENTED in `docs/audit/MASTER_PROMPT_COMPLIANCE_MATRIX.md`.
