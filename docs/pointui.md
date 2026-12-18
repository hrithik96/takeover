# Track a point

Pause on a clear view of the detail you want to follow. Select **Track a point**, then tap a textured mark or a corner on the subject. You can also move the ring with arrow keys, hold Shift for larger steps, and press Enter. If the player loses the detail, try a different mark away from the edge of the frame.

## Inspect the trail

The gold line shows the path up to the selected sample. The dotted line shows later positions. Click or drag along the trail to seek through recorded frames. Use the arrow keys to inspect overlapping paths one sample at a time. **Play from here** closes the tool and continues the original recording. **Back** returns to the time you started from.

## Follow camera

Select **Follow camera** to see a 2× crop around the detail. **Play track** runs the tracked interval from its beginning. Pause or drag horizontally across the video to scrub, then resume. The gold bar marks progress through the interval. **Replay track** starts the interval again. **Full frame** restores the trail at the selected sample.

The camera smooths the estimated positions using nearby samples on both sides and stays inside the source frame. Near a frame edge, the ring may move away from the center. The crop uses the recording. While a seek finishes, a lower-resolution sample may appear briefly.

## Read the data

**Save CSV** exports requested positions in seconds (`time_s`), analysis dimensions (`analysis_width_px`, `analysis_height_px`) and estimated coordinates (`tracked_x`, `tracked_y`) in analysis pixels from the upper left. The coordinates refer to the full analysis frame even when Follow camera is active.

The player requests up to three seconds around the playhead at 24 samples per second and 320 pixels wide, subject to clip length and memory limits. Source frames may repeat. A short track can mean that the detail became hard to recognize. Check that the ring stays on the same feature before using the data. Camera motion, occlusion, blur and similar textures can all affect the estimate.
