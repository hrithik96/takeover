# Predicting periodic tracks

Load `src/periodic.js` as a browser script. Pass one tracked image point per timestamp. Coordinates are in source pixels with y increasing downward. Times are absolute video seconds, strictly increasing. The optional detected radius `r` does not enter the fit.

```js
const model = globalThis.inferPeriodic(track.points)
if (model) {
  const predicted = model.forecast(model.split)
  const faster = model.forecast(model.split, { speed: 1.1 })
}
```

A rejected track returns `null`. A successful result gives `kind`, `start` (first fitted sample after any initial hold), `split` (first withheld sample), `end` (last observed sample), `period` in seconds, `error` and `baseline` in pixels, and `forecast(t, options)` returning `{x, y}`. The fit uses only the first floor(0.8 × sample count) observations. Both scores are Euclidean position RMS over the remaining samples. The baseline starts at the last training point with velocity estimated by least squares over the last tenth of a period or at least three samples.

## Models and controls

The frequency search uses actual timestamps, with a least-squares fit to sine, cosine and an offset in each coordinate. It scans at one eighth of a cycle resolution over the training interval, then refines the best frequency. The two axes of the fitted ellipse help distinguish rotational and linear motion.

| Kind | Interpretation | Effect of angle in radians | Effect of length ratio |
| --- | --- | --- | --- |
| `rotation` | Constant angular speed viewed under affine projection | Advances phase along the path | Scales the ellipse about its center |
| `oscillation` | Nearly linear harmonic displacement | Advances phase | Scales displacement about equilibrium |
| `swing` | Plane pendulum, optionally touching a peg at the bottom | Changes the peak angle on the positive side | Scales string and peg offset about the upper support, changing period by the square root of length |

Controls apply from `start`. The default `speed` of 1 is a playback rate, and 0 freezes time. Use finite values, positive `length` (default 1), and small changes in `angle` (default 0). The original validation scores apply only to the default controls.

For a swing, damped Gauss–Newton fitting estimates the lowest point, camera roll, two radii, initial drop, phase, period and exponential decay of the drop. Equal radii describe a free swing. Different radii allow a peg to change the active pivot. Each side uses the same potential drop. Its share of the cycle follows the finite-angle quarter period computed with the arithmetic-geometric mean. The angular waveform includes the leading third harmonic correction. This approximation uses a fixed period as damping reduces the excursion. Very large changes in angle are clipped to keep the motion bounded.

## Acceptance and limits

- Use 24–4096 samples per track. The cap bounds the quadratic frequency search. Require over eight pixels of motion from the initial point, at least eight training samples per estimated cycle on average and no gap larger than 24% of a cycle.
- Rotation requires at least 0.48 fitted cycles and 0.62 cycles overall, plus a resolved minor axis. Partial ellipses remain less certain than repeated turns. Swing and line fits require at least 1.05 training cycles. A swing needs resolved curvature and a substantial improvement over harmonic motion.
- Training RMS must stay within 6.5% of the fundamental major semiaxis. Validation RMS must be below 10% of that scale and below 55% of constant-velocity RMS. These are engineering thresholds. The withheld segment is an acceptance check, so its score is conditional on acceptance.
- A periodic image track alone cannot establish a physical cause. Camera motion, strong perspective, changing drives, collisions, heavy damping and tracking swaps can invalidate forecasts. Short arcs and shallow swings can be ambiguous. A projected edge-on orbit may resemble a line. Use short forecast horizons.

## Checks

Run `node tests/periodic.cjs` from the project directory. The suite covers irregular sampling, noise, both rotation directions, line motion, partial orbits, initial holds, one- and two-radius pendulums from an independent numerical integrator, controls, holdout isolation, malformed input and nonperiodic negatives.

In a local development check on `blocked.mp4`, the player tracker at 320 × 180 and 15 Hz returned a 254-point bob track. The swing estimate was 5.94 s. From 16.60 to 19.93 s the position RMS was 0.87 px versus 170.66 px for constant velocity. These errors compare predictions against detected centroids. On `0095-magnet-domino.mp4` at 320 × 180 and 16 Hz the marker track covered only about 0.44 fitted turns in training. The estimator abstained. Neither clip is needed by the synthetic tests.
