# Motion diagnostic v1

This set contains 24 distinct, deliberately selected video scenarios. There are 10 positive target tracks with 89 visible center marks, 6 controls with 10 stationary reference marks, and 8 ambiguous scenes without a correctness label. Filenames give no hints about the intended target. Pass only decoded frames and presentation timestamps to a solver. Keep this directory and the report out of the runtime bundle.

## Obtain and verify media

Run the following from a writable copy of this directory. Python 3.9+, curl, ffprobe and FFmpeg with libx264 must be on the path. The fetcher creates a local clips directory, checks the original SHA-256 before transcoding, and checks the dimensions, duration, frame count and reference SHA-256 of each silent result. It never replaces existing clips.

```sh
python3 fetch.py
python3 fetch.py --check
```

Pass optional IDs such as `e01 e02` for a partial download. If an upstream service rate-limits downloads, respect its retry delay and resume with the same command. The reference encodes used FFmpeg 8.1, libx264, CRF 22, four encoder threads and the fast preset. Encoder or decoder versions can change output bytes. Review these differences before explicitly using `python3 fetch.py --allow-reencode` to retain a new transcode. Original source verification still applies to fresh downloads. Existing files with different hashes require independent provenance checks. Label results with any changed hashes. All original retrievals were on 17 December 2026 UTC.

## Attribution and redistribution

The per-file credit, title, source page, license, source URL, modification, original hash and encoded hash are in [manifest.json](manifest.json). Keep this notice and that manifest with any copies of the corresponding media. No affiliation or endorsement is implied.

- All clips except e04 and e14 are from [Physics-IQ](https://github.com/google-deepmind/physics-IQ-benchmark#license-and-disclaimer), copyright 2024 DeepMind Technologies Limited, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 22 full-length center views are from take 1, 16 FPS. They were resized and transcoded without audio. The source materials are distributed “AS IS” without warranties or conditions. This is not an official Google product.
- [Freier Fall ohne Anfangsgeschwindigkeit](https://commons.wikimedia.org/wiki/File:Freier_Fall_ohne_Anfangsgeschwindigkeit.webm) (e04, seconds 10–16) and [Senkrechter Wurf nach oben (Steigzeit)](https://commons.wikimedia.org/wiki/File:Senkrechter_Wurf_nach_oben_%28Steigzeit%29.webm) (e14, seconds 7–16) are by Mathe-AC Lernwerkstatt Aachen © 2024, uploaded by Rhetos to Wikimedia Commons. These silent resized excerpts were resampled to 16 fps. Both adaptations are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as listed on the file pages. Retain that license on these adaptations. The source credits also specify CC BY 4.0 and request the Mathe-AC attribution above.

## Interpreting labels

An AI reviewer visually inspected contact sheets, marked centers manually and checked decoded crops with overlaid circles before detector evaluation. Color masks provided an additional check on the mug, toy duck and small red juggling ball. No detector output informed the marks. This is a single visual annotation pass with verification. There is no independent human adjudication, calibration or inter-rater estimate.

Each record in [labels.json](labels.json) names a target and its assumptions. A point gives the zero-based encoded frame, player time in seconds, normalized x and y from the top left, and estimated radial reading uncertainty in 960×540 pixels. Multiply x by 960 and y by 540. Approximate radius is a visual extent of the target body, excluding projections such as a mug handle. Uncertainty is a judgment about blur, shape and visibility rather than a statistical confidence interval. Timestamps identify sampled frames exactly. Events between exposures cannot be timed to subframe precision.

The inclusive range spans the first to last mark. Only the listed points are annotated. Occlusion intervals are conservative inclusive windows of known invisibility and need not cover every hidden frame. Missing points are unobserved, not stationary. The clock measures playback and can differ from physical elapsed time, particularly for e14. The set provides no metric depth, forces or ground-truth physical parameters.

The selection excludes the 12 previously sampled Physics-IQ scenarios and three additional development scenarios. It shares a production environment with some development clips, contains multiple cases from the same sets, and includes exceptionally short tracks. This is a targeted diagnostic, unsuitable for estimating population accuracy, proving generalization, or satisfying a separate private release gate.
