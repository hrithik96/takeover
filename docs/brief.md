# Motion with limited observations

Load [brief.js](../src/brief.js) and call `inferBrief(points)` with the same `{t, x, y, r}` observations as [inferMotion](dynamics.md). Four points are the minimum. It can also handle longer trajectories with one side reflection or repeated exposures. The fitter returns `null` when the input is malformed, the track lacks meaningful travel, sampling or size varies too much, or the training fit is poor.

Treat every result as provisional. The function sets `brief: true` and labels models with fewer than six training observations `confidence: 'low'`. Other results receive `'limited'`. These labels flag the amount of evidence. They are not calibrated probabilities.

## What is predicted

The first `Math.round(0.7 * points.length)` observations determine the trajectory. The rest measure prediction error. A four- or five-observation track leaves **one** position for checking the forecast. The result cannot establish whether the model generalizes beyond that instant.

`trainCount`, `testCount`, `start`, `split` and `end` identify the two windows. `effectiveCount` counts positions used after grouping repeated exposures. `fitError` and `error` are root-mean-square distances to the original training and reserved observations, respectively. `baseline` is the reserved-window RMS for a constant-velocity least-squares fit to the same training prefix. Distances are in pixels. All timestamps are absolute seconds.

The model is fit without future positions. The upstream tracker can use the entire clip, and an application may screen results using their measured errors. Account for that selection when interpreting scores.

## Models and controls

Call `forecast(t, {speed: 1, angle: 0})` to get `{x, y}`. Speed multiplies the fitted initial velocity. Positive rotation in radians turns rightward motion upward. Controls reset to their defaults on each call.

- **Glide** extrapolates a constant velocity.
- **Roll** fits a slowdown along the direction of travel. Motion ends at zero speed.
- **Flight** has constant horizontal velocity and downward acceleration. Three fitting points can perfectly interpolate a vertical parabola. In that case only a nearly vertical accelerating descent is considered for flight. A short descent beginning near rest can produce a spurious fitted upward launch. For this case the fitter can anchor the initial y velocity at zero and take the median acceleration implied by displacement since release. Such a fit has `parameters.release === true`. A speed edit has little effect on a drop from rest. The optional `gravityScale` multiplier changes the fitted downward acceleration, defaulting to 1.
- **Reflection** requires a reversal during training. It infers one fixed contact plane from the change between incoming and outgoing velocities. At least three measurements must support each direction. One exposure near contact can be omitted from the velocity estimate because it can span both directions. All training observations count in the reported residual. With at least eight return observations after the first return exposure, the fitter also tests braking after impact, penalizing the added parameter. A speed or angle edit can delay or avoid contact. The optional `restitution` overrides the ratio of outgoing to incoming speed normal to the plane and must be in [0, 1].

For reflections, `parameters.nx` and `parameters.ny` describe the unit normal toward the plane. `parameters.offset` is the initial perpendicular center distance from contact. `impactTime` gives the fitted impact in absolute seconds. `parameters.returnDeceleration`, when present, describes braking in px/s² after reflection.

If a flight contains repeated centers at a consistent cadence, the fitter groups consecutive observations and estimates seconds per distinct exposure from their transition times. Six complete interior runs are required. `parameters.period` and `parameters.next` then give the fitted display period and first position-change timestamp. Forecasts hold each predicted position until the next change. Irregular duplication, blur and hidden contacts can produce substantial errors.

## Verification

Run `node tests/brief.cjs`. The checks cover launch edits, free fall, release from rest, a rolling stop, missed and delayed reflections, braking, repeated exposures, invalid tracks, and 48 seeded noisy falls. They independently recompute reserved-window RMS and replace the future observations to confirm that the fitted parameters stay unchanged.
