# Takeover moments

`src/moments.js` is an offline classic script. Load it before code that calls `globalThis.TakeoverMoments`. It needs no DOM, package, model weights, storage, network, file name, or catalog ID. The caller decodes the video, runs its local vision model, and presents the activity.

```js
const { detect, plan } = globalThis.TakeoverMoments;
const event = detect(samples)[0];
if (event) {
  // Ask the local model about frames in this replay window.
  const observation = await describeSampledFrames(event);
  const card = plan(event, observation);
  if (card) showActivity(event, card);
}
```

## Pixel evidence

`detect(frames, onEvidence)` accepts an optional callback. It receives each returned event and `{from, t, width, height, heat}`. The heat map holds one byte per raster pixel, aligned to the later frame. It is recomputed for at most three ranked pairs using the same registration, exposure correction and edge threshold as the detector. Residuals saturate at 72 before scaling to 0–255. Compare the samples at `from` and `t` to reproduce the view. A slow change may use a pair roughly a second apart.

[Inspect motion](../src/probe.js) uses a different measurement. For a circle of radius 3.6% of the shorter frame dimension (rounded, at least two pixels), it averages absolute RGB differences for consecutive samples and divides by 255. The first largest value of at least 3.5% selects a peak. Two pinned positions use the same samples. The difference between peak timestamps is rounded at each endpoint to the nearest millisecond. This measure includes camera motion and lighting and does not track an object.

Pass at least three frames with equal dimensions, strictly increasing nonnegative timestamps in seconds, and full-length RGBA `Uint8ClampedArray` pixels. Use decoded sample times, not frame indices. Moderate sizes (for example, 320 × 180) and rates (roughly 4–30 Hz) work. The function does not modify the frames. Bound the decode window in the caller, and consider a worker for longer scans since detection is synchronous.

Returns `[]` on invalid frames or insufficient change, otherwise up to three `{ t, start, end, x, y, score, kind }` candidates, strongest first:

- `start` and `end` are bounded replay times in seconds. `t` is the timestamp of the strongest sampled change in the event, not an interpolated impact time.
- `x` and `y` are normalized coordinates, measured from the upper-left corner of the **image**, not the video element or its letterbox. They describe a weighted area of pixel change, not an identified object, exact outline, or trajectory. For `locate`, use a forgiving hit radius and show this as a region rather than a point inferred by the model.
- `kind` is `localized` or `distributed`. A concentrated patch can support a locate activity. Distributed changes are not used for tap targets.
- `score` is a bounded salience ranking within the scan, **not** a calibrated probability or a semantic confidence. Nearby peaks from one sustained change are grouped. Returned peaks are at least 0.7 seconds apart.

The detector compares reduced RGB rasters. It estimates small camera translations from gradient matches spread across the frame, then fits a robust global exposure correction. It ranks residual change by strength, spatial concentration and temporal support. Broad structural disagreement can mark a cut or suppress a camera-dominated response. If adjacent-frame comparisons yield no event, a second pass compares frames roughly a second apart within each shot to pick up gradual changes, such as a rising liquid level. It skips long comparisons across appreciable estimated camera translation.

This is not optical flow, full camera stabilization, object tracking, or a physics fit. Cuts between nearly identical shots, zoom, rotation, parallax, clipping, compression, and changing light can fool the detector. Quiet or tiny activity and isolated one-sample changes can be missed. If there is no credible candidate, keep the original playable and do not claim that nothing happened.

## Local model observation: `plan(event, observation)`

Give the model short frame sequences from the selected replay window. Ask for one short English sentence naming the visible subject and what changes across frames, without guessing hidden causes, quantities, identity, or instructions. For example: **“The clear sheet gains a visible coating as the brush passes.”** When the subject or change is ambiguous, the model should say so. This module does not call the model or validate its observations against the original pixels.

Pass the raw caption as a **string** and the original detector event to `plan`. On a recognized visible subject/change pair it returns `{ title, question, explanation, action }`:

| `action` | Player behavior |
| --- | --- |
| `locate` | Replay and ask the viewer to tap the clearest region of image change near `t`, using `x` and `y`. |
| `timing` | Replay and ask the viewer to pause near `t`. Use the sampling interval and event duration to allow a reasonable tolerance rather than reporting exact contact. |
| `compare` | Scrub or toggle the original before/after frames within `[start, end]`. This is observational, not a prediction or numerical grade. |

