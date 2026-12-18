# Pendulum overlay

Pause a video near an interesting movement and choose **Pendulum**. Click a visible detail with room below it, or try **Suggest a pivot** when available. In *Corner shot*, try the yellow ball before the strike. An untextured area such as the middle of the cloth may give no track.

Drag the gold bob and release it. Each pull restarts the replay from the first tracked frame with zero relative angular velocity. The mint ring follows the smoothed pivot and the fading gold trail covers the preceding 0.62 seconds. **Show original** hides the overlay without changing the playback position. **Move pivot** returns to the moment you chose. **Done** leaves the tool.

With the canvas focused, use the arrow keys to place the cursor, Shift for smaller steps, and Enter to attach. Left and right adjust the initial angle in five-degree steps. Enter releases or pauses. Escape returns to the player.

## What drives the swing

`sampleWindow` reads up to four seconds near the playhead at a nominal 15 samples per second. `followPoint` follows a small patch in either direction. Only contiguous tracks spanning at least 0.3 seconds are used. Suggested pivots rank image corners with preference for local changes. They must pass the same tracker as a click.

`solveTether(path, length, angle, damping)` takes timestamped pixel positions, the rod length in pixels, an initial angle in radians from downward vertical toward screen right, and a damping coefficient in inverse seconds. Each interior position is averaged with the time-weighted line through its neighbors. A natural cubic spline supplies the pivot and its acceleration. With positive y down, the angular equation is

```text
θ″ = −(9.81 / 0.5 − ay / length) sin θ − (ax / length) cos θ − damping θ′
```

A fourth-order Runge–Kutta step of at most 1/240 second advances the state. The default damping is 0.46 per second. Playback uses video time, so pausing and changing replay speed preserve the simulated path.

This is an illustrative rigid pendulum. A virtual 0.5 m rod defines the picture scale. The video supplies image motion only. Camera movement, perspective, drift, smoothing and sampling errors can change the response, and the bob may leave the frame. No depth, collisions, occlusion or force back on the filmed object is modeled.

Run `node tests/tether.cjs` for the solver checks.
