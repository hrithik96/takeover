# Short vertical photo tracks

For `model.kind === 'descent'` with `profile` in `['reversal','settled']`, allow `model.brief` and at least six points. Sample all track points up to 13 as before. Before releasing frame canvases call `photo = prepareRephoto(frames, scaledPoints)`. It returns null or `{points,draw(ctx,t,pose),release()}` like `preparePhoto`. No additional footage needed.

## How the renderer works

This path is for a stationary camera, a single vertically moving, strongly colored sphere and a short observed excursion. It estimates the color direction from tracked centers and fits circles by measuring interior and exterior hue contrast. It checks edge consistency, corners, radius, displacement, movement outside the track and the availability of complete views. It can use a partially cropped observation for tracking when other frames show the full sphere.

Two recorded frames at opposite heights supply the background. Each pixel favors the frame where the ball outline is farther away. Both views can obscure a small common area. This method depends on the replacement ball covering that area throughout the measured vertical path. Do not use this renderer for sideways redirects or extrapolation beyond the observed heights. The foreground is an actual captured texture. Nearby patches outside the measured ball boundary blend in as the ball approaches corresponding heights.

The floor shadow and mirror image are sampled from recorded frames. They can fade, lag or stay fixed between samples, particularly when the foreground hides part of the reflection. There is no recovered mirror geometry, simulated material deformation or new spin. The release mechanism can already appear open. Small edge artifacts remain possible. These clips retain the underlying exploratory physics fit and its uncertainty.

## Checks

Run `node tests/rephoto.cjs` with FFmpeg. It checks synthetic abstentions, both real gallery clips, layer lifetime, texture coverage, position and exact restoration from the opposite frame at the two original ball centers. In the mirror scene both the foreground and its smaller reflection have a similar green hue. A color-distance threshold against the original ball cannot establish which view supplied the pixel. The regression test compares against the actual opposite capture instead.

A clipped entry may merge the ball with the release mechanism. When the first fitted circle touches the top edge and its radius exceeds 1.23 times the median, the renderer discards that texture sample if at least six others remain. The trajectory still includes the original observation. The Chrome decode of Sand landing motivated this rule. Both examples are development cases.
