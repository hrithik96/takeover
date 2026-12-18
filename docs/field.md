# Stir the particles

Choose a moment with visible motion and open the particle tool. The cyan ring marks a region of moving detail. Drag the gold handle away from the ring and release to push the particles. Arrow keys move the handle and Enter runs the experiment. Return the handle to the center for no added push. Compare places the recording beside the same footage with simulated particles.

**Only the particles are simulated.** The video stays unchanged. The overlay illustrates how a push changes a two-dimensional velocity field driven by image motion. It cannot predict where the real liquid or smoke would go. Particles can cross objects in the scene. Camera movement, moving solid objects and changing reflections can all drive the field.

## How it works

- The player samples up to eight seconds near the playhead at 12 samples per second. The engine searches a ±6 pixel window for matching brightness patches on a grid of at most 40 × 40 cells. It rejects weak changes and matches that barely improve on zero displacement. It looks for three consecutive intervals with at least two matches each, favoring sustained movement near the peak. If the footage lacks that evidence, the player returns to the recording.
- The initial ring centers on a cluster of matches. The drag adds a localized push that decays with time. The solver blends the estimated motion and the push into the face velocities, then performs 24 Gauss–Seidel pressure iterations and subtracts the pressure gradient. This approximately reduces divergence on a closed rectangular grid. The pressure is a numerical correction with no calibration to physical units.
- The solver moves 360 tracers through interpolated velocities at 30 steps per second. Tracers periodically respawn near the ring and moving patches. A fixed seed and up to four seconds of cached positions keep seeks and replays consistent. When the player has no synchronized video frame, the backdrop uses the closest decoded sample.

## Checks

Run `node tests/field.cjs` for synthetic translation, still frames, a cut, global flicker, pressure projection, drag direction, frame selection and replay. `node tests/field.cjs --real` adds two bundled examples and requires FFmpeg. Pass specific moving video paths after `--real` to check additional clips. That check expects an accepted motion window in each supplied clip. A small fast object can leave the search window between samples, so some moving clips will be skipped.
