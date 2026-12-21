# Use a local vision model with Takeover

To try a free-form description of a movement, run the player with **Gemma 4 E4B** through your own Ollama instance. You need the source checkout, Node.js 20+, Python 3.10+, desktop Chrome and a trusted Ollama service with the vision-capable `gemma4:e4b` model already available at `127.0.0.1:11434`. The launcher does not install software or pull weights. The default mode uses no API key.

From the repository root, run these commands.

```sh
ollama show gemma4:e4b
npm run build
python3 tools/local-vision.py
```

1. Open [the local player](http://127.0.0.1:8787/) and look for **Local AI** in the footer. If the port is busy, start the launcher with `--port 8788` and follow its printed URL.
2. Choose **Open video** and select a short, steady recording with a clear change. Try pouring liquid into a cup. The browser samples three stills around a strong change and sends them to your local model. When no clear peak stands out it offers a comparison without calling the model.
3. Look below the player for a suggestion. Open it to inspect the evidence. Gemma can mix up objects, miss a cut between frames or describe the wrong direction of change. Compare its interpretation with the recording. A suggestion does not establish a physical cause or validate a simulation.
4. Choose **Clear** to leave the clip. Use Ctrl+C in the terminal to stop the launcher.

If the model is unavailable, the player can still use the recorded frames. A first inference may take longer while the model loads. One request runs at a time. If you switched clips mid-analysis, wait for the previous request to finish and reopen the clip. Check `ollama show gemma4:e4b` and confirm that Ollama is running on the default local port. The launcher ignores proxy settings and custom Ollama host names.

## Use Ollama’s OpenAI-compatible endpoint (optional)

```sh
python3 tools/local-vision.py --openai
# If the trusted local model server uses a different port:
python3 tools/local-vision.py --openai --model-port 11435
```

This switches the launcher from native Ollama `/api/chat` to `POST /v1/chat/completions` at `127.0.0.1`, port 11434 by default. The requests still use `gemma4:e4b`. The model server must accept three JPEG image parts in a chat message, `reasoning_effort: "none"`, and a non-streaming text completion. The player and its `/describe` response do not change. Omitting `--openai` leaves native Ollama in use.

Ollama on loopback normally does not need authentication. If a trusted localhost endpoint does require a bearer token, inject `TAKEOVER_VISION_API_KEY` into the launcher’s environment using your local secret manager. Do not paste the value into chat or put it on the command line, in a repository file, or in browser settings. The launcher uses the value only in its server-side `Authorization` header and does not write it to disk or forward it to the browser. It rejects a caption containing a verbatim echo of that token. It ignores the variable in native mode.

Remote URLs, host overrides, browser-supplied model settings, and redirects are not supported. This does **not** connect to Nexus or an external API. Do not point the launcher at a local proxy that relays frames off-device.

## What leaves the tab?

**Three JPEG stills go to local processes on your computer.** The browser sends them to the launcher, which forwards them with a fixed prompt to the selected loopback backend. The browser does not include audio, the video file or its name. Frames may contain sensitive details. Use this mode only if you trust your computer, browser and Ollama installation.

The launcher serves only the built player and a fixed `POST /describe` route. It binds to IPv4 loopback, checks the host and browser origin, refuses cross-origin reads and does not follow redirects. It accepts three base64 JPEGs up to 512 KiB each and 1024 pixels per side. It writes no frames, observations or access logs to disk. Local processes can impersonate browser requests. Do not expose or forward these ports to a network.

**Clear** cannot recall frames already sent to the model process. Inference may finish after you leave a clip. The operating system and Ollama control their own memory, caches and logs. To keep all selected frames inside the browser, open the standalone `dist/index.html` directly. That file retains its original network restrictions.

## Check the launcher

After building, run `python3 tests/local-vision.py -v`. The tests start temporary loopback servers and cover both backends, request limits, origin checks, redirects, upstream socket timeouts, malformed replies, and non-disclosure of a fake token. They do not require a running model. For a live check, select a video in the local player and inspect the browser network panel for a successful `POST /describe`. The response should contain a single `observation` string. A valid description may still have no matching activity. Do not share network logs containing your frames.
