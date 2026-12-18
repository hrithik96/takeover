# How Takeover works

The player has two independent jobs. First, preserve the recording so the viewer can inspect movement at any time. Second, offer a simulation only when the observations support one. A failed fit returns the viewer to recorded footage. The system does not ask the viewer to identify the object or supply camera calibration.

## Studio interaction lifecycle

The [player shell](player.md) keeps the recording, playback rail and one scene-specific action visible. Optional controls use native disclosure drawers. The watch screen offers a scene-specific action and local tools. A tool pauses playback and samples a short interval through a separate video element. The [sampler](../src/window.js) caps each window at 240 samples and 80 MiB of raw pixels. It cancels pending reads on replacement. Returning to the recording removes tool canvases and listeners, restores the original analysis and drops temporary frames. The optional [macOS pose extractor](../native/README.md) runs separately.

A [tracked point](flow.md) is an estimate in screen coordinates. It can drive a crop or a [simulated pendulum](tether.md). [Particles](field.md) use image flow and a pressure solve. [Slow motion](interpolate.md) synthesizes intermediate images for inspection only. [Timing practice](reaction.md) scores a match to a recorded sample. None of these replace the original file.

[Jump controls](../src/jumpui.js) fit an articulated body in a short time window around the detected flight. Launch velocity changes airtime and rise. [Replay export](../src/export.js) seeks the recording, renders the counterfactual at the same time, composites both views and encodes a silent VP8 WebM. The output has a 24 fps time base. Encoding speed depends on the decoder and hardware. Canceling or replacing a clip discards pending output.

## Runtime

```text
Local file or embedded example
  ├─ Browser video → original playback, timing, pinned pose, six stills
  └─ Independent decoder → small RGBA samples and playback timestamps
       ├─ Table, peg and race checks → specialist simulation
       └─ Motion worker → jump estimate or candidate tracks
            ├─ Fit and check continuation → controls and alternate trajectory
            └─ Insufficient evidence → recorded path, prediction or edit
```

[The build](../tools/build.cjs) compiles classic scripts into one HTML document. It embeds a separate worker program and the example files, verifies script syntax and pins the inline script digest. No remote runtime dependencies are required. The gallery uses prebuilt thumbnails. The same analysis functions receive clips from disk and from the gallery. IDs guide browsing and attribution. Two built-in carom IDs also opt into calibrated cosmetic hand masks after geometry validation. They never select a physics model.

### Input and lifetime

[The player](../src/player.js) owns the active URL and an incrementing generation number. Replacing a clip aborts analysis, cancels animation and review loops, stops the worker and releases rendering resources. Asynchronous work checks that its generation is still active. An independent decoder reads six stills on demand, leaving the visible player's time unchanged. The JPEG button appears only for files chosen by the viewer.

[WebCodecs sampling](decoding.md) supports a bounded subset of AVC MP4. The target is up to 30 samples per second with a maximum of 300 frames and an 85 MB pixel budget. The longest analysis window is 10.1 seconds. The normal analysis width is 320 pixels. Unsupported media use browser seeks or the sequential sampler in [scan.js](../src/scan.js). Seek samples can be approximate. Specialist controls also use a lower-rate sequence. The displayed video can be much larger than the analysis frames.

[The worker](../src/worker.js) computes a [motion profile](../src/timing.js), checks for a jump and extracts candidate positions. It receives a structured clone of the pixels, which can temporarily double sample memory. It returns small numerical descriptors. If worker creation or execution fails, a main-thread fallback remains available. The app does not train on selected clips.

### Motion selection

