# Photographic playback for one ball

Use this renderer for an isolated round object with a fixed camera and nearly constant apparent size. Keep the graph overlay available whenever preparation returns `null`. No controls are added.

## Sampling and use

Supply 9–14 clean, evenly spaced frames over the visible track. Include the first and last measured positions, even if the ball has stopped. Aim for a width of 960–1280 pixels and a visible radius of at least 7 pixels. Use matching presentation timestamps for frames and observations. A frame is `{t,canvas}` and a point is `{t,x,y,r}`. Both arrays must be ordered by strictly increasing time in seconds. Use absolute video time, a common canvas size and pixel coordinates measured from the upper left, with positive y down. Scale x, y and r together if the detector used a smaller image.

```js
const photo = preparePhoto(frames, points);
if (photo) {
  const measured = photo.points;
  photo.draw(ctx, measured[0].t, measured[0]);
  // In later draws, pass the simulated centre in the same pixel coordinates.
  photo.draw(ctx, time, {x, y});
  photo.release(); // once playback has finished
}
```

Each entry of `photo.points` is a fresh `{t,x,y,r}` for one supplied frame, refined from the silhouette. When timestamps differ, preparation interpolates the coarse input points and clamps outside their time range. Each draw replaces the full scene at source size under the caller's transform. The caller owns the input canvases and may reuse them as soon as preparation returns. All source canvases must support reading 2D pixels.

## How it works and where it stops

The two most widely separated observations supply the background. One frame repairs the entire occupied area of the other, including the shadow. A feathered boundary joins the two views. A long stop cannot win a temporal majority and leave the ball behind.

The renderer checks local contrast, silhouette area, circularity, centre correction, apparent size and changes away from the subject. It also checks that the fitted endpoint silhouettes clear the repair boundary. A usable track needs at least seven nominal radii of displacement. Ambiguous silhouettes, other moving objects, camera motion, excessive blur and unreadable canvases can trigger fallback. These checks are heuristics. They cannot identify every hand, reflection or occlusion.

One well-resolved cutout supplies the photographed ball at constant median radius. Shadow opacity comes from measured darkening around the ball and blends between source times. A small contact shadow fades as the centre rises above its estimated support. The support estimate follows a near-horizontal track or uses the lowest observed centre for vertical motion. Lighting, rotation, perspective, surface geometry and collisions are not reconstructed. The background remains still. Limit poses to unobstructed regions where the same perspective and lighting make sense.

## Verification

Run from the project root.

- `node tests/photoplay.cjs` exercises synthetic rolling and arcing motion with an extended stop. It checks exact plate restoration, corrected centres, sprite appearance, shadow presence, resource release and rejection of a pan, a second object, an attached hand-like shape, a square, an ellipse and a stationary target. A memory-backed canvas records the layers without browser dependencies.
- `node tests/photoplay.cjs --real` adds a local FFmpeg check using `physics_samples/0023-ball-rolls-off.mp4`. Pass the path to that same development clip after `--real` if needed. It compares the restored background at each fitted position against a separate frame before the ball arrives. The maximum across those per-position mean absolute channel errors was 1.28 on a 0–255 scale at 960 × 540 in the development run. This measures background residue only.
