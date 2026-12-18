# Local pose extraction on macOS

From the project root, use the installed Swift compiler and Apple Vision to analyze a short local video. The executable takes a file path and writes JSON to standard output. No network service or extra model download is used.

```sh
out=$(mktemp -d)
swiftc native/Pose.swift -o "$out/pose"
"$out/pose" examples/jump.mp4 > "$out/jump.json"
echo "$out/jump.json"
```

The extractor reads the first video track with AVFoundation. It keeps the pose results in memory until decoding finishes. Errors go to standard error with a nonzero exit status. Keep the output private when working with identifiable footage.

## Interpreting a frame

`width` and `height` give the oriented image dimensions in pixels. Each entry in `frames` has a presentation time `t` in seconds, a `body` dictionary and an array `hands` of up to two dictionaries. Each joint holds `[x, y, confidence]` in the range 0 to 1. The origin is the upper left. Multiply x by width and y by height for display coordinates. The extractor omits out-of-bounds and zero-confidence points. A missing body gives `{}` and missing hands give `[]`. Preserve these gaps when reviewing a movement.

Body keys include `nose`, `neck`, `root`, `leftWrist` and `rightAnkle`. Hand keys include `wrist`, `thumbTip`, `indexMCP` and `indexTip`. See the two name maps in [Pose.swift](Pose.swift) for the full list. The extractor chooses the body with the largest sum of visible joint confidences independently per frame. Hands are independent detections. Neither array position nor body selection establishes identity over time. Verify apparent contacts against the footage.

## Local validation

Run `node native/validate.cjs` to compile a temporary binary, check argument handling and validate the three [credited example clips](../docs/MEDIA.md). The checks cover dimensions, frame counts, timestamps, coordinate and confidence ranges, nose above ankle in most jump frames and index fingertip detection in each carom shot.

| Clip | Frames | Body present | Any hand | At least one index tip with confidence ≥ 0.5 |
| --- | ---: | ---: | ---: | ---: |
| jump.mp4 | 83 | 83 | 68 | 40 |
| example.mp4 | 339 | 0 | 227 | 173 |
| second.mp4 | 210 | 139 | 86 | 47 |

These are frame counts from a local Apple Silicon run with Swift 6.1.2. They measure detection coverage only. The clips have no reference joint annotations in this test. Vision results can vary by system. Rotated and mirrored footage was outside this validation set.
