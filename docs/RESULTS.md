# Evidence and limits

## Studio checks

In Chrome the 41 clips offered eight scene simulations, twelve trajectory overlays and twenty-one recording-based activities. Scene simulations include two carom shots, a jump, a peg pendulum, a roller race, a tabletop roll, an exercise ball rebound and a ball landing in sand. These examples were selected for illustration. Their distribution does not estimate the probability of any feature working on a new file.

The [library test](../tests/library.cjs) opens every example offline, reads its suggested action and runs each scene simulation or trajectory overlay through comparison. For review examples it enters the suggested activity and returns to the original. The [Studio test](../tests/studio.cjs) also opens the jump via the local file input, changes its speed, exports a silent VP8 comparison and checks it with FFprobe and FFmpeg. These are functional checks. Recognition quality needs a separate reference.

Current browser runs use the same 55 labeled videos in [benchmark](../benchmark/studio-browser.json), [confirmation](../confirmation/studio-browser.json) and [replication](../replication/studio-browser.json). All are now regression tests. The original reports and freeze files remain unchanged. The Studio build has its own `studio.sha256` file. See [point tracking](flow.md) for manually seeded tracking scores and [interpolation](interpolate.md) for withheld-frame scores.

## Earlier automatic analysis baseline

In the original Chrome test, six of ten positive clips from separate takes of familiar scenes produced a usable recorded path by the localization rule below. Three of ten produced a localized trajectory with a model. A fourth model tracked only part of a collision clip and missed the reference threshold. None of the four control clips received a motion model. These are small, selected sets. They cannot establish a success rate on personal videos.

| Set | Positive clips | Chrome recorded path localized | Chrome model localized | FFmpeg model localized | Chrome models on controls | Chrome models on ambiguous clips |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Initial diagnostic](../benchmark/final-browser.json), now development | 10 | 9 | 7 | 8 | 0/6 | 0/8 |
| [Difficult scenes](../confirmation/final-browser.json), now development | 10 | 9 | 5 | 8 | 0/4 | 0/1 |
| [Separate takes](../replication/final-browser.json), scored after freeze | 10 | 6 | 3 | 4 | 0/4 | 1/2 |

The recorded-path column includes qualifying simulation tracks. Do not add the columns together. A localized path puts the selected center within one annotated object radius at half or more of the labeled instants, with at least three hits. Missing observations count against coverage. This threshold is relatively generous for large objects. Labels were visually marked by an AI reviewer without human adjudication.

The browser scorer drives the actual file picker in a private, instrumented copy. It checks the selected motion activity and replay track. The FFmpeg scorer uses a bicubic 320 × 180 decode and directly calls the motion selector. Small pixel differences affect segmentation. The two routes are reported separately. Controls concern translation or the named target. Some controls contain moving parts. An ambiguous selection is neither a verified success nor a confirmed false positive.

**Forecast evidence is narrower.** Of 156 positive reference marks in the separate takes, the selected Chrome models overlapped 59. Of those, 57 were within one radius and 38 within the annotation tolerance. Only 17 reference marks fell in a selected model's later window. Thirteen of those forecasts were within a radius and eight within annotation tolerance. The model and tracker inspect the same video. Those checks do not validate a different physical outcome after an edit. No new trajectory has been measured against a matched real-world intervention.

## How the results changed

The [first frozen selector](../benchmark/report.json) localized 3/10 on the initial diagnostic. New tracking and motion fits improved performance on those familiar clips. The next [frozen browser run](../confirmation/browser.json) localized **0/10** on the difficult set and proposed one glide on four controls. A rotating teapot had a moving spout. A new displacement and background check suppresses that glide. Vertical motion and partial-turn fits were developed after reviewing these failures. The difficult set is now a regression test.

The third set was withheld until the original replication run. Subsequent browser runs reuse those labels as a regression check. It tests repeatability on related scenes. Three duplicate control files were replaced under the [documented selection process](../replication/README.md) before prediction. It does not establish accuracy on unfamiliar cameras or scenes. Examples from the first two sets entered the gallery after their original evaluations. No reference labels or scoring files are included in the runtime.

## Reproduce

The source contains the metadata, hashes, sparse labels and reports. The raw evaluation videos are optional. Use Python 3.9+, curl, FFmpeg with libx264, ffprobe, Node 20+, Playwright and Chrome. The following commands download public media into a separate temporary directory. They never submit personal videos.

```sh
npm run build
node tools/verify.cjs --snapshot
root=$(mktemp -d)
for suite in benchmark confirmation replication
do
  mkdir "$root/$suite"
  cp "$suite"/*.json "$suite"/fetch.py "$root/$suite/"
  python3 "$root/$suite/fetch.py"
  python3 "$root/$suite/fetch.py" --check
  node tools/evaluate-current.cjs "$root/$suite" > "$root/$suite/cli-run.json"
  node tools/browser-eval.cjs "$root/$suite" > "$root/$suite/browser-run.json"
done
```

