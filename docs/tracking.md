# Tracking compact moving objects

Use `extractTracks` to propose paths for motion analysis in short fixed-camera clips. Check the subject and path before treating a track as a physical object. A reflected image can produce an excellent track.

## Input and output

Load `src/tracks.js` as a browser script. The detector runs synchronously and reads only the supplied frames.

```js
const tracks = globalThis.extractTracks(frames);
for (const { points, score } of tracks) {
  const first = points[0];
  console.log(first.t, first.x, first.y, first.r, points.length, score);
}
```

Each frame is `{width, height, t, data}` with tightly packed RGBA bytes. Alpha is ignored. Use strictly increasing presentation times in seconds, the same dimensions throughout and at least six frames. Both dimensions must be at least 24 pixels, with at most one million pixels per frame. The detector targets 320 × 180 frames sampled at 10–30 Hz. A gap of 200 ms or more starts a new shot.

Each point is `{t, x, y, r}`. Coordinates are in input pixels from the top left, with positive y downward. The first pixel centre is (0.5, 0.5). Radius estimates the radius of a disc with the observed foreground area, with a one-pixel correction in the eroded mask. Shadows and partial visibility can bias both centre and radius. Every point belongs to a consecutive input frame. The detector never interpolates across missing observations.

The result is an array ordered by decreasing score. The score ranks tracks within a clip using duration, path length, contrast, compactness, size and smoothness. It has no probability interpretation. An empty array means no usable track or invalid frame structure.

## Method and failure modes

1. Compare adjacent frames and the first frame of each shot on an 8 × 6 grid. Widespread change splits shots. Very sparse backgrounds can hide camera motion.
2. Estimate a per-channel median background from nine unevenly spaced samples. A subject that stays in one place for much of the shot can leave a stationary silhouette.
3. Extract connected components at two RGB contrast thresholds. The more sensitive pass erodes the mask to disconnect thin attachments. Strong colour changes can separate touching objects. Reject edge-clipped, oversized or poorly filled regions.
4. Match successive regions by colour, size and error relative to a constant-velocity prediction. Allow reversals. Require both observations to prefer each other and reject near ties. Occlusion can split a real path, and a clean match can still follow a hand or reflection.
5. Trim resting endpoints, reject small excursions and isolated jumps, then suppress overlapping paths from the two passes. Circular and oscillating motion can finish where it began.

## Reproducing the checks

Run `node tests/tracks.cjs` for 21 synthetic checks. These cover straight, accelerated, arcing, bouncing, pendulum and circular paths, sampling rates, crossing objects, identical-object occlusion, a moving hand substitute, noise, cuts and pans.

Run `node tests/tracks.cjs --real /path/to/physics_samples` with FFmpeg and the eight local Physics-IQ development clips for eight additional smoke checks. They check broad motion ranges and timing. No external labels are used. These observations describe development data only.

| Clip | Inclusive frame indices, zero-based | Observation |
| --- | --- | --- |
| 0002 | 44–50 | A short block path. The ball fall is missed. |
| 0008 | 45–52, 57–91 | The ball track splits around contact with the duck. |
| 0023 | 40–53 | The rolling ball crosses most of the table. |
| 0035 | 0–18 | Only a small moving part of the rotating arm is tracked. The domino cascade is missed. |
| 0062 | None | Static duck. |
| 0095 | 0–115 | The rotating block follows an arc. |
| 0104 | 47–74 | The small marble changes direction along the run. |
| 0155 | 55–75, 50–67 | The reflection ranks above the foreground ball. |

FFmpeg decoded 128 frames per clip at the native 16 Hz and scaled them to 320 × 180. Node and headless Chrome returned the same intervals on those bytes. On an Apple M3 Pro, three calls per clip in headless Chrome 134 took 50–76 ms each, timed with `performance.now()` around extraction alone. This excludes decoding, frame transfer and rendering. Run in a worker if the main thread must stay responsive during analysis.
