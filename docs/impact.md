# Two-disc impact

Use a fixed overhead view of two similarly sized discs moving freely on a flat surface. Keep both discs visible and moving before and after one collision. Use different colours so the tracker can separate touching silhouettes. Aim for contact about halfway through the clip. The tracker may omit stationary objects.

Run `node tests/impact.cjs` from the project root. In a browser, load `src/impact.js` and call `inferImpact(tracks)`. Each track contains a chronological `points` array of observations `{t,x,y,r}`. Time is absolute video time in seconds. Centres and radii are in image pixels, with y increasing downwards. Supply the strongest tracks first. The search considers the first 16 valid tracks.

A null result means the evidence did not meet the model's checks. It makes no claim about whether a collision occurred.

## What students can change

The faster incoming disc is the primary. The return value includes `kind: 'impact'`, the original overlapping observations in `points` and `other`, absolute times `start`, `split`, `end` and `impactTime`, fitted `restitution`, and errors `error` and `baseline` in pixels.

Call `forecast(t, options)` and `forecastOther(t, options)` with the same options for both discs. They return `{x,y}`. The default replays the fitted model. The `speed` multiplier defaults to 1, and `angle` is an angular change in radians, positive counterclockwise on screen. For a rightward launch a positive angle points up. Both changes apply at `start` to the primary alone. The simulator recomputes first contact, so an edited launch may miss. The reported `impactTime` describes the original fit. The `restitution` override is clamped to [0,1].

Try a head-on collision at restitution 1. The discs exchange normal velocities. At 0 they leave with a common normal velocity. At a glancing impact the tangential velocities stay unchanged in both experiments.

## Model and checks

1. For each pair, reserve the final 30% of shared time. Require at least four incoming and three outgoing fitting samples per disc, plus three reserved samples each. A track may be joined across one dropout of up to about five frame intervals at contact. No positions are invented in that gap.
2. Fit incoming positions and velocities by least squares for candidate contact intervals. Solve for the first time the approaching centres reach the sum of median radii. Search within ±15% of that sum to allow for silhouette bias. Reject near-tangent approaches, inconsistent sizes and poor straight-line fits.
3. At contact let **n** point from the first centre to the second and let **c** be the incoming relative velocity projected onto **n**. Subtract `(1+e)c n/2` from the first velocity and add it to the second. Fit the scalar increment by least squares from both paths after contact. Reject implausible estimates outside [−0.15,1.15] and constrain the simulation to [0,1]. These are heuristic tolerances.
4. Select one pair and contact using fitting residuals scaled by the measured radius sum, with a small penalty for radius adjustments. The model must already improve on straight motion during fitting. Freeze the fit before scoring the reserved observations. Both errors are the square root of the mean squared Euclidean centre distance pooled over those observations. The baseline extends both incoming lines through each other. Require an error below 24% of the measured radius sum and below half the baseline, with baseline above 40% of the radius sum.

The split tests continuation **after** seeing some outgoing motion. It cannot establish that a collision could have been predicted before contact. The tracker processes the clip as a whole and the final acceptance gate uses the reserved errors. Results on accepted clips alone will favour easy cases.

This classroom approximation assumes equal masses, one instantaneous frictionless impulse and constant velocity on either side. Momentum is conserved within the model. Apparent radii do not establish masses. Depth, drag, spin, deformable objects, camera motion, tracking swaps and other forces can make a fitted coefficient misleading. Treat it as an image-plane estimate. The model provides no calibrated real-world material measurement.

## Evidence

The test covers exact head-on and oblique motion, interrupted tracks, angle and speed changes, a stationary target in supplied coordinates, pass-through, one-sided deflection, insufficient data and corrupted validation observations. A deterministic noisy oblique example yielded 0.248 px RMS against 64.38 px for straight motion. A generated 41-frame 320 × 180 sequence passed through the tracker yielded 0.298 px against 80.49 px, with estimated restitution 0.790 for a simulated 0.8. Both are synthetic checks.

At development time the tracker and impact model returned no accepted fit on clips 0002, 0008, 0023, 0035, 0062, 0095, 0104 and 0155 sampled at 320 × 180 and 16 fps. In 0008 the two tracked intervals did not overlap. These clips provide no positive validation of real-world collision accuracy.
