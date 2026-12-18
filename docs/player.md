# Player interface

The player is a single offline document built from [the HTML shell](../src/player.html), [the stylesheet](../src/studio.css), [the player state](../src/player.js) and [the library](../src/library.js). Playback, analysis and simulation remain separate from presentation. Interface changes should not change solver inputs or the media lifetime rules in [the architecture](ARCHITECTURE.md).

## At rest

The recording occupies the main column. The title, explanation and one gold action sit directly beneath it. A short strip below shows four featured examples, with **View all** for the full catalog. **Library** in the header opens the same catalog and works on desktop and touch screens.

**Explore this video**, **Review timing and compare poses**, **Shot tools** and **Replay tools** are native `<details>` drawers. They begin closed and keep their controls out of the tab order until opened. Entering a different mode closes drawers that no longer apply. The scene-specific actions that change the recording, including **Choose the cut**, **Drag through time**, **Change jump height** and **Try this shot**, stay outside the drawers.

In Library view, search and filters apply to the complete catalog. Returning to the player restores the current recording without changing the playhead. The compact view ignores a previously typed search and shows the four featured examples again.

## Aiming and replay

- On a carom clip, **Try this shot** saves the recording's playhead, playback state and speed, then draws the simulated table at the detected setup. A click or tap on the table sets the heading. It does not fire. Hovering does not change a chosen heading.
- A primary press records a potential pull. Movement below six CSS pixels remains a tap. A longer drag changes launch speed and releasing it shoots. **Shoot**, the arrow keys and Enter also start a shot when no pull is in progress. Escape or pointer cancellation restores the heading, power and side spin that existed before that pull.
- **Shot tools** holds side spin and **Find a line**. The suggested line uses the same solver as a manual shot. **Restore aim** puts the previous heading, power and side spin back.
- During a comparison, the stage labels each pane **Recorded** and **Simulation**. For a trajectory-only renderer, the second label says **Path overlay**. Each pane keeps the recording's aspect ratio. Narrow portrait screens stack the panes. The rail controls one clock and one scrubber in both layouts.
- **Single view** hides the recorded pane without changing the attempt. **Try again** starts another attempt from the same initial layout. **Watch original** restores the saved playhead, playback state and speed when the attempt began in watch mode. A replay opened from watch uses the same return path.

Other scene types keep their existing primary actions and solvers. Their detail tools remain in the drawers. A missing activity falls back to recorded playback or review rather than offering a shot.

## Keyboard and focus

The interactive canvas receives focus when aiming starts. Arrow keys adjust the active input, Enter runs the primary action, and Escape cancels an in-progress pull or returns through **Watch original** when that action is available. Escape also works when focus is on a replay button. It does not intercept the full Library view, which handles Escape to return to the player.

After **Watch original**, focus returns to the primary action when present, otherwise to playback. After **Clear**, focus returns to **Open video**. After choosing a catalog item, focus moves to the recording's scene heading so the next Tab reaches the playback controls. The library toggle reports its expanded state.

## Checks

Run the build first. The interface checks use Playwright and Chrome, as described in the project README.

```sh
node tests/experience.cjs
```

This checks the desktop and phone layouts, closed drawers, aim without firing, labeled side-by-side and stacked panes, Escape from a focused button, saved-playhead restoration and the complete catalog. It uses Chrome device emulation. Physical phones and Safari remain unvalidated. The existing browser tests cover solver-specific controls, pointer cancellation, timing, tracking, export and privacy.
