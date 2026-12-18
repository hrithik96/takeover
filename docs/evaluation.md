# Independent motion diagnostic

Use this diagnostic to ask where the chosen track lands on real video. It covers 24 scenarios across two productions. The targets, manual visual marks and rules below were fixed before scoring. The annotating AI reviewer had no access to detector code or predictions. The marks are estimates without independent human verification. Read [the annotation notes and credits](../benchmark/README.md) before using or redistributing the footage.

## Reproduce from the project root

Use Node 20 or later, Python 3.9 or later, curl, FFmpeg with libx264 and ffprobe. Make a local media directory outside this checkout. The following shell commands download licensed video sources, verify and transcode them, run the solver and print the summary. Only the metadata and retrieval code are included with this project.

```sh
media=$(mktemp -d)
cp benchmark/{README.md,fetch.py,manifest.json,labels.json} "$media/"
python3 "$media/fetch.py"
python3 "$media/fetch.py" --check
node tools/evaluate.cjs "$media" > "$media/report.json"
node -e 'const r=require(process.argv[1]); console.log(r.groups, r.localizedPositives, r.raw, r.forecast)' "$media/report.json"
```

Use Bash or zsh for brace expansion in the copy command. Keep the media directory for repeat runs. For a different encoder build, see [the retrieval instructions](../benchmark/README.md). If the original source bytes were verified and the only change is re-encoding, pass `--allow-reencode` to the fetcher and after the directory argument to the scorer. Changed video hashes appear with `exact: false` and should be disclosed. The scorer always requires the exact packaged labels and manifest.

The CLI uses FFmpeg's bicubic scaler at 320×180 and preserves all frames. Frames have RGBA byte data, width, height and playback time equal to frame index divided by 16. The solver sees no filenames, labels, target identities or time windows. It gets the entire clip, including quiet periods. The report records the JS module hashes, scorer hash, reference hashes, actual media hashes and tool versions. An absent video, failed decode or thrown exception aborts the run. Only a normal solver abstention counts as an abstention. This tests the analysis path separately from browser decoding and presentation.

## Rules fixed for version 1

- **Selection** counts any returned model, separately for positives, controls and ambiguous cases. A selected model may lock onto another real object. Selection alone establishes no accuracy.
- **Raw position error** uses the selected track's first observation at the marked time, allowing less than one microsecond of floating-point drift. It uses neither interpolation nor a fitted position. Rescale the returned coordinates by three to the 960×540 reference image. Compare the Euclidean center distance in those pixels against the target's approximate radius. The tighter `withinUncertainty` count uses the reviewer’s estimated reading uncertainty. Both thresholds are inclusive.
- **Localized positives** require at least three raw observations within one radius and at least half of all marks on that clip within one radius. Missing observations count against this threshold. The denominator is all ten positives, including abstentions. This measure checks target localization only. It does not require a correct physical model.
- **Raw coverage** is the number of comparable raw samples divided by all 89 positive marks. Pooled point metrics give clips with more marks more weight. Median and mean errors summarize finite matches only and are null when none exist. Always report the sample denominator, missing count and localized clip count with these errors.
- **Forecast position error** compares the model forecast with independent marks strictly after the split and within the inclusive model time range. A nonfinite or absent position is missing. The eligible marks depend on model selection and timing, so give their count alongside all 89 marks. Track selection sees the full clip. This retrospective check cannot establish prospective forecast performance. Avoid comparing methods on different eligible subsets without stating the difference.
- **Internal diagnostics** preserve the model's own kind, time boundaries, error and baseline. These compare with solver observations or use model-specific criteria. Keep them separate from the external errors in reference pixels.
- **Controls** report selection and abstention on all six clips. The negative condition refers to substantial translation of the named rigid target. A cover may move, surface markings may rotate or liquid may flow. Inspect a returned model for its target before calling a selection a physical false positive. Control anchor points serve as review aids only.
- **Ambiguous scenes** report selection and abstention separately for eight clips. They contribute to neither localization nor control counts. They test scope and interpretation without an assigned correct output.

The labels are sparse. A single camera cannot establish metric acceleration or causal forces here, and radius-based scoring is more permissive for a larger target. A solver can legitimately track another object in a multi-object scene while missing the named target. Never use this small diagnostic as a private release gate or as an estimate of accuracy on arbitrary web videos. After reviewing these examples or tuning against results, describe subsequent runs as regression checks on known scenarios.
