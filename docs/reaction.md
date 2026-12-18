# Catch the moment

Open **Timing challenge** after a short clip finishes loading. Study the target, select 1× or 0.5× speed, then choose **Start**. After a brief reminder the replay begins from an earlier sample. Tap the picture, use **Catch**, or press Space or Enter with Catch focused. Compare your sample on the left with the target on the right. **Retry** keeps the target. **New target** cycles through other motion samples when available. **Back to video** restores the original playhead, paused.

## Reading a score

The player subtracts the target timestamp from the displayed sample timestamp and rounds to the nearest millisecond. If you catch 1.875 s and the target is 2.000 s, you are 125 ms early in clip time. That difference represents 250 ms of playback at half speed. Zero means the samples matched. The score has about 42 ms resolution at 24 samples per second. A slower camera can repeat the same image across samples. Screen refresh, input delay and browser seeking also affect results. This is a practice game, not a reaction-time measurement.

## Target selection and limits

The player decodes up to four seconds locally around the motion timeline peak, falling back to the playhead or midpoint. It ranks changed frames using the motion profile, or changed pixel counts when no profile is available. Targets need at least 0.65 s before and 0.4 s after them. Alternate targets are more than 0.35 s apart. Camera shake or cuts can dominate the score used to select the target. A static section can produce no challenge. A hidden tab or a skipped target interrupts the attempt without awarding a score.

Samples and scores stay in memory and are discarded on exit, clip replacement or clear. The original video and timing exports remain unchanged.

Run `node tools/build.cjs` and `node tests/reactionui.cjs` with Playwright and Chrome available to exercise the offline player using a local file.
