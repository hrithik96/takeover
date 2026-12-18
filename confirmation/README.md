# Independent confirmation set v1

This set contains 15 distinct scenarios from two productions. The ten positives have 86 visible target marks. Four controls have six stationary reference marks in total. The remaining scenario is ambiguous. Six positives have a label span of 0.5 seconds or less. Run the frozen analysis on decoded frames alone before reading labels or inspecting scene metadata. The diagnostic scoring rules in [the project guide](../docs/evaluation.md) apply with these counts in place of the original denominators. Report this set separately.

## Obtain and verify media

Run the following from a writable copy of this directory. Python 3.9+, curl, ffprobe and FFmpeg with libx264 must be on the path. The fetcher creates a local clips directory, checks the original SHA-256 before transcoding, and checks the dimensions, duration, frame count and reference SHA-256 of each silent result. It never replaces existing clips.

```sh
python3 fetch.py
python3 fetch.py --check
```

Pass optional IDs such as `c01 c02` for a partial download. If an upstream service rate-limits downloads, respect its retry delay and resume with the same command. The reference encodes used FFmpeg 8.1, libx264, CRF 22, four encoder threads and the fast preset. Encoder or decoder versions can change output bytes. Review these differences before explicitly using `python3 fetch.py --allow-reencode` to retain a new transcode. Original source verification still applies to fresh downloads. Existing files with different hashes require independent provenance checks. Label results with any changed hashes. All original retrievals were on 17 December 2026 UTC.

## Attribution and redistribution

The per-file credit, title, source page, license, source URL, modification, original hash and encoded hash are in [manifest.json](manifest.json). Keep this notice and that manifest with any copies of the corresponding media. No affiliation or endorsement is implied.

- All clips except c15 are from [Physics-IQ](https://github.com/google-deepmind/physics-IQ-benchmark#license-and-disclaimer), copyright 2024 DeepMind Technologies Limited, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 14 full-length center views are from take 1, 16 FPS. They were resized and transcoded without audio. The source materials are distributed “AS IS” without warranties or conditions. This is not an official Google product.
- [Flummiversuch (Gymnastikball-Rücksteighöhe)](https://commons.wikimedia.org/wiki/File:Flummiversuch_%28Gymnastikball-R%C3%BCcksteigh%C3%B6he%29.webm) (c15, seconds 2–6) is by Mathe-AC Lernwerkstatt Aachen © 2025, uploaded by Rhetos to Wikimedia Commons. This silent resized excerpt was resampled to 16 fps. The adaptation is distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), as listed on the file page. Retain that license on this adaptation. The source credits also specify CC BY 4.0 and request the Mathe-AC attribution above.

## Interpreting labels

An AI reviewer visually inspected contact sheets, marked centers manually and checked decoded crops with overlaid circles before detector evaluation. Local color differences against an earlier frame helped refine the tiny marble centers. Full-size crops provided an additional check for blurred drops. No detector output informed the marks. This is a single visual annotation pass with verification. There is no independent human adjudication, calibration or inter-rater estimate.

Each record in [labels.json](labels.json) names a target and its assumptions. A point gives the zero-based encoded frame, player time in seconds, normalized x and y from the top left, and estimated radial reading uncertainty in 960×540 pixels. Multiply x by 960 and y by 540. Approximate radius is a visual extent of the named target, using half the long dimension for elongated bodies. This makes radius-based scoring permissive along their narrow dimension. Inspect distance errors in addition to the radius count. Uncertainty is a judgment about blur, shape and visibility rather than a statistical confidence interval. Timestamps identify sampled frames exactly. Events between exposures cannot be timed to subframe precision.

The inclusive range spans the first to last mark. Only the listed points are annotated. Occlusion intervals are conservative inclusive windows of known invisibility and need not cover every hidden frame. Missing points are unobserved, not stationary. The clock measures playback and can differ from physical elapsed time, particularly for edited teaching footage. The set provides no metric depth, forces or ground-truth physical parameters.

The selection excludes the 12 previously sampled Physics-IQ scenarios and three additional development scenarios, as well as all 24 scenarios in the first diagnostic. It shares a production environment with some development clips, contains multiple cases from the same sets, and includes exceptionally short tracks. This is a targeted confirmation set, unsuitable for estimating population accuracy, proving generalization, or satisfying a separate private release gate.
