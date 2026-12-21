# Predict the path

Open `examples/0020.mp4` as a local video. When **Predict the path** appears,
watch the lime ball climb the ramp. Tap where you expect it to be when the
timer ends, or use the arrow keys and Enter. The recording continues and
shows where the ball turned around. Compare your guess with the result of
continuing at the same average velocity.

The white dot marks your guess. The gold ring follows a tracked detail.
The score is the distance between them in the final image, divided by the
image diagonal. This keeps the score consistent when the player resizes.
The comparison uses the displacement between the first and last visible
samples divided by elapsed time. Perspective can change apparent speed, so
these measurements describe motion on screen.

## When the button appears

The browser examines the sampled frames already used for moment detection.
This activity runs locally without a model or a network request. It needs a
small, distinctive feature moving against a mostly stationary background.

1. Check for widespread image changes between adjacent samples and against
   the first sample. Reject likely cuts, pans and exposure changes.
2. Look for moving foreground components near the selected moment. Compare
   their positions with a patch tracked in both directions. Truncate the
   path where those estimates disagree or a similar nearby object makes
   identity uncertain.
3. Choose a continuous stretch with visible travel before and after the
   pause. Hold back 0.30–0.70 seconds of the recording for the answer.

A reflection, shadow or moving texture can still fool both checks. The ring
marks an estimate, which may differ from the physical object's centre. A
failed check leaves the original activity available. Decoder timing and
resizing can affect which moments pass.

## Developer contract

Load `tracks.js`, `shorttrack.js`, `flow.js` and `forecast.js`. Pass a
localized event from `TakeoverMoments.detect` and either its frame subset
or the full sample sequence.

```js
const track = TakeoverForecast.find(frames, event)
if (track) TakeoverForecastUI.open(frames, track)
```

Each sample has integer `width` and `height`, RGBA `Uint8ClampedArray`
`data` and a strictly increasing time `t` in seconds. The usual input is
10 samples per second. The detector accepts up to 512 frames of at most
160,000 pixels each, with 7–36 samples inside the event and gaps below
0.2 seconds. It returns `null` when it cannot establish a target.

The result contains `points` from `start` to `end`, including the last
visible sample at `stop`. Each point preserves its source sample time
`t`. Multiply `x` and `radius` by frame width and `y` by frame height.
Only display points through `stop` before the viewer answers. The detector
reads the entire interval, including the answer, to check track continuity.
It cannot predict unseen footage.

## Reproduce the checks

```sh
node tests/forecast.cjs
node tests/forecast.cjs --real
```

The first command checks known paths at four resolutions, irregular sample
times, malformed inputs, ambiguous crossings, occlusion, pans, cuts and
exposure changes. The second also requires FFmpeg and checks two bundled
[Physics-IQ](https://physics-iq.github.io/) clips at 320 × 180 and 10 Hz.
See [media credits](MEDIA.md).

| Clip | Tracked samples | Maximum distance from colour mask centre |
| --- | ---: | ---: |
| 0011, orange ball | 10 | 1.49 px |
| 0020, lime ball reversing on ramp | 14 | 0.69 px |

These are local regression results. The tests isolate the balls by colour
independently of the tracker and check every sample against a 3 px tolerance.
The masks are specific to these recordings. The two examples cannot establish
accuracy or coverage on arbitrary uploads.
