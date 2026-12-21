// A challenge uses sampled video frames. The model suggests a question, but
// only timestamps and image differences determine feedback.
(() => {
  'use strict';
  let dispose = null;
  const close = () => dispose?.();
  const clamp = v => Math.max(0, Math.min(1, v));
  const time = frame => frame.t.toFixed(3).replace(/0$/, '') + ' s';
  const stamp = v => 100 * v + '%';

  function open({ frames, event, plan, model, evidence, detailPair } = {}) {
    close();
    if (!Array.isArray(frames) || !event || !['locate', 'timing', 'compare'].includes(plan?.action)) return false;
    const samples = frames.filter(f => (f.t >= event.start && f.t <= event.end) || f.t === evidence?.from);
    const last = samples.length - 1;
    if (last < 1) return false;
    let { width, height } = samples[0];
    if (!width || !height || samples.some(f => f.width !== width || f.height !== height ||
      !(f.data instanceof Uint8ClampedArray) || f.data.length !== 4 * width * height)) return false;
    const peak = samples.reduce((p, f, i) =>
      Math.abs(f.t - event.t) < Math.abs(samples[p].t - event.t) ? i : p, 0);
    const action = plan.action;
    const prior = evidence && evidence.t === samples[peak].t &&
      evidence.heat?.length === evidence.width * evidence.height
      ? samples.findIndex(f => f.t === evidence.from) : -1;
    const mapped = prior >= 0 && prior < peak;
    const dialog = document.createElement('dialog');
    dialog.id = 'challenge';
    dialog.setAttribute('aria-labelledby', 'challengeTitle');
    dialog.setAttribute('aria-describedby', 'challengeQuestion');
    // This template is static. Raw model output does not reach the dialog.
    dialog.innerHTML = `
      <div class="line">
        <span class="ch-mode"></span>
        <button class="plain small ch-close">Close</button>
      </div>
      <h2 id="challengeTitle"></h2>
      <p id="challengeQuestion"></p>
      <div class="ch-image" tabindex="0" aria-describedby="chHint">
        <canvas aria-hidden="true"></canvas>
        <canvas aria-hidden="true" hidden></canvas>
        <span class="ch-rule" hidden></span>
        <span class="ch-peak" hidden></span>
        <span class="ch-pick" hidden></span>
      </div>
      <div class="ch-times mono"><span></span><span></span></div>
      <div class="ch-controls">
        <div class="ch-result" role="status"></div>
        <div class="row">
          <button class="ch-extra" hidden></button>
          <button class="gold ch-act"></button>
        </div>
      </div>
      <p id="chHint" class="sub"></p>
      <p class="ch-lesson"></p>
      <details><summary>How this works</summary>
        <p class="ch-measure"></p><p class="ch-caption"></p>
      </details>`;
    const get = selector => dialog.querySelector(selector);
    const surface = get('.ch-image'), [base, left] = surface.querySelectorAll('canvas');
    const act = get('.ch-act'), extra = get('.ch-extra'), result = get('.ch-result');
    const rule = get('.ch-rule'), pick = get('.ch-pick'), target = get('.ch-peak');
    const hint = get('#chHint'), [startLabel, endLabel] = get('.ch-times').children;
    const lesson = get('.ch-lesson');
    get('.ch-mode').textContent = { locate: 'Spot the change', timing: 'Catch the moment', compare: 'Compare frames' }[action];
    get('#challengeTitle').textContent = plan.title;
    get('#challengeQuestion').textContent = plan.question;
    lesson.textContent = plan.explanation;
    const sources = ['CLIP', 'Gemma 4', 'SmolVLM2'];
    const caption = get('.ch-caption');
    caption.hidden = !sources.includes(model);
    if (!caption.hidden) caption.textContent = model + ' suggested the activity. Check it against the recording.';
    get('.ch-measure').textContent = action === 'compare'
      ? 'The split compares two sampled frames. Gold marks pixels whose average colour channel changed by more than 12% of its range. Camera movement and lighting also count.'
      : 'Takeover looks for a cluster of pixels changing together across nearby frames. Lighting or camera motion can contribute. ' +
        (action === 'timing' ? 'Your score compares the displayed sample time with the estimated peak in the recording. It does not measure reaction time.' :
         'The gold ring marks the estimated centre of the strongest patch. Distance is measured as a fraction of the frame diagonal.');
    for (const c of [base, left]) { c.width = width; c.height = height; }
    surface.style.aspectRatio = width + '/' + height;
    surface.style.width = 'min(100%, ' + 45 * width / height + 'dvh)';
    if (width >= height) get('.ch-times').style.width = surface.style.width;
    const paint = (c, f) => c.getContext('2d').putImageData(new ImageData(f.data, width, height), 0, 0);
    const position = (marker, x, y) => {
      marker.style.left = stamp(x); marker.style.top = stamp(y); marker.hidden = false;
    };
    let phase, raf = 0, index = 0, split = .5, x = .5, y = .5, drag = null;
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    function buttonMode(label) {
      surface.setAttribute('role', 'button');
      surface.setAttribute('aria-label', label);
      surface.removeAttribute('aria-valuenow');
      surface.removeAttribute('aria-valuetext');
    }
    function reset() {
      stop();
      phase = action;
      buttonMode('Play at half speed');
      surface.dataset.mode = phase;
      target.hidden = pick.hidden = rule.hidden = left.hidden = extra.hidden = true;
      lesson.hidden = action !== 'compare';
      x = y = .5;
      endLabel.textContent = '';
      result.textContent = '';
      act.textContent = 'Play at ½×';
      if (action === 'compare') {
        compare(0, last, 'Earlier', 'Later');
        act.textContent = 'Show changes';
        act.setAttribute('aria-pressed', 'false');
        result.textContent = (samples[last].t - samples[0].t).toFixed(2) + ' s apart';
      } else if (action === 'locate') {
        frame(peak);
        surface.setAttribute('aria-label', 'Choose a patch using arrow keys and Enter');
        hint.textContent = 'Tap the image or move with the arrow keys and press Enter.';
        result.textContent = 'Pick a spot or watch first';
      } else {
        frame(0);
        hint.textContent = 'Play at half speed, then tap the image or press Space to stop.';
        result.textContent = (samples[last].t - samples[0].t).toFixed(2) + ' s of footage';
      }
    }
    function frame(i) {
      index = i;
      paint(base, samples[i]);
      startLabel.textContent = time(samples[i]);
    }
    function wipe(value) {
      split = clamp(value);
      left.style.clipPath = 'inset(0 ' + stamp(1 - split) + ' 0 0)';
      rule.style.left = stamp(split);
      surface.setAttribute('aria-valuenow', Math.round(100 * split));
      surface.setAttribute('aria-valuetext', Math.round(100 * split) + '% of the left frame');
    }
    function compare(a, b, aName, bName) {
      phase = 'compare';
      surface.dataset.mode = phase;
      surface.setAttribute('role', 'slider');
      surface.setAttribute('aria-label', 'Frame divider');
      paint(left, samples[a]); paint(base, samples[b]);
      startLabel.textContent = aName + ' · ' + time(samples[a]);
      endLabel.textContent = bName + ' · ' + time(samples[b]);
      rule.hidden = left.hidden = false;
      wipe(.5);
      hint.textContent = 'Drag across the picture or use the arrow keys to move the divider.';
    }
    function highlight() {
      if (phase === 'difference') { reset(); return; }
      phase = 'difference';
      surface.dataset.mode = phase;
      buttonMode('Return to split view');
      left.hidden = rule.hidden = true;
      const before = samples[0].data, after = samples[last].data;
      // Never write into a decoded frame that other tools may still use.
      const pixels = after.slice();
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const delta = Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) +
          Math.abs(before[i + 2] - after[i + 2]);
        if (delta > 3 * .12 * 255) {
          count++;
          pixels[i] = 255; pixels[i + 1] = 190; pixels[i + 2] = 60;
        } else {
          const grey = (after[i] + after[i + 1] + after[i + 2]) * .18;
          pixels[i] = pixels[i + 1] = pixels[i + 2] = grey;
        }
      }
      paint(base, { data: pixels });
      const fraction = count / (width * height) * 100;
      result.textContent = (fraction > 0 && fraction < .1 ? '<0.1' : fraction.toFixed(1)) + '% of pixels changed';
      hint.textContent = 'Gold marks large colour differences. Camera shake and lighting can change pixels too.';
      act.textContent = 'Split view';
      act.setAttribute('aria-pressed', 'true');
    }
    function showEvidence() {
      // Colour the same residuals that contributed to the score. The map is
      // aligned with the later frame, after camera and exposure compensation.
      const { heat, width: w, height: h } = evidence;
      const pixels = samples[peak].data.slice();
      for (let y = 0; y < height; y++) {
        const row = Math.floor((y + .5) * h / height) * w;
        for (let x = 0; x < width; x++) {
          const i = 4 * (y * width + x);
          const alpha = Math.sqrt(heat[row + Math.floor((x + .5) * w / width)] / 255);
          const shade = .72 * (1 - alpha);
          pixels[i] = pixels[i] * shade + 255 * alpha;
          pixels[i+1] = pixels[i+1] * shade + 190 * alpha;
          pixels[i+2] = pixels[i+2] * shade + 60 * alpha;
        }
      }
      paint(base, { data: pixels });
      startLabel.textContent = 'Before · ' + time(samples[prior]);
      endLabel.textContent = 'Peak · ' + time(samples[peak]);
      hint.textContent = 'White is your pick. Brighter gold shows more change after adjusting for camera movement and lighting. The ring marks the strongest cluster.';
    }
    function locate() {
      stop();
      frame(peak);
      phase = 'answer';
      surface.dataset.mode = phase;
      position(pick, x, y);
      position(target, event.x, event.y);
      const gap = Math.hypot((x - event.x) * width, (y - event.y) * height) / Math.hypot(width, height);
      result.textContent = gap < .005 ? 'Within 0.5% of the frame diagonal' : Math.round(100 * gap) + '% of a frame diagonal away';
      hint.textContent = 'White marks your pick. Gold marks the estimated centre of the strongest change at ' + time(samples[peak]) + '.';
      if (mapped) showEvidence();
      lesson.hidden = mapped;
      act.textContent = 'Try again';
      surface.setAttribute('aria-label', 'Try again');
      extra.hidden = false; extra.textContent = 'Compare frames';
    }
    function finish(caught) {
      stop();
      lesson.hidden = false;
      act.textContent = 'Try again';
      if (!caught) {
        phase = 'answer'; surface.dataset.mode = phase;
        result.textContent = 'Time ran out';
        frame(peak);
        hint.textContent = 'This sample shows the estimated peak change.';
        surface.setAttribute('aria-label', 'Try again');
        return;
      }
      const delta = Math.round(1000 * samples[index].t) - Math.round(1000 * samples[peak].t);
      if (delta) {
        result.textContent = Math.abs(delta) + ' ms ' + (delta < 0 ? 'early' : 'late');
        compare(index, peak, 'Yours', 'Peak');
      } else {
        phase = 'answer'; surface.dataset.mode = phase;
        result.textContent = 'Same sample · 0 ms';
        hint.textContent = 'You stopped on the sample with the strongest measured change.';
        surface.setAttribute('aria-label', 'Try again');
      }
    }
    function play() {
      stop();
      frame(0);
      phase = 'playing';
      surface.dataset.mode = action;
      pick.hidden = true;
      result.textContent = 'Playing at ½×';
      if (action === 'locate') hint.textContent = 'Tap where you think the strongest change will happen. Your pick is checked at the peak frame.';
      act.textContent = action === 'timing' ? 'Stop' : 'Pause';
      surface.setAttribute('aria-label', action === 'timing' ? 'Stop and compare' : 'Pick a patch');
      const origin = performance.now();
      function tick(now) {
        const t = samples[0].t + (now - origin) / 2000;
        let i = index;
        while (i < last && samples[i + 1].t <= t) i++;
        if (action === 'timing' && index < peak && i > peak) {
          reset(); result.textContent = 'Peak frame skipped. Play again.'; return;
        }
        if (index !== i) frame(i);
        if (t > samples[last].t + .2) {
          if (action === 'timing') finish(false);
          else reset();
          return;
        }
        raf = requestAnimationFrame(tick);
      }
      raf = requestAnimationFrame(tick);
    }
    function interrupt() {
      if (document.hidden && phase === 'playing') {
        reset(); result.textContent = 'Replay interrupted. Play again.';
      }
    }
    act.onclick = () => {
      if (action === 'compare') highlight();
      else if (phase === 'playing') {
        if (action === 'timing') finish(true);
        else {
          stop();
          phase = 'locate';
          act.textContent = 'Replay';
          result.textContent = 'Choose a patch';
          surface.setAttribute('aria-label', 'Choose a patch using arrow keys and Enter');
        }
      } else if (phase === 'answer' || phase === 'compare') {
        reset();
        if (action === 'timing') play();
      } else play();
    };
    extra.onclick = () => {
      target.hidden = pick.hidden = extra.hidden = true;
      if (mapped) compare(prior, peak, 'Before', 'Peak');
      else compare(0, last, 'Earlier', 'Later');
      result.textContent = 'Compare the change';
      surface.focus({ preventScroll: true });
    };
    const point = e => {
      const box = surface.getBoundingClientRect();
      return [clamp((e.clientX - box.left) / box.width), clamp((e.clientY - box.top) / box.height)];
    };
    surface.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      if (phase === 'compare') {
        drag = e.pointerId;
        surface.setPointerCapture(drag);
        wipe(point(e)[0]);
      } else if (action === 'locate' && phase !== 'answer') {
        [x, y] = point(e);
        locate();
      } else act.click();
    };
    surface.onpointermove = e => {
      if (phase === 'compare' && drag === e.pointerId) wipe(point(e)[0]);
    };
    surface.onlostpointercapture = () => { drag = null; };
    surface.onkeydown = e => {
      if (phase === 'compare') {
        const value = { Home: 0, End: 1, ArrowRight: split + .02, ArrowLeft: split - .02,
          ArrowUp: split + .02, ArrowDown: split - .02 }[e.key];
        if (value !== undefined) { e.preventDefault(); wipe(value); }
        return;
      }
      const choosing = action === 'locate' && phase !== 'answer';
      if (choosing && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? .1 : .02;
        x = clamp(x + step * ((e.key === 'ArrowRight') - (e.key === 'ArrowLeft')));
        y = clamp(y + step * ((e.key === 'ArrowDown') - (e.key === 'ArrowUp')));
        position(pick, x, y);
        result.textContent = 'Across ' + Math.round(x * 100) + '% · Down ' + Math.round(y * 100) + '%';
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) choosing ? locate() : act.click();
      }
    };
    act.onkeydown = e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) act.click(); }
    };
    // Keep Escape inside this modal instead of also leaving the main player.
    dialog.onkeydown = e => e.stopPropagation();
    get('.ch-close').onclick = close;
    dialog.oncancel = e => { e.preventDefault(); close(); };
    const upgrade = new AbortController();
    dispose = () => {
      upgrade.abort();
      dispose = null;
      stop();
      document.removeEventListener('visibilitychange', interrupt);
      dialog.onclose = null;
      dialog.close();
      dialog.remove();
      for (const c of [base, left]) c.width = c.height = 1;
    };
    dialog.onclose = dispose;
    document.addEventListener('visibilitychange', interrupt);
    document.body.append(dialog);
    reset();
    dialog.showModal();
    if (action === 'compare' && detailPair) {
      detailPair([samples[0], samples[last]], upgrade.signal).then(pair => {
        if (!pair || upgrade.signal.aborted || phase !== 'compare') return;
        [samples[0], samples[last]] = pair;
        ({ width, height } = pair[0]);
        for (const c of [base, left]) { c.width = width; c.height = height; }
        paint(left, samples[0]); paint(base, samples[last]);
      }).catch(() => {}); // The original sampled views remain usable.
    }
    (action === 'timing' ? act : surface).focus({ preventScroll: true });
    return true;
  }

  globalThis.TakeoverChallenge = { open, close };
})();
