# Test the first activity on a custom video

These 12 [Physics-IQ](https://github.com/google-deepmind/physics-IQ-benchmark#license-and-disclaimer) recordings cover nine different scenes. Three extra camera angles test sensitivity to viewpoint. See [the manifest](manifest.json) for the exact files, attribution and CC BY 4.0 terms. They were held out for the initial comparison. They are now development fixtures.

Use Node 24, Chrome, Playwright, curl and Python 3. From the repository root, run the following commands.

```sh
python3 tests/scenes/fetch.py
npm run build:vision
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist/site
```

The fixture download is about 99 MB. The model build uses a separate cache. If you already have the clips named test01.mp4 through test12.mp4, skip the fixture download and set TAKEOVER_SCENES to their directory. In another terminal, run the browser check.

```sh
node tests/scenes/run.cjs http://127.0.0.1:8080/
```

The runner verifies the input hashes, opens each recording as sample.mp4, checks the first selected challenge and saves the result and screenshots to a new folder in dist/scene-eval. It blocks unexpected requests. A successful run checks interaction and arithmetic only. It cannot decide whether the explanation fits the scene.

Read [the original rubric](prereg.json) before inspecting the images. Count compatible, unsupported and absent topics separately. Report the nine primary angles and three repeats separately. The [initial review](initial-review.json) refers to the second candidate documented in [the scene evaluation](../../docs/scene-eval.md). Do not change this reference when a later build suggests a different question.

## Evaluate the automatic fallback separately

To exercise the portable launcher's second pass, use the loopback URL with the `#auto` fragment.

```sh
node tests/scenes/run.cjs 'http://127.0.0.1:8080/#auto'
```

This comparison runs a generative model when CLIP has no supported topic. Expect several minutes on a laptop. The runner opens the first activity while the second model is busy, then checks the final interaction. Each result records the initial title, first activity time in milliseconds, whether a second pass began and the total completion time. This run uses additional inference, so keep it separate from the original first-pass rubric. Review the study question when one is available, since the scored challenge always targets image changes independently.
