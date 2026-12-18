# Rolling up an incline and coming back

Load [ramp.js](../src/ramp.js) and call `inferRamp(points)` on at least 14 center observations in increasing timestamp order. The input format and scoring windows follow [motion inference](dynamics.md). A return value of `null` means the trajectory lacks a clear fit. A successful fit has `kind === 'ramp'`.

The model requires an uphill run **and a visible reversal in the training prefix**. It then predicts where the object will go on its return. This differs from the `roll` model, where braking brings the object to rest.

## Reading and editing a model

| Field | Meaning |
| --- | --- |
| `start`, `split`, `end` | First timestamp, final training timestamp and last observation, in seconds |
| `entryTime` | Fitted start of the incline, equal to `start` when there is no flat approach |
| `turnTime` | Time of minimum projected speed on the incline, in absolute seconds |
| `exitTime` | Estimated transition onto a flat return, or null if no exit was observed during fitting |
| `parameters.x`, `parameters.y`, `parameters.vx`, `parameters.vy` | Initial position in pixels and velocity in px/s |
| `parameters.rampVx`, `parameters.rampVy` | Velocity on entering the incline, in px/s |
| `parameters.ax`, `parameters.ay`, `parameters.acceleration` | Projected acceleration components and magnitude on the incline, in px/s² |
| `speed`, `angle` | Fitted starting speed in px/s and direction in radians, positive counterclockwise from right |

`forecast(t, { speed: 0.8 })` returns an absolute pixel center at time `t` after reducing launch speed by 20%. The default multiplier is 1. Negative or nonfinite speed and nonfinite time throw a `RangeError`. The direction is locked to the observed path. Angle edits are ignored.

A flat approach takes longer at lower speed. On the incline, acceleration stays fixed, time to turn scales with speed and uphill distance scales with speed squared. After an observed exit the model scales the return velocity by the same multiplier. If the track starts on the incline with no observed exit, a zero-speed launch rolls downhill under acceleration. A zero-speed launch on a flat approach stays at the starting point.

## Model and limits

The fitter searches for optional entry and exit times in the first `Math.round(0.7 * points.length)` observations. At each candidate pair it jointly fits both coordinates to a constant-acceleration segment with optional straight runs before and after it. Centers join continuously. Projected velocity may change at each surface transition. Extra transitions incur a complexity penalty.

A candidate must show substantial horizontal reversal, downward acceleration and motion nearly parallel to the incline. The checks reject large residuals, abrupt size changes, a better explanation by a sharp reflection and implausible changes in speed. Small sideways drift is allowed. A gravity-driven reversal need not reach exactly zero image velocity under this approximation.

The model cannot infer the length of the board, depth, friction or the location of an unseen edge. Without evidence of a ramp exit in training it extrapolates the incline. Large speed edits may move the projected path off the real surface. Treat the result as a local approximation.

## Reproduce the checks

From the project root, run `node tests/ramp.cjs` for synthetic tests or `node tests/ramp.cjs --video` to also decode [0020.mp4](../examples/0020.mp4) with FFmpeg. The video check preserves 30 fps, resizes to 320 × 180 and uses the highest-ranked track from `extractTracks`.

In a development run the 64-point track supplied 45 fitting observations through 4.13 seconds and 19 later observations. The fitted reversal was at 3.56 seconds. Return-path RMS was about 5.38 pixels, versus 194.15 pixels for a constant-velocity least-squares line fitted over the same prefix. The comparison measures agreement with the tracker. The tracker sees the full clip, and the straight-line baseline spans both directions of motion. The clip was used during development and does not establish performance on unseen videos.
