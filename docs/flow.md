# Tracking one visible point

Choose a distinct corner or small textured detail that stays visible. Try a shoe logo or the top of a face. A smooth shirt, a long straight edge or a repeated pattern gives less evidence. Check the track by scrubbing the video, especially at crossings. If the feature disappears, select it again after it returns.

`globalThis.followPoint(frames, index, x, y)` takes a zero-based frame index and image pixel coordinates, with the origin at the top left. Each frame has `width`, `height`, strictly increasing time `t` and packed RGBA bytes in `data`. The intended input is up to 300 frames at 320 × 180. The result is a chronological array of `{t,x,y,r}` including the click and one observation per contiguous input sample. `r` is the tracking window radius in pixels. It says nothing about subject size. Invalid input, an indistinct click or fewer than three observations gives `[]`.

The tracker selects an RGB channel with two strong gradient directions and tries window radii of 5, 8, 12, 16, 20 and finally 3 pixels. For each time direction it predicts the next location from the last displacement. A half-resolution search provides alternative starting points when that prediction fits poorly. Two levels of Lucas–Kanade alignment refine the translation with bilinear sampling and lower weights for large pixel differences. Matching the original patch again limits gradual drift.

The confidence checks use texture strength, appearance error and an independent reverse match. A local match must return within 1.4 pixels. If that fails, the tracker tries a wider search in the same frame with alternative window sizes and color channels. This recovery requires a round trip within 2 pixels, a similar color at the center and two estimates within 2.5 pixels of each other, or a single low-error estimate with no competing vote. A larger window cannot rescue a failed match by staying at the old location. Each direction ends when recovery fails. The tracker never bridges an occlusion by interpolation. A similar-looking patch can still fool the checks. Abrupt changes in pose, lighting, scale or speed may shorten the path. The output records motion in the image, including camera movement. It cannot establish motion relative to the ground.

## Checks

Run `node tests/flow.cjs` for known synthetic translations including a 30-pixel step, a moving subject over an independently moving background, occlusion in both directions, weak texture, malformed input and a 300-frame sequence. The synthetic moving paths must stay within 0.65 pixels of the specified positions.

Run `node tests/flow.cjs --real` with FFmpeg for additional checks on two [credited examples](MEDIA.md). With 24 fps sampling at 320 × 180, the jump head click at `(159,59)` on sample 7 tracked samples 0–65. The orange ball click at `(156,67)` on sample 78 in `0011.mp4` tracked samples 68–91. The tests check four approximate positions per clip within 5 pixels. These are development regressions with selected clicks. They do not estimate accuracy on unseen footage.

## How much of a target can one click recover?

A click near the middle of the visible motion worked better across these clips. With the clicked mark excluded, the tracker landed within one target radius at **188 of 301 other marks (62.5%)** from the middle and **66 of 301 (21.9%)** from the first mark. The main limitation was coverage. Every returned observation at a labeled instant was within the generous radius threshold, but many instants had no observation at all.

The three suites contain 55 cases. The evaluation used all 30 positive cases and excluded the 25 control and ambiguous cases. Each trial supplied exactly one annotated center to `followPoint`. The first trial used the earliest visible mark. The independent middle trial used the middle mark in chronological order, choosing the later of two central marks. Neither trial used a retry or a choice of the better result.

| Suite | Click | Path returned | Localized clips | Marks covered | Marks in radius | In radius excluding click |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Initial diagnostic | First | 7/10 | 5/10 | 38/89 | 38/89 | 31/79 |
| Difficult scenes | First | 8/10 | 3/10 | 37/86 | 37/86 | 29/76 |
| Separate takes | First | 3/10 | 0/10 | 9/156 | 9/156 | 6/146 |
| **All** | **First** | **18/30** | **8/30** | **84/331** | **84/331** | **66/301** |
| Initial diagnostic | Middle | 8/10 | 7/10 | 62/89 | 62/89 | 54/79 |
| Difficult scenes | Middle | 6/10 | 5/10 | 40/86 | 40/86 | 34/76 |
| Separate takes | Middle | 10/10 | 8/10 | 110/156 | 110/156 | 100/146 |
| **All** | **Middle** | **24/30** | **20/30** | **212/331** | **212/331** | **188/301** |

These are **development results**. All three suites informed tuning. Compared with the [original report](flow-baseline.json), localized clips rose from 7 to 8 for first clicks and from 16 to 20 for middle clicks. No clip lost in-radius marks in either trial. A preliminary wider search sometimes followed stationary background. The final center and motion checks brought out-of-radius observations at labeled instants back to zero, matching the baseline. First clicks still localized none of the separate takes.

Coverage requires an observation at the exact labeled frame. A hit requires its Euclidean distance from the annotated center to be at most the annotated object radius in source pixels. All missing observations count as misses, including every mark on a rejected path. Following the [project scoring rule](RESULTS.md), localization requires at least three hits and at least half of all marks, including the clicked instant. The final column removes the clicked instant from every trial, even when the tracker returned nothing. Mark totals weight clips with more annotations more heavily.

These are ideal clicks on selected, previously examined scenes. The test cannot measure human click precision, false positives on controls, accuracy between labels or browser decoding effects. The [per-clip report](flow-results.json) lists each target, sample indices, click frames, path lengths and errors in source pixels in sample order. A `null` error means no observation. Errors are rounded to three decimals after scoring. `otherMarks`, `otherCovered` and `otherHits` exclude the click.

### Reproduce the evaluation

With the exact media under each suite's `clips/` directory, run from the project root. The evaluator reads the repository's labels and manifests, checks the SHA-256 of every evaluated clip and checks frame counts. FFmpeg decodes at 320 × 180 with bicubic scaling and preserves the 16 fps input samples.

```sh
node tools/eval-flow.cjs > /tmp/flow-check.json
cmp docs/flow-results.json /tmp/flow-check.json
```

For media stored elsewhere, supply the three directories containing `clips/` in suite order. For example, the local evaluation used `node tools/eval-flow.cjs ../lab/eval ../lab/confirm ../lab/replication`. The report includes the Node and FFmpeg versions and code and metadata hashes. Two runs on the same setup produced identical bytes. Different decoder versions may change the measurements.
