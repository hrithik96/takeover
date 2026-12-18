# Brief motion in fixed-camera video

`src/shorttrack.js` adds a second detector for fast releases, throws and rebounds. It runs independently of [the original tracker](tracking.md). A short path can make an object easy to locate while leaving too few observations to predict its motion reliably.

## Calling the detector

```js
const [best] = globalThis.shortTracks(frames);
if (best) {
  const { points, score } = best;
  console.log(points[0], points.at(-1), score);
}
```

Supply at least four consecutive frames as `{width, height, t, data}`. Use one resolution, strictly increasing presentation times in seconds and tightly packed RGBA bytes. Each dimension must be at least 24 pixels and the frame must contain at most one million pixels. The intended input is a short stationary shot sampled around 320 × 180 at 10–30 Hz.

The synchronous function returns an array of `{points, score}` in descending order, or an empty array on abstention. Each point is `{t, x, y, r}`. The centroid is in image pixels from the top left, y increasing downward. The radius is that of a disc with the same foreground area. Score orders competing paths in this detector. It is uncalibrated and should not be compared numerically with another detector's score.

## How it works

- Compare each pixel with both endpoint frames. A held object can match the first frame and a landed object can match the last. Using the larger difference preserves both. If change spreads over too many image tiles, discard the shot because the reference images are unreliable.
- Form compact connected regions at three saturation thresholds and one high-contrast threshold that also catches neutral objects. Respect sharp colour and brightness boundaries within a moving region.
- Link regions across consecutive frames using colour, brightness, radius and position. A constant-velocity prediction ranks candidates. Every point is measured. A missed detection or a gap over 200 ms ends the path.
- Trim stationary endpoints. For a rapid drop, keep one available observation just before release. Stop a steep fall at a reversal or abrupt sideways deflection. A horizontal rebound can retain both legs. Repeated presentation frames inside a path keep their original timestamps.
- Require at least four observations, three significant steps and displacement of at least 10% of the longer image dimension and 2.25 mean radii. Penalize jumps across the main direction of motion. Suppress duplicate paths across masks.

The detector favours compact subjects and largely straight motion. It can miss a tightly curved swing, confuse interchangeable objects, follow fragments after a collision or mistake a reflected image for the source. Camera motion, widespread occlusion and illumination changes may cause complete abstention. The endpoint comparisons and path selection use the full clip. A later forecast fitted on a prefix of such a path is a retrospective diagnostic.

## Checks

Run `node tests/shorttrack.cjs` for 13 synthetic checks including 4–12 frame falls, contact, rebound, a repeated-frame projectile, neutral colours, distractors, gaps, cuts and camera pans.

Run `node tests/shorttrack.cjs --real /path/to/benchmark` with FFmpeg and the media described in [the public diagnostic](../benchmark/README.md). The optional test checks each clip's SHA-256, decodes RGBA frames at 320 × 180 and 16 Hz, then scores only the highest-ranked candidate against the reference marks.

**Development regression.** These 24 cases were available during detector development. A case localized when at least half its marks, with a minimum of three, fell within one reference radius at matching timestamps. The first candidate localized 9 of 10 positives, including all three drops. It covered 77 of 89 positive marks within radius. It missed the cradle swing. All six controls returned no candidates. One of eight ambiguous clips returned candidates. These measurements exclude model selection and forecasting. They do not estimate performance on unseen video.

Headless Chrome 134 and Node returned the same frame intervals on the same decoded bytes for all 24 clips. Across three calls per clip on an Apple M3 Pro, extraction took a median of about 55 ms and a maximum of 86 ms. Timing includes early abstentions and excludes decoding, frame transfer and rendering.
