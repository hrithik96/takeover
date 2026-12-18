# Motion from a single tracked center

Load [dynamics.js](../src/dynamics.js) as a browser script. It defines `globalThis.inferMotion(points)` and has no dependencies. Each observation is an object with finite `t` in seconds, `x` and `y` in pixels and positive `r` in pixels. The origin is at top left. Supply at least eight observations of one object, in strictly increasing time order. Sampling can be uneven.

```js
const points = Array.from({ length: 31 }, (_, i) => {
  const t = i / 30;
  return { t: 3 + t, x: 30 + 120*t, y: 90 - 160*t + 180*t*t, r: 5 };
});
const model = inferMotion(points);
if (model) {
  const original = model.forecast(4);
  const edited = model.forecast(4, { speed: 1.1, angle: Math.PI / 18 });
  console.log(model.kind, original, edited, model.error, model.baseline);
}
```

This example fits a flight and predicts the original center at about (150, 110) at four seconds. The edit increases launch speed by 10% and rotates the velocity ten degrees counterclockwise.

## What the result means

A return value of `null` means the input was invalid or the fit was inconclusive. An accepted model describes the observed image plane. Camera perspective, object depth and actual gravitational acceleration in m/s² cannot be recovered from these coordinates alone.

| Field | Meaning |
| --- | --- |
| `kind` | `glide`, `roll`, `flight` or `bounce` |
| `start`, `split`, `end` | Absolute timestamps of the first observation, final training observation and final observation |
| `trainCount`, `testCount` | Counts on the two sides of the split |
| `radius` | Median training radius in pixels |
| `parameters.x`, `parameters.y` | Fitted center at `start` |
| `parameters.vx`, `parameters.vy` | Initial velocity in px/s, positive right and down |
| `speed`, `angle` | Initial speed in px/s and direction in radians measured counterclockwise from right |
| `parameters.gravity`, `parameters.deceleration` | Downward or braking acceleration in px/s², zero when unused |
| `parameters.floor`, `parameters.restitution` | Center y at contact and ratio of outgoing to incoming vertical speed, both null without a bounce |
| `stopTime`, `impactTime` | Absolute predicted roll stop or first bounce time, null when inapplicable |
| `fitError`, `error`, `baseline` | Training RMS, reserved-window RMS and constant-velocity reserved-window RMS, all in pixels |

Call `forecast(t, options)` with an absolute timestamp to get `{x, y}`. Times before the track return the fitted starting point. Each call starts from the same initial state. The optional `speed` multiplier defaults to 1 and must be nonnegative. The optional `angle` delta defaults to zero and rotates positive x toward negative y in radians. A bounce accepts `restitution` in [0, 1], with the fitted value as its default. Invalid numeric controls throw a `RangeError`. Edits affect initial velocity and any overridden restitution. The fitted accelerations and contact height stay fixed.

## Fitting and evaluation

The first `Math.round(0.7 * points.length)` observations determine the fit. The remaining observations enter only input validation and scoring. Each error is the square root of the mean of squared Euclidean center distances across observations in its window. The baseline extrapolates a robust straight line fitted independently to x and y over that same prefix. For a glide the two forecasts coincide.

The fitter normalizes training time to [0, 1] and iteratively downweights large residuals. It compares four motion laws.

- **Glide** keeps both velocity components constant.
- **Roll** moves in one direction with constant braking acceleration. A search over stopping times fits speed and direction. At rest the object stays put, including after a speed edit.
- **Flight** uses constant horizontal velocity and fits a downward quadratic in y.
- **Bounce** looks for a downward approach followed by an upward rebound. A continuous piecewise quadratic shares gravity across the impact and allows a jump in vertical velocity. The fitter rejects contacts above the starting center, weakly resolved curvature and implausible rebound speeds. It tolerates up to 6% estimated excess speed from noise and caps restitution at 1. Simulation solves the contact time again after every edit. Successive arcs shrink geometrically until settling, with constant horizontal speed throughout.

Model selection uses capped training residuals, a penalty for extra parameters and a minimum improvement over glide. It checks training radius consistency, time gaps, travel and residuals. Nearly indistinguishable roll and flight fits that predict substantially different positions shortly ahead trigger abstention. These are heuristic checks. A smooth change of identity can still pass.

A collision appearing only in the reserved window can produce a large error. The fitter cannot foresee an unseen floor, another object, drag, a curved rail or a moving camera. A roll denotes a projected slowdown and does not establish rotation or friction as its cause. Estimates from brief arcs and extrapolation beyond the observed window carry greater uncertainty.

A reserved-window score measures agreement with the supplied track. If an upstream tracker used the entire clip to choose the track or estimate the background, this is **conditional on that track**. Independent annotations and a causal tracker would be needed to measure end-to-end online prediction.

## Reproduce the checks

Run `node tests/dynamics.cjs` from the project root. It checks an independent rebound simulation, stopping distances, launch edits, malformed inputs, reversals, identity jumps and a deliberately altered future. It also runs 48 seeded trials per law with jittered timestamps, varying clip durations and up to half a pixel of noise per coordinate. These synthetic checks exercise known equations. They do not estimate success rates on video.
