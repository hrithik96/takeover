# Vertical motion for replay

`src/descent.js` estimates the visible centre of a falling, lowering or rebounding object in a stationary shot. It can follow a thin domino, a folded sheet or a body with a handle. A path can support replay even when the clip has too few independent observations for a useful forecast.

## Interface

Load the script and call `globalThis.descentTracks(frames)`. Each input frame is `{width, height, t, data}` with strictly increasing times in seconds and tightly packed RGBA bytes at a common resolution. Use at least four frames. Dimensions must each be at least 24 pixels and the image may contain at most one million pixels. The detector targets short clips around 320 × 180 at 10–30 Hz.

The synchronous function returns an array of `{points, score}` sorted by descending score. An empty array indicates abstention or invalid frame structure. Each point is `{t, x, y, r}`. Coordinates are in input pixels from the top left, with positive y downward. Radius is a rough vertical half-extent of the moving region. It can include motion blur, adjacent edges or shadows. The score ranks paths within this detector only.

## What a centre measures

1. Compare each column with the preceding and following frames. Pool nearby columns and select the strongest band of change. Its weighted horizontal centre estimates x.
2. Inside that band, form two vertical profiles. Changes on **both sides** of the current frame isolate fast motion. Changes on **either side** retain a release, repeated exposure or landing. Discard the outer tenth of the weight at each end and measure the midpoint. A separate estimate uses a continuous dark, bright or saturated region with motion evidence. It can isolate a body from its handle or reflection.
3. Check that the measured region differs from at least one endpoint reference. This helps reject empty frames where changes came entirely from neighbouring exposures. Stop at missing observations, timestamp gaps over 200 ms, excessive sideways movement or abrupt changes in extent.
4. Rank contiguous descents by displacement, duration, motion strength and lateral stability. Preserve a brief observed pause on landing. Extend a return leg only with continuing appearance evidence. No coordinates are filled in across gaps.

This is a retrospective measurement using adjacent and endpoint images. The measured midpoint can shift when material deforms or a second object moves in the same columns. Reflections, fluid flow, hands and occluders can all yield plausible paths. The detector considers one dominant horizontal band per frame. It cannot establish physical identity or infer forces.

## Verification

Run `node tests/descent.cjs` for 11 synthetic checks. The suite includes a thin strip, uneven outline, weak contrast, slow descent, cropped rebound, blank observations, cuts and camera motion.

Run `node tests/descent.cjs --real /path/to/benchmark /path/to/confirmation` to add both public regressions. The directories should contain the clips described in the [first diagnostic](../benchmark/README.md) and [confirmation set](../confirmation/README.md). The test verifies media hashes and uses FFmpeg to decode the two sets at 320 × 180.

**Both sets were visible during development.** The following measurements score only this detector's first path, before model selection. The vertical subset comprises falls, descents and rebounds with greater vertical than horizontal reference span. Pixel errors use the 960 × 540 reference coordinates at matched times. The uncertainty column uses the annotator's estimated reading tolerance, which can be much smaller than the long dimension of a noncircular subject.

| Set | Localized among all positives | Vertical marks within radius | Within uncertainty | Median / worst observed error | Controls returning a path | Ambiguous clips returning a path |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First diagnostic | 2/10 | 14/17 | 7/17 | 11.2 / 43.0 px | 0/6 | 5/8 |
| Confirmation | 7/10 | 43/43 | 28/43 | 9.2 / 33.2 px | 0/4 | 1/1 |

Localization requires at least half the marks within one reference radius and a minimum of three hits. The first set had 16 of 17 vertical timestamps matched, with the missing point counted as a miss. The mug fall localized only two of its five marks. The confirmation paths cover all seven vertical subjects. The permissive radius for elongated subjects makes the error measurements especially important.

| Confirmation subject | Inclusive input frames at 16 Hz | Marks within radius |
| --- | ---: | ---: |
| c04 · Domino | 45–48 | 3/3 |
| c06 · Crumpled paper | 46–54 | 8/8 |
| c07 · Potato behind glass | 45–49 | 4/4 |
| c08 · Folded napkin | 45–51 | 5/5 |
| c10 · Small paper ball | 45–52 | 6/6 |
| c12 · Kettlebell body | 27–53 | 10/10 |
| c15 · Exercise ball | 32–38 | 7/7 |

Node and headless Chrome 134 returned identical frame ranges on the same decoded bytes for all 15 confirmation clips. On an Apple M3 Pro, three browser calls per clip took 37 ms median and 54 ms maximum, including abstentions. Timings exclude video decoding, transfer and rendering.
