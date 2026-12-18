# Local video sampling

Load `src/decode.js` as a classic script in a browser with WebCodecs. The function reads only the supplied local file and uses a detached canvas. It creates no network requests, workers, persistent storage or object URLs.

```js
const controller = new AbortController();
const frames = await decodeSamples(file, {
  width: 320, height: 180, limit: 8, hz: 24,
  signal: controller.signal,
  onProgress: t => console.log('Media seconds', t)
});
```

Supply the output dimensions in pixels and the positive time limit in seconds. Choose dimensions that preserve the video's aspect ratio. The default rate is 24 Hz. On success each frame contains `{width, height, data, t}`. The `data` field holds row-major RGBA bytes in a `Uint8ClampedArray`. The timestamp `t` is the actual presentation time in seconds. Results start at zero, are strictly increasing and include no timestamp past the limit. Use timestamp differences for velocities. Variable frame rates and sparse footage can produce uneven gaps.

The caller should use the media element if the result is `null`. This covers missing WebCodecs, unsupported input, failed validation, decoder errors, timeout or missing selected frames. Calling `controller.abort()` rejects with `AbortError`, including during the file read. The decoder closes each output frame immediately after use and closes the session on completion, failure or cancellation.

## Timing and bounds

The reader handles ordinary nonfragmented MP4 with one AVC1 video track, one media data box and increasing chunk offsets. It ignores audio. It accepts no edit list or a single forward, unit-rate edit with the first presentation timestamp at the edit start. The media element handles other cases, including rotation, multiple edits, leading empty edits, fragmented video and other codecs.

Decode timestamps come from `stts`. Composition offsets from `ctts` and the edit start from `elst` place B-frames on the presentation timeline. For each time on the sampling grid, the reader chooses the nearest available frame within the time limit, preferring the earlier frame on ties. A selected frame appears only once. The decoder receives all samples through the last required decode index in their original order, including dependencies. Chromium can use different color conversions for WebCodecs and media element playback. Frame selection is deterministic, while exact RGBA values may vary across decoders.

- The file may be up to 60 MiB. The parser checks box boundaries, table lengths, run totals and sample byte ranges. It visits at most 4,096 boxes and accepts at most 65,536 video samples, each up to 16 MiB.
- The decoder checks the visible pixel rectangle against the MP4 sample entry. Display dimensions can differ for non-square pixels, as in Rolling racers (624 × 352, pixel aspect ratio 352∶351). The requested canvas dimensions determine the final shape.
- The declared video dimensions may span at most 4,096 pixels per side and 4,096 × 2,304 pixels in area. The decoder receives at most 2,048 compressed samples, queues up to eight pending decode requests and times out after eight seconds.
- The sampler lowers the rate across the whole interval to fit at most 300 frames and 85,000,000 bytes of returned pixels. The compressed input, metadata, canvas and browser-managed decoder surfaces use additional memory. These limits apply to each call separately.

## Verification

Run `node tests/decode.cjs` with Playwright available to Node and Google Chrome installed. Set `CHROME_PATH` to override the executable. The test reads the four named examples directly from disk. It checks real timestamps, gaps, frame selection against independent video seeks, output caps, cancellation, missing WebCodecs and malformed containers. Optional trailing paths benchmark additional eight-second 16 fps clips and verify all 128 timestamps.
