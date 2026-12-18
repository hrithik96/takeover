# Contributing

Start with [the player guide](README.md) and [architecture](docs/ARCHITECTURE.md). A clean source tree needs Node.js for the build and FFmpeg for the standard tests. The player has no production package dependency.

## Change a detector

1. Reproduce the failure on generated data or licensed footage. Record the frame size, presentation times and expected behavior.
2. Add a small test in `tests/` and register it in `tools/test.cjs`. Include a nearby case where the engine should decline.
3. Keep the selector independent of filenames, preset IDs and reference labels. For a worker function, update both script lists in the build and test the main-thread fallback.
4. Run `npm test`, `npm run test:browser` and `npm run verify`. Review the player at phone and desktop widths. Check that clearing while analysis is in progress releases the old recording.
5. Report which examples informed development. Keep the existing frozen results as historical evidence. Save new scores separately. A public regression case cannot become an independent test again.

## Share evidence safely

Use synthetic reproductions where possible. Do not include private recordings, identifying filenames or private account data. For a new public fixture, record the source, creator, license, permitted modifications, source digest and exact conversion command. Include still-image and adaptation rights. Keep model-generated examples distinct from real footage.

Explain the user-visible change, what you measured, which assumptions remain and whether the app can still decline the action. Document any new dependency and its license. For security reports, follow [the privacy guidance](SECURITY.md).

## Rebuild a reviewed snapshot

After running the tests, use `node tools/verify.cjs --snapshot` to check the evaluated runtime and all three sets of reports. This command intentionally fails after changes to the frozen sources. Review and re-evaluate such changes before recording a new snapshot. Do not replace old evidence with new numbers under the old version.

For the reviewed snapshot, `python3 tools/release.py` writes local player and source ZIP files plus a checksum list in the parent directory. It replaces any previous release archives with those names. It extracts the source into a temporary directory, rebuilds it, checks the reports, runs the Node suites and compares both players byte for byte. Run the optional preview first if you want its hash in the list. Review the archive inventory before distributing anything.
