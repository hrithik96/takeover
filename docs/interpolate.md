# Local frame interpolation

Load `src/interpolate.js` and call `globalThis.interpolateFrame(a, b, u)` with two equal-size RGBA frames and a fraction from 0 to 1. For example, `u = 0.25` estimates the image a quarter of the way from `a` to `b`. The caller determines the fraction from timestamps. Each input has `width`, `height` and `data` in RGBA byte order. The function returns a fresh `{width, height, data}` with `Uint8ClampedArray` pixels. The endpoints return independent copies. Invalid dimensions, mismatched lengths, invalid fractions and suspected scene cuts return `null`. In that case, the caller can show the nearer recorded frame. Dimensions must each be at least 8 pixels, with at most one million pixels total. The intended size is 320 × 180.

The script runs entirely in JavaScript and requires no model, network access or dependencies. It matches overlapping 8 × 8 patches in two directions using up to three scales of luminance. A widespread color change triggers a second check for alignment after motion compensation, so a pan can still pass. Each patch contributes pixels along its estimated path. Contributions receive less weight when the reverse motion disagrees or the colors do not match. A small neighborhood supplies colors for low-confidence gaps. Pixels with no support fall back to a crossfade.

The estimate assumes roughly straight motion over a short interval. A sharp bounce, a thin moving limb, a newly exposed surface or a fast camera move can cause blur, ghosting or a missing detail. In the jump clip, the hand during the upward swing around frame 41 remains softer than the recording. The cut detector is heuristic and can miss similar-looking cuts or reject large lighting changes. Keep synthetic frames labeled and use recorded frames for measurements.

## Reproduce the checks

```sh
node tests/interpolate.cjs
node tests/interpolate.cjs --real
```

The first command checks translated objects at several fractions, independent copies, input preservation, invalid input, a scene cut and a textured pan. The second also needs FFmpeg on `PATH`. It decodes the three bundled clips to 320 × 180 RGBA using bicubic scaling and withholds every odd frame that has both neighbors. Only the two surrounding even frames reach the interpolator. Nearest chooses the earlier frame on a tie. Crossfade averages the two endpoints in floating point. All three methods use the same withheld references.

The table gives pooled RGB PSNR in decibels, where higher is better. Each cell shows **whole frame / changed pixels**. The changed-pixel subset uses positions where the sum of absolute endpoint RGB differences exceeds 60. This emphasizes moving areas on mostly static backgrounds, though it also includes lighting changes. No pairs were rejected.

| Clip | Withheld | Nearest | Crossfade | Interpolated | Median / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| `jump.mp4` | 41 | 26.77 / 10.15 | 29.73 / 13.41 | 36.61 / 20.73 | 9.1 / 10.4 |
| `example.mp4` (carom) | 169 | 32.90 / 14.64 | 36.64 / 18.81 | 38.61 / 21.28 | 9.5 / 13.9 |
| `second.mp4` (carom) | 104 | 29.14 / 14.46 | 32.10 / 17.86 | 36.10 / 22.39 | 11.8 / 15.2 |

Measured on an Apple M3 Pro with Node 24.14.1 and FFmpeg 8.1. Timing covers the interpolation call only, excluding decode, scoring and display. These clips were also used to tune the method. The scores describe these examples and do not establish accuracy on unfamiliar clips or performance in a browser.
