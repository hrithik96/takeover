# The filmed bridge hand

The corner and long shots use hand-traced masks for the two licensed excerpts of billclub’s *Carom billiards*. See [the media credits](MEDIA.md). The source frames are 1000 × 528 pixels at approximately 3.080 seconds and 1.911 seconds respectively. The player, shadow, hand and rear shaft come from one still per shot. The arm stays still during the stroke. The moving front shaft and tip use the existing simulated cue.

## Registration and rendering

`createBridge(still, scene, reg, order, sampleId)` accepts only the bundled IDs `pool` and `second`. Pass no ID for a local file. The function checks frame dimensions, striker identity and centre, then cuts out a radius of 2.1 times the measured radius around each recorded ball. It returns `null` for an unsupported setup.

The returned `angle` aligns the projected shaft with the opening between the fingers. This is a visual calibration, not a measurement of the original player’s exact impulse. Inside the callback to `matte.end`, call `bridge.draw(ctx, layout, turn, relative, pull)` in round one. It returns `true` when it handles the cue, including the end of its fade. Otherwise call `drawCue` as usual. Use the same table registration and translation for the mask, balls and cue.

The mask stays at its original coordinates. It applies only to centre hits within 0.027 radians (about 1.55°) of the calibrated angle and with the striker in its starting position. A second path clips the moving shaft at the index finger. A small additional draw at rest keeps the tip clear of the ball in projection. The ordinary stroke determines the final approach and contact. From 105 to 215 ms after impact the foreground and visible shaft fade together. The underlying table and simulated balls remain live throughout.

## Verification

Run `node tests/bridge.cjs` with Playwright and Chrome available. The test decodes both bundled videos offline. It checks the isolated foreground around each original ball, compares a patch on the hand with the recording, tests rest clearance and compares the contact region to the ordinary cue raster. It also checks disappearance after follow-through and rejection of mismatched samples, off-axis shots, spin and a moved striker. These are pixel and registration checks, not a validation of real-world shot physics or a general hand detector.

The long shot adds about 8 mm of draw at rest to preserve a two-pixel clearance around the detected striker across browsers. The added distance disappears before the forward stroke. At contact the test requires the same pixel coverage above half opacity with and without the hand mask. Individual channel values can differ by at most 2 out of 255 to allow for canvas rounding.
