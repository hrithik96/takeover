# How a recording becomes a challenge

What happens first when a ball bounces? The contact, the change in direction or a shift in its shadow? Takeover lets you check the recording, make a prediction and examine how you got the result. The models suggest things to look for. The recording supplies the measurements.

## Try it

Open the [local AI example](http://127.0.0.1:8080/#ai) after following the build steps below. This opens the filling glass. Use **Open video** for a recording of your own. In this view, choosing a different clip from **Library** also starts analysis. The model receives images without a filename or a preset ID.

| Question | What to do | What the answer means |
| --- | --- | --- |
| Where does the liquid level change? | Choose **Compare frames** and drag the divider across the glass. | Compare the visible liquid with the rim. This is an unscored observation. |
| Where is the strongest visible change? | Choose **Find the change** and tap anywhere in the picture. | White marks your pick. Gold highlights image changes around the measured peak. The ring can be on a hand, shadow or background detail. Compare the exact pair used for the map. |
| Which spot peaks first? | Choose **Inspect motion**, sometimes under **Explore this video**. Move the gold ring, pin A and drag to B. | The bars show changes in the two patches. A time difference describes the recording. It does not establish a cause. |
| Can you predict a reversal? | Choose **Library → Uphill return → Predict the path**. Watch the first part and tap where you expect the marked detail to be. | The recording reveals the position. Check your miss against continuing at the same average velocity. [Tracking and scoring](forecast.md) |
| What if the interesting part is later? | Seek, pause and select **Analyze here with AI** under **Explore this video** or **Review timing and compare poses** on longer recordings. | A new three-second scan replaces the earlier moments. |

Up to three thumbnails appear in time order. Takeover selects its strongest candidate first. Select another thumbnail to seek and analyze it. If two events overlap, motion analysis may treat them as one. No distinct event means a comparison of two stills without a model call. An uncertain model answer leaves the measured activities available.

### Make a prediction with two spots

Open **Inspect motion** and select **Which peaks first?** when available. Look at the first frame and choose A or B. The answer shows the time of each ring’s largest colour change. Select **Replay ½×** or scrub the bars to check what moved. You can move B to ask a different question. A spot may begin moving well before its largest change.

For a repeatable example, open [the ramp recording](../examples/0020.mp4) as a local file in Chrome. In one run, the ring on the right peaked 600 ms earlier. Another browser can decode different frames. [Selection rules and checks](moments.md#comparing-two-spots)

### Automatic second opinion

The local launcher opens `http://127.0.0.1:8080/#auto`. When CLIP cannot suggest a supported topic for a detected moment, SmolVLM2 reads those three frames automatically. The motion controls work during that check. **Cancel** stops the second model. Returning to a cancelled moment does not start it again. **Look closer** lets you retry. No second model starts when the recording has no clear change.

Open `/#ai` in a fresh tab for manual control. Remote sites always require a click for the second model. The separate local Gemma player uses a single model.

## Which version should I use?

| Version | How to run | Where the frames go |
| --- | --- | --- |
| Browser AI | Build the site below and open `/#ai` | CLIP and optional SmolVLM2 run in browser workers. The server supplies static files. |
| [Local Gemma](local-vision.md) | Run the Python launcher with an existing local model | Three JPEG stills go to a service on this computer. Native Ollama and its OpenAI-compatible interface are supported. |
| Offline HTML | Run `npm run build` and open `dist/index.html` | The tab analyzes motion without a scene model. The offline page blocks network connections. |

CLIP adds about 100 MB including the runtime on first use. Its worker stays available for another moment in the same clip for up to 45 seconds of inactivity. **Look closer** adds about 183 MB of weights and vocabulary. It can take a minute. Cancel stops the second worker and keeps the first activity. The browser may cache static files. **Clear** terminates browser workers and discards the current clip, thumbnails and results. See [security and privacy](../SECURITY.md) before opening sensitive footage.

## Where the answer comes from

1. **Find a window.** For supported 2–30 second clips the automatic pass looks at roughly the first ten seconds. Other readable clips of at least 0.35 seconds can use a shorter window. The [moment detector](moments.md) compensates for some camera movement, ranks sustained changes and avoids crossing detected cuts. The fast decoder preserves sample timestamps for activities. A browser seek may land on a neighbouring frame.
2. **Classify the scene.** [CLIP](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/6b7c523703ae26e39be4b03774966f8571c7f523) compares three images with 41 groups of text prompts. The first two images use square crops around the strongest local change, or the centre for distributed movement. The last image includes the whole view. A theme requires two frame votes, mean cosine similarity of at least 0.245 and a lead of 0.010. These are empirical thresholds. Several categories have no question. A prompt about a ball rolling on a table also requires a verified moving feature, which still cannot prove rotation.
3. **Ask for a second interpretation.** [SmolVLM2 Video Instruct 256M](https://huggingface.co/HuggingFaceTB/SmolVLM2-256M-Video-Instruct/tree/9cda5c165b28c68a52e9bb542d2b89f0f6963709) reads the three images together and generates a short sentence. The player maps supported descriptions to authored questions and never displays raw captions. This can help with scenes outside CLIP’s fixed list. A model can also be wrong about the subject or its motion. For example, the model suggested a cloud near a rotating teapot. The browser now rejects plume descriptions when either image pair lacks enough smooth, approximately neutral change. This can also reject real smoke. [Evaluation and limits](scene-eval.md)
4. **Check the images.** The comparison shows the first and last frames, with sharper stills up to 1280 pixels on the long side when they agree with the preview. **Show changes** highlights mean absolute RGB differences over 12% of channel range. The scored location challenge instead uses the compensated change map for a specific pair, with the marker at a weighted cluster centre. The time challenge measures the gap to a sample, not human reaction time. The simulation engine requires separate physical evidence.

## Reproduce the hosted build

Use Node 24 and curl. The two build scripts fetch public assets at fixed revisions and verify their SHA-256 digests. They never fetch a user's clip. The text encoder stays in the build cache. Deployment includes the image encoder, text vectors, optional video model, runtime, notices and player.

```sh
npm run build:vision
python3 tools/serve-vision.py --port 8080
```

Open [the example](http://127.0.0.1:8080/#ai). Use HTTPS for remote hosting. Keep JavaScript module MIME types and the directory layout intact. To check the models with Chrome and Playwright, run `node tests/vision.cjs`. The test serves the built files on loopback and audits requests, model corruption, cancellation and a renamed upload. `node tests/challenge.cjs` checks touch and keyboard feedback. `python3 tests/local-vision.py` checks the local launcher without requiring an inference server.

## What happened in real uploads

[Development checks](scene-eval.md) found a compatible subject on 29 of 59 clips. Those videos influenced the model settings. A visible subject can be incidental to the action.

A separate test used 12 previously unused 4K [Physics-IQ](https://physics-iq.github.io/) videos, nine scenarios and three additional camera angles. All 12 produced working numerical feedback. The second candidate offered a specific topic three times. One addressed the main action, one identified a secondary detail, and one was too generic for the prewritten rubric. Nine received no specific topic. The original version also offered three topics. There is no evidence here of improved recognition on unseen videos.

In one case a flame went out over water. The classifier identified water and missed the flame. A separate local Gemma experiment described the fading flame, but also mistook a descending transparent cover for a rolling ball in another recording. Constraining Gemma to choose from a menu did not fix these errors. We kept the short description and added questions for changing light, clouds, occlusion and groups of moving pieces. Those changes were made after the evaluation. Replaying these clips now checks for regressions only.

The same image can support more than one explanation. A moving reflection can matter more to the score than the object casting it. Treat the questions as starting points. The player cannot recover hidden motion, measure mass or regenerate arbitrary people and scenes.

## Third-party notices

The browser uses [ONNX Runtime Web 1.22.0](https://github.com/microsoft/onnxruntime/tree/v1.22.0) and Xenova's conversion of OpenAI CLIP under the MIT licenses below. SmolVLM2 model files and tokenizer are distributed under [Apache 2.0](../LICENSE). The model files are served unchanged. The worker implementation, prompts and integration are part of Takeover. No Gemma weights are redistributed.

MIT License

Copyright (c) 2021 OpenAI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
