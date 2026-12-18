# Vertical jump retargeting

The control changes vertical launch speed. A multiplier of 1.2 gives 20% more flight time and 44% more modeled rise under constant gravity and equal takeoff and landing heights. The controls cover 0.75–1.35 times the recorded speed. At 1 the renderer returns the recorded frames unchanged.

```js
const jump = detectJump(thumbnails);
const rig = jump && prepareAthlete(frames, {...jump, frameHeight: thumbnails[0].height});
if (rig) {
  const power = 1.2;
  const apex = (jump.takeoff + rig.landing(power)) / 2;
  rig.draw(ctx, apex, power);
}
```

`frames` contains increasing timestamps in seconds and either `{t, canvas}` or `{t, width, height, data}` with packed RGBA pixels. Keep these frames alive during playback. Include the entire desired playback window, covering both contacts and at least three airborne frames. `frameHeight` is the height used for detection. Omit it if both resolutions match. The field of view and aspect ratio must match. The renderer accepts up to 921,600 pixels per frame and 12 million airborne pixels in total. Prefer 640 × 360 at 30 fps for this example. A null result means the caller should keep the original review available.

`rig.draw(ctx, t, power)` paints the complete destination canvas at absolute output time `t`. `rig.pose(t, power)` returns the same metadata without rendering. `sourceTime` maps to the recording. `phase` runs from 0 to 1 during flight. `joints` and `centerY` apply only while `airborne` is true. Joint names use the viewer's left and right. Coordinates use source pixels, with positive depth toward the camera. `rig.landing(power)` gives the new landing timestamp. `rig.duration(power)` gives the adjusted last timestamp, including post-landing footage.

## Model and limits

The fitter expects a stationary frontal shot, one athlete in dark clothing, visible separated feet, both hands overhead during flight and a bright plain backdrop. It uses silhouette cross sections and assumed proportions to locate joints. Depth is inferred from a chosen forward knee bend and arm geometry. These assumptions cannot recover unique 3D motion from one camera.

At each airborne sample, rotations preserve the source pose's 3D segment lengths. The arms spread, the knees flex and the ankles rotate. A mass-weighted offset keeps the modeled center on a parabola scaled by measured shoe clearance. That pixel scale is approximate. The recorded crouch and landing are reused. This does not simulate muscle forces, ground reaction or landing safety.

The renderer projects articulated bone axes and blends adjacent skinning weights for foreground pixels sampled from the nearest real pose. It uses a horizontally interpolated backdrop and the recorded apex floor shadow. Sleeve seams, small gaps around the neck, repeated textures and shadow mismatch can remain. It cannot reveal unseen surfaces, turn the camera or reliably handle other poses. Only the bundled Army jump has been evaluated here.

## Reproduction

Run `node tests/athlete.cjs` with FFmpeg available. The test decodes `examples/jump.mp4` at 320 × 180 and 640 × 360. It checks the original frames, rejection cases, 3D bone lengths, joint movement, visible hand and shoe pixels, flight timing, the parabolic center path and deterministic seeking. See [the jump timing notes](jump.md) for source attribution and measurement uncertainty.
