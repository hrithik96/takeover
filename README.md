# Takeover

[**Play Takeover in your browser**](https://hrithik96.github.io/takeover/) · The first load includes all 41 examples (about 35 MiB). Use desktop Chrome for the best tested experience.

**Play a shot from a real video, then watch your attempt beside the original.** Pick one of 41 examples or open a video from your device. The player analyzes it locally and suggests an activity. No account, upload or API key is required.

![Recorded carom shot beside a simulated two-contact shot](docs/carom.gif)

*Adapted from [Carom billiards](https://commons.wikimedia.org/wiki/File:Carom_billiards.webm) by billclub, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Cropped, resized and paired with a simulated shot. [Media credits](docs/MEDIA.md).*

## Ask the video a question

In the [AI build](docs/VISION.md), choose a preset or open your own recording. Select a moment under the video. The available activities depend on what the frames show.

- **Predict the path** hides the next part of a tracked motion. Guess where the gold ring will go, then compare your answer with the recording and a constant-velocity prediction.
- **Inspect motion** lets you pin two spots and compare their strongest changes. If **Which peaks first?** appears, choose A or B and replay the samples at half speed.
- **Compare frames** lets you check the AI’s question against the footage. **Find the change** scores the strongest image change anywhere in the frame. A moving hand can score higher than the liquid it pours.

The web player downloads CLIP and its runtime on first use (about 100 MB). **Look closer** runs a second model, SmolVLM2, on three frames together (about 183 MB extra). Both run on your device. The portable launcher includes both models and automatically tries the second on uncertain moments. You can cancel it while continuing to play. A model can misread a scene. Your score comes from the images and timestamps. [How it works](docs/VISION.md) · [Use Gemma locally](docs/local-vision.md)

### Make a classroom exercise

[Export an offline activity](docs/moments.md#make-an-offline-exercise) from a local recording with the optional command-line tool. A learner can open one HTML file, make a prediction and replay the evidence without installing Takeover. The file includes visible frames, so review it before sharing.

## Play your first shot

Open the [live player](https://hrithik96.github.io/takeover/) and start at step 1 below. To build an offline copy instead, use Node.js 20 or later. The standalone file has no package dependencies and uses motion analysis without downloading AI models.

```sh
git clone https://github.com/hrithik96/takeover.git
cd takeover
npm run build
```

Open `dist/index.html` in desktop Chrome. You can disconnect from the internet before opening it.

1. On **Corner shot**, select **Try this shot**. Click the table to aim. Hold the mouse button, drag for power and release to shoot.
2. Choose **Compare** to see both shots on one timeline. Scrub to the first impact. **Replay tools** lets you save a silent comparison on supported browsers.
3. Choose **Try again** and open **Shot tools → Find a line** to see a route that can hit both balls. **Watch original** returns to the recording.

## What can I do with my own video?

Choose **Open video** or drop a clip onto the player. A ball rolling across a plain table, filmed from a fixed side view, is a good first test. The player estimates motion from visible details. If it cannot isolate a moving object, you can still review timing, compare poses or track a point.

| Library label | What changes | Try it on |
| --- | --- | --- |
| Simulate · 8 clips | An object moves in a reconstructed scene. | **Table roll** → **Try a change**. Drag the target closer for a slower roll. |
| Path overlay · 12 clips | A curve shows a predicted path over a still. | **Rebound**. Change the launch speed and compare trajectories. |
| Review · 21 clips | You work with the recorded frames. | **Downhill slide**. Try stopping on a target frame. |

These examples were selected to demonstrate the controls. In a separate test on ten new takes of familiar scenes, the browser located six recorded paths. Three simulated paths also met the [evaluation threshold](docs/RESULTS.md). An unfamiliar video may only support review.

<details>
<summary>More activities and keyboard controls</summary>

Open **Library** to pick an example. **Explore this video** contains the tracking, slow motion, particle, pendulum and timing tools.

| What you want to do | Where to start |
| --- | --- |
| Browse | Choose **Library** or **View all** to search by subject or action. Hover to preview. **Simulate** changes the scene, **Path overlay** draws a forecast and **Review** works with recorded frames. |
| Follow the camera subject | Open **Downhill slide**. Pause near the middle of the slide and select **Track a point**. Pick a high-contrast detail, then choose **Follow camera** for a 2× tracking crop. A different detail may work if the track ends early. |
| Practice timing | Choose **Timing challenge**, remember the target frame and tap when you see it again. Timing is measured in sampled video time. |
| Inspect a fast movement | Open **Hummingbird hover**. Select **Smooth slow-mo** and compare recorded and estimated frames. The preview is low resolution and may distort thin edges. |
| Displace particles | On **Duck shower**, choose **Stir particles** and drag from the marker. The particles respond to your gesture and estimated motion. The liquid in the recording stays unchanged. |
| Explore inertia | **Pendulum** attaches an illustrative weight to a feature in the video. Select a pivot with clear space below it, pull the weight and release. |
| Review a jump | Select **Power jump** and **Review jump**. Inspect the takeoff and landing frames. Air time comes from the clip. The height estimate assumes normal speed and equal center-of-mass height at both contacts. |
| Compare two poses | Choose your video and open **Review timing and compare poses**. Mark an interval, select a still, pin it and scrub to a second pose. Save six recorded frames to your device if useful. |
| Change the rebound | Try **Exercise ball** or **Sand landing**. Choose **Try a change**, drag up or down, then release. **Show paths** adds the measured and modeled trajectories. Reflections and contact shadows are approximate. |
| See what a lighter push does | Select **Table roll**, then **Try a change**. Drag the gold endpoint closer and release. **Compare** plays the recording and the simulated attempt together. |
| Teach motion | Try **Uphill return**, **Rebound**, **Vertical toss** or **Turntable**. The dashed line shows measured centers. The gold line is a model prediction. The vertical toss was filmed in slow motion. |
| Practice a carom | Select **Corner shot** or **Long shot**. Click to aim, hold and drag for power, then release. **Shot tools → Find a line** searches for a two-contact shot. After the balls stop, try another shot from their new positions. |
| Explore an unmodeled clip | Try **Magnet** or **Basket drop**. Drag the ring through the recording. Other videos may offer a prediction, a choice of edits or ordinary replay. |

Use the arrow keys and Enter on the interactive canvas. Escape returns to the recording. On a touchscreen, tap to aim and drag to play. Physical phones and Safari have not been validated.

</details>

## Film a useful clip

Keep the camera still. Use good contrast, a side view and a single clearly moving object. Leave some space before and after the movement. Capture normal-speed video for timing measurements. Keep the original frame rate when possible. In an earlier 12-clip test at 12 fps, four examples changed which control they offered. A phone recording of a ball rolling across a plain table is a good first experiment.

- Choose or drop one locally playable video up to 60 MiB. H.264 MP4 is the best tested format. Playback is muted.
- Automatic analysis targets 2–30 seconds of video, up to about 8.3 megapixels, with the action in the first ten seconds. Longer recordings can be scanned around the playhead from the review panel. Some containers, rotations and codecs use slower browser seeking.
- **Review timing** samples six positions across the chosen interval. A 1/30-second step is a time increment. It can skip or repeat frames. The gold portion of the motion graph suggests a loop based on image changes.
- **Save CSV** exports available measurements. An explicit local download survives **Clear**. Clear removes the current video from the player. See [privacy and security](SECURITY.md).

## What the simulation means

The engine fits image motion and tests it against later tracked positions. Where supported, dragging a target searches for a speed and direction that put the object near that point at the end of the observed interval. A miss is shown when the target is out of reach. This is a short, two-dimensional estimate. It cannot recover the true force, depth or weight of an object from arbitrary footage.

**Photographic simulation** reuses a photographed subject on a reconstructed background. **Trajectory overlay** draws an alternative on a still when moving the pixels would be unreliable. **Recorded motion** seeks the source video. Carom uses a separate table reconstruction and simulated cue. A [jump renderer](docs/athlete.md) reuses photographed textures on a fitted skeleton. The [billiards bridge hand](docs/bridge.md) uses calibrated masks on the two included shots near their original angle. It remains still. Neither feature generates arbitrary human movements. There is no generative video model or reinforcement learning training in the app.

![A slower tabletop roll compared with the recording](docs/comparison.jpg)

*Table roll from Physics-IQ © 2024 DeepMind Technologies Limited, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Resized and shown beside a simulated variation.*

## Build and test

| Command | Requirements and purpose |
| --- | --- |
| `npm run build:vision` | Build the web version with verified model assets. Requires curl and network access on the first build. |
| `npm run build` | Node only. Compile the local player. |
| `npm test` | Node and FFmpeg. Run solver, image-processing, timing and malformed-input checks. |
| `python3 tools/serve-vision.py --open` | Start the built AI player on loopback. Requires Python 3.10+. |
| `python3 tools/pack-vision.py` | After building the site, package the player and weights in `dist/Takeover-AI.zip`. |
| [Custom video evaluation](tests/scenes/README.md) | Reproduce the 12 recording checks and inspect the separate topic rubric. |
| `npm run test:browser` | Playwright and Chrome. Build, exercise all presets, check privacy, decode timing, cue interaction and background residue. |
| `npm run test:media` | FFmpeg and the bundled examples. Check tracking, interpolation and particle motion. |
| `npm run test:fixtures` | Optional. Run `node tools/development.cjs` first to fetch eight public 4K clips into `physics_samples/`. |
| `npm run verify` | Check media digests, local documentation links and deterministic rebuilds. |
| `npm run verify:snapshot` | Check the evaluated build, three browser reports and the historical confirmation build. |
| `node tools/preview.cjs` | After building, capture a silent side-by-side video in `dist/Comparison.mp4` using Playwright, Chrome and FFmpeg with libx264. |

For browser tests, make the `playwright` Node package resolvable and install Chrome, or point `CHROME_PATH` at a compatible executable. The recorded tests used Node 24.14.1, FFmpeg 8.1, Playwright 1.62.1 and Chrome 134.0.6998.166 on macOS. For a local test setup with Chrome installed, run `npm install --no-save --ignore-scripts playwright@1.62.1`. See [Contributing](CONTRIBUTING.md) before changing the frozen reports.

- [Player controls and accessibility](docs/player.md)
- [Point tracker evaluation](docs/flow.md) and [camera controls](docs/pointui.md)
- [Intermediate frames](docs/interpolate.md), [timing challenge](docs/reaction.md), [particles](docs/field.md) and [pendulum](docs/tether.md)
- [Optional Apple Vision pose extractor](native/README.md) for macOS
- [Architecture, interfaces and data flow](docs/ARCHITECTURE.md)
- [Evidence and reproducible evaluations](docs/RESULTS.md)
- [Carom classifier and training recipe](src/MODEL.md)
- [Research dataset catalog](docs/datasets.csv)
- [Contributing](CONTRIBUTING.md)

## License

The source code is licensed under [Apache 2.0](LICENSE). Media, thumbnails, derived imagery, model inputs and benchmark materials have separate terms. Keep [the attributions and ShareAlike requirements](docs/MEDIA.md) with the work.