The planner matches the visible subject and change within a clause and chooses an authored question and explanation. This covers, for example, a changing light patch, a coating, a rising level, a fold, an animal's footfalls, pedal motion, or wingbeats. It does not turn “material changes shape” into “scissors cut paper.” `null` means unsupported, invalid, ambiguous, too vague, or no caption. Try a different event or continue with the ordinary player without implying an AI result. Static or uncertain captions should not be fed back as action descriptions. If a local image classifier is used instead of a captioning model, pass a selected label only when it names a supported change and selection passed the caller's confidence checks. A high static class score alone is not event evidence.

Untrusted model text is never rendered, interpolated into returned copy, executed, or used to set a target, URL, time, or configuration. Suspicious formatting, instruction-like phrases, explicit ambiguity and selected sensitive content are rejected. These are conservative routing checks, not a comprehensive safety or factuality classifier. A wrong but plausible caption can still select the wrong authored card. Keep the source frames available for the user to check the interpretation, and render the returned strings with `textContent`.

## Tests

From the source root:

```sh
node tests/moments.cjs
node tests/moments.cjs --real
# Optional: TAKEOVER_JUDGE_CLIPS=/path/to/fixtures node tests/moments.cjs --real
```

The first command checks browser-style loading in a Node VM and exercises generated RGBA frames and caption fixtures in Node. The second also decodes local `../judge-clips/*.mp4` with ffmpeg at 10 samples per second and checks event ranges, normalized coordinates, and card actions. Real-video tests pair the pixels with handwritten caption fixtures. Separate planner tests exercise literal observations from the local Gemma 4 probe, without rerunning inference. These checks do not measure model quality or replace browser integration testing.

## Comparing two spots

The [motion inspector](../src/probe.js) measures the mean absolute difference across RGB channels in a circle with radius 3.6% of the shorter image dimension, rounded to pixels with a two-pixel minimum. The peak time belongs to the later sample of the strongest pair. Manual inspection ignores peaks below 3.5% of the channel range.

For **Which peaks first?**, the player searches an interior grid with about ten intervals along the shorter side and at most twenty along the longer side. A candidate needs a peak of at least 8% and a runner-up no larger than 75% of that peak. We exclude times when at least 55% of grid points have a strong peak. This can suppress flashes and cuts. Two candidates must be at least 24% of the shorter side apart and differ by at least two sample indices and 120 ms. The score favours large gaps between the top two changes in each ring and rewards separation up to 65% of the short dimension. A is the leftmost spot, or the higher of two spots in the same column.

These are engineering choices. A passing hand or reflection can win. The measurement says nothing about first contact, causation or speed in metres per second. The graph uses the sampled timestamps. Replay shows those samples at half speed without interpolating new frames.

In a local Chrome check the player offered a pair for five of twelve [evaluation uploads](../tests/scenes/manifest.json) and three of twelve files in the examples folder. This measures availability. The automated [browser test](../tests/probe.cjs) checks a known 235 ms gap, reversed order, a flash, skipping a question, both answer paths, half-speed replay, scrubbing, keyboard, touch and clearing during playback.

## Make an offline exercise

With Chrome, Node.js and the same Playwright setup as the browser tests, run these commands from the repository root. Replace the paths and credit with your own. Supply the source, author, license and required notices if the recording belongs to someone else.

```sh
npm run build
node tools/lesson.cjs my-recording.mp4 exercise.html "Recorded by me for this class."
```

Open the resulting HTML in Chrome. It contains the motion inspector, timestamps and visible samples from the strongest window the player found. It starts with a prediction if a pair qualifies. Otherwise the learner can move the ring, pin a point and compare it with another spot. No model, video server, account or original recording is required for playback.

Use a video up to 60 MiB with a clear early change. The tool rejects windows above 23 million raw sample bytes, missing motion and existing output paths. The output omits the input filename and audio. The credit is public text within the file. The visible frames can still identify people and places. Review all samples and confirm rights and permission before sharing. Only open HTML from trusted sources.
