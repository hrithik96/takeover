# Does the question fit the footage?

On 59 development clips, the updated classifier found a relevant scene category in **29** and left **30** to the generic interaction. This is a check of the subject a question can refer to. It does not measure whether the model understood the action or whether a learner found the question helpful.

| Configuration | Compatible subject | Incompatible suggestion | No specific suggestion |
| --- | ---: | ---: | ---: |
| Original 27 groups, three centre crops | 19 | 3 | 37 |
| Updated 41 groups, two focused crops and one full view | 29 | 0 | 30 |

The clips helped select prompts, framing and thresholds. They include related scenes and repeated camera setups. The zero in the second row gives no guarantee for new uploads. These are local development counts, not an official Physics-IQ result.

## What counts as a match?

We reviewed sample frames and descriptions. A category qualifies when its subject is visible and supports a question about that scene. More than one subject may qualify. A forced action that conflicts with the scene counts against the classifier. A low score, an unsupported category or no detected event counts as no suggestion. Both rows use this same event requirement.

- The old classifier proposed a bounce for a suspended ball (`blocked`), a rolling ball for a balloon (`c14`) and toppling for a block being placed upright (`e22`). The update abstained on the first two and selected a stack for the third.
- A potato falling into water (`c07`) fits a question about the liquid. The internal label contains “pouring”, but the user should never be told that the water was poured on that evidence.
- A visible subject may be incidental. In `0155`, CLIP picked a weight beside a rolling ball. In `0146`, it picked the box the ball passes behind. Both count as visible, even though neither identifies the moving ball.
- The updated model missed useful categories on `liquid-overfill` and `outdoor-flywheel`. Removing a threshold to force an answer could also produce misleading questions on other footage.

## How we tested

1. Decode up to the first 10.1 seconds with FFmpeg at 10 fps. Preserve aspect ratio with width at most 320 and height at most 450. Run [moment detection](../src/moments.js) on RGBA frames. Select the top window and take its first frame, the interior frame closest to the peak and its last frame. Two clips had no event, `e01` and `0062`.
2. Run the quantized CLIP vision encoder in Chrome with ONNX Runtime WebAssembly. The baseline used three centred squares. The [updated worker](../src/vision-worker.js) centres two squares on the measured change, clamping to the image boundary. Distributed changes use the centre. The last view resizes the entire frame to 224 × 224, retaining context but stretching non-square images.
3. Average cosine similarity over the three views for each [prompt group](../src/scenes.json). Require the winner to lead on at least two views. The minimum mean and lead over second place were 0.235 and 0.012 in the baseline, then 0.245 and 0.010 in the update. These values are empirical cutoffs, not probabilities. We compared cached image embeddings for development and checked the final worker separately.
4. Check browser decoding separately with `npm run build:vision` and `node tests/vision.cjs`. This tests the liquid example as a preset and a renamed file. Browser decoding can select different timestamps from FFmpeg. The test checks that both routes reach the same question, without exposing a filename to the classifier.

## Clip inventory

The repository includes 25 [gallery clips](../gallery/manifest.json), four [outdoor clips](../outdoors/) and 12 [examples](../examples/). The remaining 18 inputs were local copies of public footage. They are not required to run the browser test.

- Six named excerpts were `cut-paper`, `light-on-mug-block`, `light-on-statue`, `liquid-overfill`, `paint-on-glass` and `water-in-juice`.
- Twelve [Physics-IQ Original](https://github.com/google-deepmind/physics-IQ-benchmark) centre views came from take 1 at 16 fps. Their IDs were `0002`, `0008`, `0023`, `0032`, `0035`, `0062`, `0095`, `0104`, `0146`, `0155`, `0179` and `0182`.

For future comparisons, freeze the prompts and thresholds before opening a new test set. Score the selected subject and the question separately. Include examples with a moving camera, a stationary foreground object, an off-centre subject and no meaningful motion.

## First-pass evaluation on new recordings

We evaluated 12 previously unseen clips in Chrome 134 with the same neutral filename. Each of the nine new scenes had a centre view. Three had a second view. The initial rubric and the exact source checksums are in the [reproduction kit](../tests/scenes/README.md).

| Version | Compatible topic | Unsupported topic | No topic | Working numerical feedback |
| --- | ---: | ---: | ---: | ---: |
| Earlier browser player | 2 | 1 | 9 | 12 |
| First candidate | 2 | 2 | 8 | 12 |
| Second candidate | 2 | 1 | 9 | 12 |

On the nine primary views the second candidate found one compatible secondary detail, one unsupported topic and seven abstentions. The secondary detail was the water in a clip of a match going out. Only one of the additional views got a clear question about the main action, the changing liquid level in a siphon. The other viewpoint of the siphon lost a previously useful suggestion. A generic outline prompt about the duck and dominoes did not qualify. These results do not show better generalization. The interaction column checks numeric feedback and controls independently from topic quality.

The two candidates shared HTML SHA-256 `3df4c77eb2dc0a4fc3e2a2a6b31ec53c6f17c0fe98cf6e86530f99afbbc9d4cb`. The second used worker `5722d22839935e1a77e488b61e11eb44be4d708fa03d0ea1a60282815fbafcbe`. The current build includes later changes to timing, caching, activity selection and controls. Further runs on these clips are regression checks.

## Automatic second opinions on the same 12 clips

In a later run the automatic player offered five topics. The second model helped on the side view of a lit mug, but asked which details were visible through a cloud in a mirror shot of a rotating teapot. It missed the actual cloud of smoke. All 12 activities returned numerical feedback. Median time to the first activity was 6.0 seconds. The nine automatic second checks took another 27.2 seconds at the median.

After seeing those results we added a [caption check](../src/video-language.js) for smoke, steam and similar descriptions. In each consecutive pair of sampled frames, at least 12 pixels and at least one in sixteen active pixels must show relatively smooth, neutral changes. A change across more than 40% of the frame also fails the check. This rule is specific to the browser caption worker. It can reject colourful smoke and accept a moving shadow. It cannot establish what produced the change.

When we repeated the run with the check, the teapot reverted to **Find the change**. The question about the light remained. The smoke still got no specific suggestion. Four clips had a topic, including the generic outline prompt, and eight had a measured fallback. All 12 activities worked. The first activity took 6.1 seconds at the median and the nine second checks added 29.2 seconds at the median. These timings include other work on the same machine. The check was tuned with these recordings, so the change is a regression result. It does not estimate performance on new footage.
