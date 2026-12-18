# Partial rotation from a visible feature

Load `src/orbit.js` to use `detectOrbit(frames)`. It returns `null` or `{points, model, radius}`. Each input frame has `width`, `height`, RGBA `data` and strictly increasing presentation time `t` in seconds. Coordinates are pixels from the top left. The detector accepts 18–2048 frames up to one megapixel each. Use a fixed camera and a small analysis frame, such as 320 × 180.

A worker can send just `points` and `radius`. Rebuild the model with `inferOrbit(points)` on the receiving side. Each point contains `x`, `y`, `r` and `t`. Radius is the median area-equivalent radius of the tracked component. It can be much smaller than half the length of a tool.

The rotation model follows the [periodic motion API](periodic.md). It reports `start`, `split` (first validation sample), `end`, approximate `period`, held-out position RMS `error`, constant-velocity RMS `baseline`, and `forecast(t, {speed, angle, length})`. Defaults are 1, 0 and 1 respectively. Speed scales elapsed time since the track start, angle adds phase in radians and length scales both ellipse axes about the fitted center.

## What can be inferred

A temporal median estimates background brightness. Separate connected-component masks isolate moving bright cores and more diffuse bright features. The tracker links nearby components with similar area and consistent velocity. It skips clipped components and abstains when multiple independent tracks pass validation.

The motion fit uses the first 75% of the track, rounded down. It searches 0.09–0.40 turns over that interval. For each trial frequency and phase, linear regression estimates the center and signed radii of an axis-aligned ellipse. This is an approximation to viewing a rotating point under weak perspective with a level camera. The fit chooses a period near the midpoint of the range supported within 15% of the lowest training RMS. The purpose is to reduce sensitivity to small centroid shifts on a shallow arc.

The remaining samples test the resulting forecast against constant velocity measured across the last 22% of training samples, with a four-sample minimum. Acceptance requires a resolved bend, a substantial displacement, validation RMS within 6.5% of training displacement and at least 25% improvement over constant velocity. A rising arch with nearly uniform horizontal drift is rejected as a possible projectile. The background and track boundaries use the whole video, so this is offline trajectory validation. The scores are conditional on acceptance.

A small part of an ellipse provides weak evidence for its full period. Use the forecast close to the measured interval. The model describes a feature's path. A reflection, a surface marking on a stationary spinning body, or another mechanism with a curved path may look similar. It cannot establish the carrier's center of mass, forces, future interactions or a true revolution time. Low contrast, a moving camera, changing illumination and severe perspective can also defeat the detector.

## Regression checks

Run `node tests/orbit.cjs` from the project directory. Tests generate RGBA frames with irregular timestamps, reverse direction, change brightness, check control behavior and holdout isolation, and exercise static, projectile, straight-line and multiple-subject negatives.

The two public diagnostic sets were already inspected during development. These are regression results for the orbit detector alone. FFmpeg decoded each clip at 320 × 180. Only two of the 39 clips produced accepted partial rotations.

| Feature | Tracked samples | Validation start | RMS in analysis pixels | Velocity RMS in analysis pixels |
| --- | ---: | ---: | ---: | ---: |
| Wrench midpoint (c03) | 50 | 2.3125 s | 0.53 | 2.40 |
| Luminous tip (c14) | 33 | 2.1875 s | 2.90 | 6.44 |

Those errors use tracked centroids as references. A separate comparison against manual marks at 960 × 540 covered 12 of 12 wrench marks with mean distance 4.35 px and 12 of 13 tip marks with mean distance 3.63 px. The wrench's final snap produced a 24.69 px discrepancy. The first tip mark was missed at the lower frame edge. Both detections also survived width changes to 256, 384, 480 and 640 pixels at the same aspect ratio. These checks do not establish accuracy on new videos.
