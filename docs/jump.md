# Estimating vertical jump height

Record a single jump at normal speed with a fixed, level camera. A side view with both feet visible works best for checking contacts. Include a clear crouch, full extension, takeoff and landing on the same level surface. Leave a second of standing footage at each end. Keep the person large in frame, with space underneath the shoes and a contrasting, plain floor and background. Avoid shadows that move with the feet. Prefer 30 frames per second or more for recording.

## Reading the result

The detector estimates when the shoes leave and return to the floor. Inspect those moments before trusting the estimate. For a flight lasting T seconds, the inferred rise of the center of mass from takeoff to the apex is

    h = 9.80665 × T² / 8 meters

The calculation assumes free flight and equal center-of-mass height at takeoff and landing. Landing in a deeper crouch prolongs flight and can inflate this estimate. Leg tucks, asymmetric landings, slow motion or an obscured shoe can also distort it. Shoe clearance itself can differ substantially from center-of-mass rise. The method cannot establish athletic performance or clinical accuracy.

The timing sensitivity uses the largest local sampling gap Δ around the flight. The reported height sensitivity is h(T + Δ) − h(T). At 0.42 seconds of flight, adding 0.10 seconds changes the estimate by about 11.5 cm. This describes sampling sensitivity only. Unknown posture, segmentation errors and incorrect playback speed can introduce additional errors.

## Detector contract

Load `src/jump.js` as a browser script and call `globalThis.detectJump(frames)`. Each frame supplies `{t, width, height, data}` with increasing timestamps in seconds, matching dimensions and packed RGBA values. Designed for 320 × 180 or portrait thumbnails sampled at 10–30 Hz.

The detector uses changes over time and the brightness on either side of the moving subject to find its outline. The median bottom row gives a floor estimate when the person spends most of the clip grounded. A candidate requires a changing body outline, limited sideways travel, an upward body shift and one continuous interval of visible shoe clearance. A quadratic through the airborne clearances estimates the floor crossings. This curve approximates foot motion near contact. The detector has no pose model and cannot certify that the subject is human.

An accepted result includes `takeoff`, `landing`, `flight` and `timingUncertainty` in seconds, `height` and `uncertainty` in meters, `floor` in pixels and `points` as `{t,x,y,r}`. Each point marks the approximate horizontal center of the lowest visible region, which may lie between shoes. Grounded points use the fitted floor. The radius is for display. A null result means the video lacks a qualifying measurement. Very short jumps, repeated jumps, moving backgrounds and clips without a visible crouch can be rejected.

## Reproducing the checks

Run `node tests/jump.cjs` from the project root. Browser analysis needs no libraries. The optional real-video checks use FFmpeg and run when `examples/jump.mp4` exists. To require that check and also run the eight development negatives, use `node tests/jump.cjs examples/jump.mp4 /path/to/physics_samples`.

The real example is a front view from [Conditioning Drill 1: Power Jump](https://commons.wikimedia.org/wiki/File:Conditioning_Drill_1-_Power_Jump.webm), Army Combat Fitness Test, U.S. Army, public domain. The excerpt starts at 47.2 seconds, is muted and resized to 640 × 360, and has 83 frames at 30 Hz. The highest hand position is partly cropped. Visual review places takeoff around frames 42–43 and landing around frames 54–55, counting from zero. All six sampling offsets across 10, 15 and 30 Hz gave 0.411–0.434 seconds of flight. This is a development example with approximate visual timing. There is no independently measured height. Side-view and portrait checks use generated test silhouettes with known motion.