| Observation | Implementation | Main failure mode |
| --- | --- | --- |
| Stable foreground | [Tracking](tracking.md) and [short tracks](shorttrack.md) | Shadows, overlapping objects, camera movement |
| Translation, roll, flight, bounce | [Motion models](dynamics.md), [limited evidence](brief.md) | Perspective and few independent exposures |
| Vertical motion | [Descent tracker](descent.md), [descent fit](drop.md) | Shape change or several bodies in one band |
| Uphill return | [Ramp](ramp.md) | An unseen turn or different surface |
| Two moving discs | [Impact](impact.md) | A joined or missing track at contact |
| Turns and swings | [Periodic fit](periodic.md), [partial orbit](orbit.md) | Short arcs admit many plausible periods |
| Human jump | [Air time](jump.md) | Feet hidden, crouched landing, retiming |

[Model selection](../src/selection.js) tries the full motion fits, a second foreground pass and constrained shorter fits. An apparent glide must travel at least three diameters and show a clearer moving center than its surrounding ring. This reduces false translations from features on a rotating object. Partial rotation and descent tests can still produce a different interpretation. Internal fit scores rank candidates. They are not probabilities.

Many estimators fit about 70% of the track and evaluate later positions against the model and a straight-line baseline. Sparse fits may leave only one check. The tracker can inspect both ends of the clip. Model selection also uses the later errors. This is retrospective analysis. It cannot establish whether an agent could predict the same motion before seeing the full recording.

### From an observation to a control

For motion fits, [the target solver](../src/analysis.js) looks for the closest projected endpoint at the original end time. It searches speed multipliers from 0.5 to 1.5 and, for free direction, angles within 45 degrees of the fitted heading. It refines a grid solution locally. The nearest point may miss the requested target. A reversal or collision can make the objective discontinuous.

[Rendering](../src/lab.js) distinguishes an original trajectory, an alternative and the moving center. A [photographic reconstruction](photoplay.md) requires separated views of a sufficiently round subject on a stable background. The [vertical ball renderer](rephoto.md) handles short drops with a saturated, circular subject. The renderer can decline when the plate would contain a second object. A path over a still is then safer. This reconstruction assumes a visible object and a stationary background.

The carom path is separate. Rail geometry supplies a mapping into a nominal 2.84 × 1.42 m table. An [RGB decision tree](../src/MODEL.md) and geometric checks help identify balls. A 360 Hz CPU solver models cloth friction, spin and contacts. Material coefficients are estimates. The [WebGL2 compositor](../src/gpu.js) uses hardware when available, with a Canvas 2D fallback. It restores the table before the simulated cue and balls are drawn. The recording provides the playback clock, with a free-running clock for subsequent shots.

## Developer interfaces

All JavaScript motion functions are ordinary classic-script globals. A Node program can call the same selection logic as the player. Run from the project root.

```js
for (const name of ['tracks','dynamics','impact','periodic','ramp','analysis',
                    'shorttrack','brief','evidence','orbit','descent','drop','selection']) {
  require('./src/' + name + '.js')
}
function experiment(frames) {
  const selected = selectMotion(frames)
  if (!selected) return null
  const m = selected.model
  return {
    kind: m.kind,
    predicted: m.forecast(m.end),
    slower: m.forecast(m.end, { speed: 0.8 }),
    laterErrorPx: m.error
  }
}
```

Frames have width, height, tightly packed RGBA bytes in `data` and increasing seconds in `t`. Positions are measured from the upper left. Each model accepts different control options. See the table above. The motion CSV uses the analysis coordinates and can include the most recent attempt after returning to the original. A replay-only CSV uses canvas pixels. Jump CSV values are in seconds and meters.

### Single-shot agent interface

```js
require('./src/physics.js')
require('./src/environment.js')
const env = createShotEnv([[-0.7, 0], [0, 0], [0.6, 0.2]])
const initial = env.reset()
const result = env.step({angle: 0, power: 2, side: 0})
console.log(initial.observation, result.reward, result.info.hits)
```

Positions are in meters, striker first. Angle is in radians, power is launch speed in meters per second, and side is signed spin offset. Reward is one half per distinct object contacted by the striker. Each step ends the episode. Reset before another action. This deterministic interface supports action search and experiments. It is not a trained policy or evidence of transfer to a physical table.
