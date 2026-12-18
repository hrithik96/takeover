# Related-scene replication v1

This set checks **repeatability across takes of familiar scenes**. Its 16 center-view clips use Physics-IQ take 2. The same scenarios have appeared in take 1 in prior samples, development material or earlier diagnostics. Objects, lighting, timing and framing can be highly correlated. This set cannot establish new-scene generalization or performance on arbitrary videos.

## Selection and scope

[selection.json](selection.json) fixes all source IDs, categories and targets from the publisher's take-2 metadata before downloading the actual footage. Its SHA-256 was recorded before annotation as `c591b26679cc82566c2095a97e3fe90a5054d8bb06068bc485460dc2ed234c88`. This is an internal sequence record without an external timestamping authority. A pre-score source audit found three controls with different take IDs but identical original bytes. Each duplicated the corresponding take-1 object. The initial plan assumed different take IDs represented different footage. To enforce the different-take requirement, [selection-audit.json](selection-audit.json) records the exclusions, original and replacement source metadata, and final trial assignments. The replacement rule was frozen before downloading replacements. Use the first eligible distinct center-view take-2 IDs in numerical order among prior negative scenarios, excluding any repeated take-1 source MD5 and already selected scenarios. The audit SHA-256 is `62e2ab5146d86592ce35b668fd759e94b411a7775191e42bee18b26b911efdf4`. There were no other substitutions or group changes. Distinct source bytes exclude exact duplicates but cannot establish independence between filmed trials. All 16 clips use the same 16 fps source rate and entire eight-second duration. Only decoded frames and player times go to the solver.

The ten positives have 156 marks, the four controls concern substantial translation of stationary centers, and two ambiguous cases are reported separately. Use the [diagnostic scoring rules](../docs/evaluation.md) with these denominators. Report this set separately from the other diagnostics. The intended motion family in the selection is a sampling description. It does not assert a physically correct model for an entire clip.

All ten targets have at least six labeled frames. Some marks span different stages such as a drop, compression and a slight rebound. A few frames are double images or partial views. A count of six marks does not guarantee six clear positions within a single motion phase. In this particular take the ball on the long ramp leaves the frame without a clear return. The smaller inclined track has a visible reversal. A ball at the edge of a table leaves too quickly for a separate falling trajectory. The notes in [labels.json](labels.json) document limitations for each trial.

## Obtain and verify media

Run the following from a writable copy of this directory. Python 3.9+, curl, ffprobe and FFmpeg with libx264 must be on the path. The fetcher creates a local clips directory, checks the original SHA-256 before transcoding, and checks the dimensions, duration, frame count and reference SHA-256 of each silent result. It never replaces existing clips.

```sh
python3 fetch.py
python3 fetch.py --check
```

Pass optional IDs such as `r01 r02` for a partial download. If an upstream service rate-limits downloads, respect its retry delay and resume with the same command. The reference encodes used FFmpeg 8.1, libx264, CRF 22, four encoder threads and the fast preset. Encoder or decoder versions can change output bytes. Review these differences before explicitly using `python3 fetch.py --allow-reencode` to retain a new transcode. Original source verification still applies to fresh downloads. Existing files with different hashes require independent provenance checks. Label results with any changed hashes. All original retrievals were on 17 December 2026 UTC.

## Attribution and redistribution

The per-file credit, title, source page, license, source URL, modification, original hash and encoded hash are in [manifest.json](manifest.json). Keep this notice and that manifest with any copies of the corresponding media. No affiliation or endorsement is implied.

- All clips are from [Physics-IQ](https://github.com/google-deepmind/physics-IQ-benchmark#license-and-disclaimer), copyright 2024 DeepMind Technologies Limited, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The 16 full-length center views are from take 2, 16 FPS. They were resized and transcoded without audio. The source materials are distributed “AS IS” without warranties or conditions. This is not an official Google product.

## Interpreting labels

An AI reviewer visually inspected contact sheets, marked centers manually and checked decoded crops with overlaid circles before detector evaluation. For the small yellow marble, local color differences from the initial background aided center placement. The reviewer checked all centers against decoded image crops and revisited blurred or partially hidden cases at full size. No detector output informed the marks. This is a single visual annotation pass with verification. There is no independent human adjudication, calibration or inter-rater estimate.

Each record in [labels.json](labels.json) names a target and its assumptions. A point gives the zero-based encoded frame, player time in seconds, normalized x and y from the top left, and estimated radial reading uncertainty in 960×540 pixels. Multiply x by 960 and y by 540. Approximate radius is the apparent radius of the target ball in the encoded image. Uncertainty is a judgment about blur, shape and visibility rather than a statistical confidence interval. Timestamps identify sampled frames exactly. Events between exposures cannot be timed to subframe precision.

The inclusive range spans the first to last mark. Only the listed points are annotated. Occlusion intervals are conservative inclusive windows of known invisibility and need not cover every hidden frame. Missing points are unobserved, not stationary. The clock measures playback and can differ from physical elapsed time, especially where a source frame blends several exposures. The set provides no metric depth, forces or ground-truth physical parameters.
