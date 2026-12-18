# Short projected descents

Load [drop.js](../src/drop.js) as a browser script. `inferDrop(points)` accepts increasing observations of one center, each with absolute playback time `t` in seconds, `x` and `y` in pixels, and positive radius `r` in pixels. Positive y points down. It returns `null` or a `descent` model.

This model describes **motion in the image**. A guided weight, falling object and changing silhouette can all move downward. A moving center alone cannot distinguish those causes, identify rigid-body motion or measure gravitational acceleration in physical units.

## Evidence and scoring

A track needs at least five observations. The first `Math.round(0.7 * points.length)` determine the fit. At least four must be available for training and at least two intervals must show measurable downward motion. The fitter rejects strong horizontal motion, large size changes, unstable sampling, unexplained reversals and excessive training residuals.

The result follows the [common motion interface](dynamics.md). `start`, `split` and `end` are the first, final training and final observation timestamps. `trainCount` and `testCount` report window sizes. Plateau models and fits with fewer than six training points receive `confidence: 'low'`. Other accepted tracks receive `'limited'`. These labels are cautions about sample size.

- `fitError` is training RMS center distance in pixels.
- `error` is RMS distance to subsequent tracked centers.
- `baseline` uses the same subsequent centers and a straight line fitted by least squares to the same prefix.

A five-point track leaves a single check. One good prediction does not establish a reliable trajectory. A later collision or deformation can produce a large miss. The fitter never moves the split to avoid it. When a tracker uses the full clip or an application screens models on these errors, interpret them as retrospective checks conditional on those choices.

## Forecast and edits

For an uninterrupted descent the default `parameters.profile` is `uniform`. The fitter accepts `accelerating` only when a downward quadratic improves the training fit. Near rest it also considers a zero initial vertical speed using the median acceleration implied by observed displacements. A short stationary lead-in can support a delayed release when at least three positions remain after the first interval. Horizontal drift is linear in these two profiles.

`parameters.vx` and `parameters.vy` are in px/s. The shared field `parameters.gravity` stores apparent downward acceleration in px/s² and is zero for uniform motion. `parameters.delay` is the estimated pause in seconds before vertical motion starts.

```js
const observations = Array.from({length: 6}, (_, i) => {
  const t = i / 5;
  return {t: 2 + t, x: 40, y: 10 + 80*t*t, r: 8};
});
const model = inferDrop(observations);
if (model) {
  console.log(model.forecast(3));                      // y ≈ 90
  console.log(model.forecast(3, {gravityScale: 0.5})); // y ≈ 50
}
```

`forecast(t, options)` returns an absolute pixel center. `speed` multiplies initial velocity and `gravityScale` multiplies apparent acceleration. Both default to 1 and must be finite and nonnegative. Angle is locked. A speed edit has little effect on a release from rest, and acceleration edits have no effect on uniform movement.

## When the center reaches a plateau

Two more profiles require at least five **training** observations, at least two downward steps and two observations at nearly the same lowest position. Both constrain horizontal motion to the median center x. The fitted vertical position includes a cap at `parameters.floor`, the median center y during the plateau. That location can reflect a change of shape or a pause in playback. A solid surface need not be present.

- **Settled** holds the center at the cap once reached. The approach fits a nonnegative initial velocity and downward acceleration with the measured travel fixed. An edit that reduces either can delay reaching the cap.
- **Reversal** requires a substantial upward displacement after the plateau. The model reuses the downward acceleration and estimates outgoing speed from the upward observations. The fitted ratio to incoming speed is `parameters.restitution`. A single outgoing displacement can determine this ratio under the assumed model, so confidence remains low. The optional `restitution` control accepts values in [0, 1]. A second encounter with the cap ends the motion.

`impactTime` denotes the modeled onset of the plateau. `parameters.hold` preserves the observed pause before the return. These values describe presentation time. The model cannot establish the timing or cause of physical contact. Sparse observations can admit multiple approaches to the same plateau. In particular a forecast after a visible stop can amount to holding the last measured position. The straight-line baseline then spans both the movement and the stop, which can make its error large.

Run `node tests/drop.cjs` to check the sample minimum, release timing, uniform descent, motion edits, malformed tracks, later collisions, future-data isolation and 80 seeded irregular trajectories.