The commands above expect exact reference encodes. The original media hashes and encoding conditions are in each manifest. See [the scoring protocol](evaluation.md) and the [initial](../benchmark/README.md), [difficult](../confirmation/README.md) and [separate-take](../replication/README.md) dataset notes before reusing data. FFmpeg results are in [benchmark](../benchmark/final.json), [confirmation](../confirmation/final.json) and [replication](../replication/final.json). The browser reports include machine-dependent timing.

Use `node tools/history.cjs` to reconstruct the earlier confirmation snapshot in a temporary directory and verify its hashes. The archived source fragments in `docs/history` are inputs to that command only. The first selector remains reproducible with `node tools/evaluate.cjs` and the initial benchmark directory.

## Other checks

- The carom RGB training recipe reproduced the bundled tree. Labeled images came from a single production. See [training and cross-validation](../src/MODEL.md).
- Across 429 sampled background renders from the two carom examples, the test detected zero residual ball-colored pixels under its thresholds. It sampled 357 WebGL2 frames and 72 forced Canvas frames. This check does not measure hand realism, material coefficients or shot accuracy.
- The jump example gave 0.411–0.434 seconds over six sampling settings. No independent height measurement was available. The player reports sensitivity to frame timing. Posture and playback speed can introduce larger errors.
- The original browser suite exercised 12 examples, uploads, clearing, cancellation, keyboard and pointer input, two-shot play, comparison, CSV and JPEG export. The loopback test covers a touch-emulated shot, portrait video and a media-element fallback. No physical phone or hosted deployment was tested.
- Offline privacy probes observed 21 object URLs released in the current player, no external requests and no observed storage writes in the exercised paths. Negative controls detected a retained URL, a transient storage write and a blocked fetch. See [security scope](../SECURITY.md).

For eight optional 4K development examples run `node tools/development.cjs` then `npm run test:fixtures`. The downloader verifies the SHA-256 and size of each source. These Physics-IQ clips are © 2024 DeepMind Technologies Limited, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source URLs and changes are in the [development manifest](../tools/development.json).

## Re-encoding sensitivity

A separate [browser check](robustness.json) opened all 12 examples through the ordinary file picker, then tested three H.264 variants of each. All 48 files opened. The same primary action label appeared for 10/12 clips at 480 pixels wide, 11/12 with stronger compression (CRF 35) and 8/12 after conversion to 12 fps. At 12 fps, Table roll and Rebound switched to prediction. Uphill return and Long shot switched to recorded-path scrubbing. A matching label does not prove a matching model or trajectory.

Prefer original, normal-speed footage to clips passed through a messaging app. Run `node tools/robustness.cjs` after building to reproduce. The script generates variants in a temporary directory, reports JSON on standard output and removes the variants.

## Rebuild the Studio regression record

Run the three browser evaluations above. Keep their JSON outputs under the corresponding suite as `studio-browser.json`. Then run the following from the project root.

```sh
LIBRARY_REPORT=docs/library-results.json node tests/library.cjs
node tools/robustness.cjs > docs/robustness.json
node tools/snapshot.cjs
node tools/verify.cjs --snapshot
```

The [library report](library-results.json) records the actual control offered in Chrome and the renderer label after running each modeled attempt. The elapsed time includes driving the UI and, on modeled clips, opening and returning from comparison. It is not a measurement of inference latency. Reproducing a snapshot updates the recorded development digests. For verification of the supplied archive, skip snapshot creation and use the supplied hashes.

The optional `Takeover-Studio-fixtures.zip` contains twelve additional 4K Physics-IQ development files with attribution and checksums. Unpack it under the source root to run `npm run test:fixtures`. Those clips are not required for the player. Use `python3 tools/fixtures.py physics_samples /tmp/fixtures.zip` to rebuild that archive from verified originals.

## Browser differences

On the first Linux CI run, Chrome 158.0.8127.88 offered **Drag through time** for **Uphill return**. On macOS, Chrome 134.0.6998.166 offered a trajectory overlay. Chrome for Testing 134.0.6998.165 on Linux also offered recorded scrubbing. We have not isolated the cause. Library categories describe the evaluated examples. Check the action shown after opening the clip.

Run `node tests/compatibility.cjs` after building to check the action in your installed Chrome. It exercises the selected ramp action and requires recorded scrubbing on **Magnet**. CI runs the full suite in current Chrome. If Linux Chrome declines the ramp model, tests require actual recorded scrubbing and use **Rebound** for the drag-and-compare exercise. The FFmpeg test independently requires the ramp model to predict the turn within 0.1 seconds of 3.56 seconds. Use an up-to-date browser for personal files.
