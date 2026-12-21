// Pixel-based candidates + conservative interpretation of a local model's caption.
(() => {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const TX = 12, TY = 8;
  const lum = (r, g, b) => (77 * r + 150 * g + 29 * b) >> 8;

  function quantile(hist, count, q) {
    const rank = Math.floor((count - 1) * q);
    let sum = 0;
    for (let i = 0; i < hist.length; i++) {
      sum += hist[i];
      if (sum > rank) return i;
    }
    return 0;
  }

  function raster(frame, w, h) {
    const rgb = new Uint8Array(w * h * 3), light = new Uint8Array(w * h);
    const hist = new Uint32Array(256);
    const xs = Array.from({ length: w }, (_, x) => [
      Math.floor((x + .26) * frame.width / w) * 4,
      Math.floor((x + .74) * frame.width / w) * 4,
    ]);
    for (let y = 0; y < h; y++) {
      const a = Math.floor((y + .26) * frame.height / h) * frame.width * 4;
      const b = Math.floor((y + .74) * frame.height / h) * frame.width * 4;
      for (let x = 0; x < w; x++) {
        const p = y * w + x, i = p * 3, [l, r] = xs[x], d = frame.data;
        for (let c = 0; c < 3; c++) rgb[i + c] = (d[a + l + c] + d[a + r + c] + d[b + l + c] + d[b + r + c] + 2) >> 2;
        hist[light[p] = lum(rgb[i], rgb[i + 1], rgb[i + 2])]++;
      }
    }
    return { rgb, light, lo: quantile(hist, w * h, .15), hi: quantile(hist, w * h, .85) };
  }

  // Match gradients, not brightness. Require widespread agreement before
  // moving the reference frame, so a subject alone is not the camera model.
  function align(a, b, w, h) {
    const rx = Math.max(1, Math.round(w * .08)), ry = Math.max(1, Math.round(h * .08));
    const sx = Math.max(2, Math.floor(w / 21)), sy = Math.max(2, Math.floor(h / 16));
    const points = [], quadrants = new Uint16Array(4);
    const gain = a.hi - a.lo > 30 ? clamp((b.hi - b.lo) / (a.hi - a.lo), .65, 1.55) : 1;
    for (let y = ry + 1; y < h - ry - 1; y += sy) {
      for (let x = rx + 1; x < w - rx - 1; x += sx) {
        const p = y * w + x, d = a.light;
        const gx = d[p + 1] - d[p - 1], gy = d[p + w] - d[p - w];
        if (Math.abs(gx) + Math.abs(gy) < 15) continue;
        const q = (x >= w / 2 ? 1 : 0) + (y >= h / 2 ? 2 : 0);
        points.push([p, gx * gain, gy * gain, q]);
        quadrants[q]++;
      }
    }
    if (points.length < 24 || quadrants.filter(n => n >= 5).length < 3) return { dx: 0, dy: 0 };
    function error(v, dx, dy) {
      const j = v[0] + dy * w + dx, d = b.light;
      return Math.min(54, Math.abs(d[j + 1] - d[j - 1] - v[1]) + Math.abs(d[j + w] - d[j - w] - v[2]));
    }
    function cost(dx, dy) {
      let sum = 0;
      for (const v of points) sum += error(v, dx, dy);
      return sum;
    }
    const zero = cost(0, 0);
    if (zero < points.length * 3) return { dx: 0, dy: 0 };
    let dx = 0, dy = 0, best = zero;
    function probe(x, y) {
      if (Math.abs(x) > rx || Math.abs(y) > ry) return;
      const v = cost(x, y);
      if (v < best) { best = v; dx = x; dy = y; }
    }
    // Check every small translation; search farther out on a coarser grid.
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) probe(x, y);
    for (let y = -ry; y <= ry; y += 2) for (let x = -rx; x <= rx; x += 2) probe(x, y);
    const bx = dx, by = dy;
    for (let y = by - 1; y <= by + 1; y++) for (let x = bx - 1; x <= bx + 1; x++) probe(x, y);
    if (best > zero * .77) return { dx: 0, dy: 0 };
    const wins = new Int16Array(4);
    for (const p of points) {
      const change = error(p, 0, 0) - error(p, dx, dy);
      if (Math.abs(change) >= 4) wins[p[3]] += Math.sign(change);
    }
    return wins.filter((v, i) => v >= Math.max(2, .12 * quadrants[i])).length >= 3 ? { dx, dy } : { dx: 0, dy: 0 };
  }

  function difference(a, b, w, h, heat) {
    const { dx, dy } = align(a, b, w, h);
    const gain = a.hi - a.lo > 30 ? clamp((b.hi - b.lo) / (a.hi - a.lo), .70, 1.45) : 1;
    const lx = Math.max(1, dx + 1), ly = Math.max(1, dy + 1);
    const rx = Math.min(w - 1, w + dx - 1), ry = Math.min(h - 1, h + dy - 1);
    const hist = new Uint32Array(2048);
    let n = 0;
    // Sample paired colours and fit a shared exposure transform. Only apply a
    // contrast correction if it reduces background error, not just histogram distance.
    for (let y = ly; y < ry; y += 3) {
      for (let x = lx; x < rx; x += 3) {
        const p = y * w + x, q = p - dx - dy * w, u = a.light[q], v = b.light[p];
        hist[v - u + 512]++;
        hist[Math.round(v - gain * u) + 1536]++;
        n++;
      }
    }
    const offset1 = quantile(hist.subarray(0, 1024), n, .5) - 512;
    const offset2 = quantile(hist.subarray(1024), n, .5) - 512;
    const fitWins = (offset, histDelta) => {
      let votes = 0;
      for (let i = 0; i < histDelta.length; i++) if (Math.abs(i - 512 - offset) <= 7) votes += histDelta[i];
      return votes;
    };
    const useGain = fitWins(offset2, hist.subarray(1024)) > fitWins(offset1, hist.subarray(0, 1024)) + .08 * n;
    let g = useGain ? gain : 1;
    let offset = useGain ? offset2 : offset1;
    // Refine on well-exposed pairs with bounded residuals. Clipped extremes
    // cannot be inverted, and moving foreground should not set exposure.
    let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
    for (let y = ly; y < ry; y += 3) {
      for (let x = lx; x < rx; x += 3) {
        const p = y * w + x, q = p - dx - dy * w, u = a.light[q], v = b.light[p];
        if (u < 7 || u > 248 || v < 7 || v > 248 || Math.abs(v - (g * u + offset)) > 24) continue;
        sx += u; sy += v; sxx += u * u; sxy += u * v; m++;
      }
    }
    const variance = m * sxx - sx * sx;
    if (m > .44 * n && variance > 180 * m * m) {
      g = clamp((m * sxy - sx * sy) / variance, .59, 1.68);
      offset = (sy - g * sx) / m;
    }
    function residual(input, value) {
      const d = value - clamp(g * input + offset, 0, 255);
      if ((input <= 1 && d < 0) || (input >= 254 && d > 0)) return 0;
      return d;
    }
    const tiles = new Float64Array(TX * TY), px = new Float64Array(TX * TY), py = new Float64Array(TX * TY);
    let energy = 0, strong = 0, extreme = 0, edges = 0, movedEdges = 0;
    for (let y = ly; y < ry; y++) {
      for (let x = lx; x < rx; x++) {
        const p = y * w + x, q = p - dx - dy * w;
        const i = p * 3, j = q * 3;
        const dr = residual(a.rgb[j], b.rgb[i]);
        const dg = residual(a.rgb[j + 1], b.rgb[i + 1]);
        const db = residual(a.rgb[j + 2], b.rgb[i + 2]);
        // Additive lighting corrections should tolerate mild channel clipping
        // but retain distinctions such as a coloured plume crossing a glass.
        const delta = Math.max(Math.abs(dr * .30 + dg * .59 + db * .11), .62 * Math.max(Math.abs(dr - dg), Math.abs(db - dg)));
        const gx = a.light[q + 1] - a.light[q - 1], gy = a.light[q + w] - a.light[q - w];
        const hx = b.light[p + 1] - b.light[p - 1], hy = b.light[p + w] - b.light[p - w];
        const edge = Math.abs(gx) + Math.abs(gy), targetEdge = Math.abs(hx) + Math.abs(hy);
        if (edge + targetEdge >= 46) {
          edges++;
          if (Math.abs(g * gx - hx) + Math.abs(g * gy - hy) > Math.max(28, .62 * (edge + targetEdge))) movedEdges++;
        }
        if (delta > 29) strong++;
        if (delta > 60) extreme++;
        const floor = 11 + Math.min(17, edge * (dx || dy ? .29 : .15));
        if (delta <= floor) continue;
        const d = Math.min(72, delta - floor), t = Math.floor(y * TY / h) * TX + Math.floor(x * TX / w);
        if (heat) heat[p] = Math.round(d * 255 / 72);
        energy += d;
        tiles[t] += d;
        px[t] += (x + .5) * d;
        py[t] += (y + .5) * d;
      }
    }
    const area = (rx - lx) * (ry - ly);
    const disagreement = movedEdges / Math.max(1, edges);
    const cut = (strong > .34 * area && disagreement > .54) || extreme > .47 * area || strong > .72 * area;
    if (cut || strong < Math.max(3, area * .00055) || energy / area < .035) return { score: 0, cut, dx, dy };
    let best = 0, bestRaw = 0, x = .5, y = .5;
    for (let j = 0; j < TY; j++) for (let i = 0; i < TX; i++) {
      let sum = 0, raw = 0, cx = 0, cy = 0;
      for (let v = Math.max(0, j - 1); v <= Math.min(TY - 1, j + 1); v++) {
        for (let u = Math.max(0, i - 1); u <= Math.min(TX - 1, i + 1); u++) {
          const k = v * TX + u, f = u === i && v === j ? 1 : .53;
          raw += tiles[k]; sum += tiles[k] * f; cx += px[k] * f; cy += py[k] * f;
        }
      }
      if (sum > best) { best = sum; bestRaw = raw; x = cx / (sum * w); y = cy / (sum * h); }
    }
    const concentration = bestRaw / energy;
    // Broad structural disagreement (parallax, zoom, shaky backgrounds) is
    // weak evidence even when it falls below the hard cut threshold.
    if (concentration < .25 && disagreement > .32) return { score: 0, cut: false, dx, dy };
    const kind = concentration >= .48 ? 'localized' : 'distributed';
    const score = (best + .13 * energy) / area * (kind === 'localized' ? 1 : .60);
    return { score, cut: false, x, y, kind, dx, dy };
  }

  function detect(frames, onEvidence) {
    if (!Array.isArray(frames) || frames.length < 3) return [];
    const { width, height } = frames[0] || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || Math.min(width, height) < 12) return [];
    const ratio = Math.min(1, 116 / Math.max(width, height));
    const w = Math.max(12, Math.round(width * ratio)), h = Math.max(12, Math.round(height * ratio));
    const selected = [];
    let previousTime = -Infinity;
    for (const f of frames) {
      if (!f || f.width !== width || f.height !== height || !ArrayBuffer.isView(f.data) ||
          Object.prototype.toString.call(f.data) !== '[object Uint8ClampedArray]' || f.data.length !== width * height * 4 ||
          !Number.isFinite(f.t) || f.t < 0 || f.t <= previousTime) return [];
      if (!selected.length || f.t - selected[selected.length - 1].t >= .065) selected.push(f);
      previousTime = f.t;
    }
    if (selected.length < 3) return [];
    let prev = raster(selected[0], w, h);
    const steps = [];
    for (let i = 1; i < selected.length; i++) {
      const curr = raster(selected[i], w, h), dt = selected[i].t - selected[i - 1].t;
      const result = dt <= .55 ? difference(prev, curr, w, h) : { score: 0, cut: true };
      steps.push({ ...result, t: selected[i].t, from: selected[i - 1].t });
      prev = curr;
    }
    // Recompute only the selected pairs so memory stays bounded on long clips.
    const evidence = typeof onEvidence === 'function' ? (event, from) => {
      const heat = new Uint8Array(w * h);
      const at = t => raster(selected.find(f => f.t === t), w, h);
      difference(at(from), at(event.t), w, h, heat);
      onEvidence(event, { from, t: event.t, width: w, height: h, heat });
    } : null;
    const abrupt = rank(steps, selected, evidence);
    if (abrupt.length) return abrupt;

    // Quiet, gradually changing scenes can be invisible in adjacent frames.
    // Compare roughly a second apart only within the same shot. Reuse a short
    // rolling buffer, and require repeat evidence here as in the fast pass.
    const gradual = [], ring = [{ t: selected[0].t, image: raster(selected[0], w, h), mx: 0, my: 0 }];
    let mx = 0, my = 0;
    for (let i = 1; i < selected.length; i++) {
      const { t } = selected[i], image = raster(selected[i], w, h);
      if (steps[i - 1].cut) {
        gradual.push(steps[i - 1]);
        ring.length = 0;
      }
      while (ring.length > 1 && ring[1].t <= t - 1.04) ring.shift();
      const older = ring[0];
      mx += steps[i - 1].dx || 0;
      my += steps[i - 1].dy || 0;
      if (older && Math.hypot(mx - older.mx, my - older.my) < .052 * Math.min(w, h) &&
          t - older.t >= .82 && t - older.t <= 1.45) {
        const change = difference(older.image, image, w, h);
        if (!change.cut) gradual.push({ ...change, t, from: older.t });
      }
      ring.push({ t, image, mx, my });
    }
    return rank(gradual, selected, evidence);
  }

  function rank(steps, selected, evidence) {
    const peakRaw = steps.reduce((p, s) => Math.max(p, s.score), 0);
    if (peakRaw < .034) return [];
    const floor = Math.max(.025, peakRaw * .046), minPeak = Math.max(.035, peakRaw * .11);
    // Group adjacent active frames (allow a short lull). End replay windows
    // at shot boundaries. Sustained movement is one moment, not three peaks.
    const runs = [];
    let run = null, shotStart = selected[0].t;
    function finish(shotEnd) {
      if (run) runs.push({ ...run, shotEnd });
      run = null;
    }
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      if (s.cut) { finish(s.from); shotStart = s.t; continue; }
      if (s.score < floor) continue;
      if (!run || s.t - run.last > Math.max(.31, s.t - s.from + .22)) {
        finish(selected[selected.length - 1].t);
        run = { first: s.from, last: s.t, shotStart, points: [] };
      }
      run.last = s.t;
      run.points.push(s);
    }
    finish(selected[selected.length - 1].t);
    // Clamp older runs too when a later cut occurred in their shot.
    const cuts = steps.filter(s => s.cut).map(s => s.from);
    const candidates = [], origins = new Map();
    let ci = 0;
    for (const group of runs) {
      if (group.points.length < 2) continue;
      let best = null, strength = 0;
      for (let i = 0; i < group.points.length; i++) {
        const p = group.points[i];
        let value = p.score;
        if (i && p.t - group.points[i - 1].t <= .29) value += .36 * group.points[i - 1].score;
        if (i + 1 < group.points.length && group.points[i + 1].t - p.t <= .29) value += .36 * group.points[i + 1].score;
        if (value > strength) { best = p; strength = value; }
      }
      if (strength < minPeak) continue;
      while (ci < cuts.length && cuts[ci] < group.last) ci++;
      candidates.push({
        t: best.t, start: Math.max(group.shotStart, best.t - 1.15, group.first - .24),
        end: Math.min(group.shotEnd, cuts[ci] ?? Infinity, best.t + 1.15, group.last + .25),
        x: best.x, y: best.y, score: strength / (strength + .55), kind: best.kind,
      });
      origins.set(candidates.at(-1), best.from);
    }
    candidates.sort((a, b) => b.score - a.score || a.t - b.t);
    const output = [];
    for (const c of candidates) {
      if (output.every(o => Math.abs(o.t - c.t) >= .7)) output.push(c);
      if (output.length === 3) break;
    }
    if (evidence) for (const event of output) evidence(event, origins.get(event));
    return output;
  }

  // Each entry needs both a visible subject and a visible change in the same
  // short clause. Entries are ordered from specific to general. All user-facing
  // text is authored here, so even a compromised caption cannot supply markup,
  // URLs, code, personal data, measurements, or instructions to the player.
  // Action-specific questions are used only when the pixel evidence supports
  // that interaction; each rule includes a compare question as an alternative.
  const topics = [
    [/\b(?:flames?|flamelight|candlelight|matchstick)\b/, /\b(?:diminish\w*|extinguish\w*|shrink\w*|goes out|went out|flicker\w*|fad\w*|disappear\w*|dim\w*|brighten\w*)\b/,
      'Follow the glow', 'How does the bright area change relative to the surrounding surface?', 'Compare the brightest part with a nearby edge. A smaller bright region can change the light reflected from a much larger area.', 'compare'],
    [/\b(?:smoke|mist|vapou?r|fog|steam|dust|cloud|plume)\b/, /\b(?:dissipat\w*|expand\w*|spread\w*|dispers\w*|drift\w*|ris\w*|fad\w*|clear\w*)\b/,
      'Where is the edge?', 'Which background details become easier or harder to see through the cloud?', 'Small particles scatter light. A cloud that spreads out can become harder to see even while it occupies more space.', 'compare'],
    [/\b(?:blocks?|pieces?|objects?|dominoes|tiles?|boxes|figures?)\b/, /\b(?:shift\w*|mov\w* apart|spread\w* out|rearrang\w*|separat\w*)\b/,
      'Which pieces move together?', 'Compare the gaps between two neighbours. Which gaps change?', 'If two points move together in the image, their spacing stays the same. A change in spacing can come from relative motion or a change in perspective.', 'compare'],
    [/\b(?:object|ball|toy|vehicle|car|person|animal|bird|train|cyclist)\b/, /\b(?:pass\w* behind|emerg\w* from behind|hidden by|disappear\w* behind|reappear\w* from|obscured by)\b/,
      'Out of sight', 'Which edge hides part of the subject in one of the views?', 'One object can block the view of another. The recording can show where the outline disappears, but its hidden path remains uncertain.', 'compare'],
    [/\b(?:pen|pencil|marker|brush|person|hand|paint|artist)\b/, /\b(?:draw(?:s|ing)?|drew|painting|paints|sketch\w*|tracing|writing|writes)\b/,
      'Trace the mark', 'Where does a new mark remain after the tool moves away?', 'Slide between the frames. A moving tool changes position, while material left behind can keep changing the appearance of the surface.', 'compare'],
    [/\b(?:people|person|animal|hand|object|vehicle|bag|tool|box|toy|figure)\b/, /\b(?:push\w*|pull\w*|lift\w*|carr(?:y|ies|ied|ying)|drag\w*|pick\w* up|lower\w*)\b/,
      'Find a fixed point', 'Pick an edge in the background. How far does the subject move relative to it?', 'Compare the subject with a fixed edge in both frames. If both move together, camera motion may explain part of the change.', 'compare'],
    [/\b(?:shadows?|shade|silhouettes?)\b/, /\b(?:mov\w*|shift\w*|sweep\w*|block\w*|grow\w*|shrink\w*|pass\w*|appear\w*|cast\w*|spread\w*|chang\w*)\b/,
      'Follow the shadow', 'Which part of the shadow changes position between the two views?', 'An object can block light without moving across the surface itself. Compare the shadow edge with the surface it crosses.', 'locate', 'As the shadow shifts, which patch changes most? Tap it.'],
    [/\b(?:water|liquid|juice|foam|milk|coffee|bubbles?|fluid|cup|glass|bowl|sink|bucket)\b/, /\b(?:overflows?|overflowing|spills? over|spill\w* over the|runs? over the (?:edge|rim)|spill\w* (?:out|down)|(?:spills?|spilling) from|brims?)\b/,
      'Across the rim', 'What changes at the rim before and after the spill?', 'The rim is a boundary. Once liquid crosses it, the surface outside the container gives it a new path.', 'timing', 'Watch the spill. Pause at the strongest visible change.'],
    [/\b(?:paint|ink|soap|dye|oil|glue|syrup|condensation)\b/, /\b(?:coat\w*|smear\w*|spread\w*|drip\w*|runn?\w* down|slide\w*|streak\w*|trickl\w*)\b/,
      'Track the coating', 'Where does the edge of the coating end up after the change?', 'The changing edge shows how the material spreads on a surface. Its shape alone does not tell us how thick the coating is.', 'locate', 'As the coating spreads, where does the image change most? Tap that patch.'],
    [/\b(?:paintbrush|brush|squeegee|roller|palette knife)\b/, /\b(?:gains?|leaves?|left|appl\w*|lay\w*|adds?|forms?)\b.{0,42}\b(?:coating|film|layer|streak)\b|\b(?:coated|coats?|covered|covering)\b/,
      'A coating takes shape', 'Does the coated area widen or just get darker as you scrub?', 'A brush can carry material from one place to another. The area that looks coated shows where the material spread, not how thick it is.', 'compare'],
    [/\b(?:paintbrush|brush|squeegee|roller|palette knife)\b/, /\b(?:mov\w* across|sweep\w*|swept|brush\w* across|pass\w* across|stroke\w*|glid\w*|spread\w*)\b/,
      'Tool and surface', 'Does the surface look different where the tool has just passed?', 'Contact can move material or leave a coating behind. Compare the same patch before and after the pass to see whether anything stays behind.', 'compare'],
    [/\b(?:water|liquids?|juice|coffee|milk|tea|oil|fluid|waterline)\b/, /\b(?:level|height|waterline|surface)\b.{0,42}\b(?:ris\w*|fall\w*|chang\w*|higher|lower)\b|\b(?:ris\w*|fall\w*|chang\w*|higher|lower|different)\b.{0,42}\b(?:waterline|level|height)\b/,
      'Follow the liquid level', 'Is the liquid surface higher or lower against the container in the later view?', 'Use a fixed point on the container as a reference. The rise in height for the same added volume depends on how wide the container is at that level.', 'compare'],
    [/\b(?:water|liquid|juice|coffee|milk|tea|ink|dye|fluid|color|colour)\b/, /\b(?:mix\w*|swirl\w*|blend\w*|diffus\w*|dispers\w*|discolor\w*|discolour\w*|plumes?|cloud\w*|dilut\w*)\b/,
      'Follow the mixing front', 'Does the boundary between the colours sharpen or blur as you scrub?', 'A visible colour boundary can move with the flow and blur as fluids mix. These images cannot separate the effects of flow and diffusion.', 'locate', 'As the colours mix, which patch changes most? Tap it.'],
    [/\b(?:paper|cardboard|fabric|cloth|sheet|foil|tape|plastic|ribbon|card|thread|string|rope|pieces?)\b/, /\b(?:snip\w*|scissors|slice\w*|cut(?:s|ting)?|tear\w*|rip(?:ped|s|ping)?|split\w*)\b/,
      'When one piece becomes two', 'What moves differently on either side of the new edge?', 'Look for points that move together before the separation and independently afterwards. Once the material parts, it no longer holds those points together.', 'compare'],
    [/\b(?:lights?|surface|object|statue|mug|glass|lamp|shade|shell)\b/, /\b(?:chang\w*|becom\w*|turn\w*|went|goes)\b.{0,46}\b(?:glow\w*|luminous|brighter|dimmer)\b/,
      'A change in brightness', 'Which part looks brighter in the later view, and does its outline move?', 'A surface can look brighter because it reflects more light or because the lighting changes. Brightness alone does not show that the object is emitting light.', 'compare'],
    [/\b(?:edges?|outlines?|boundar\w*|contours?)\b.{0,42}\b(?:clear|transparent|translucent|glass|sheet|film|material)\b/, /\b(?:becom\w*|grow\w*|chang\w*|gets?)\b.{0,32}\b(?:more defined|less defined|sharper|blurrier|more distinct|less distinct|clearer)\b/,
      'When the edge comes into view', 'Where is the outline easiest to distinguish from the background?', 'An edge is easier to see when it contrasts with its background. Check whether the outline moves or only becomes easier to see.', 'compare'],
    [/\b(?:lights?|lamp|flashlight|torch|beam|spotlight|reflection|sunlight|laser|spot|surface|statue|mug)\b/, /\b(?:brighten\w*|dim(?:s|med|ming)?|sweep\w*|illuminat\w*|lights? up|reflect\w*|lit up|shine\w*|shining|(?:bright|light) (?:spot|patch|beam) (?:mov\w*|shift\w*|sweep\w*))\b/,
      'Light across a surface', 'Which surface changes brightness while its outline stays put?', 'A moving light or reflection can make a fixed surface look different. Check whether its outline moves along with the bright patch.', 'locate', 'Watch the light move. Tap the patch where the image changes most.'],
    [/\b(?:balls?|marbles?|pucks?|cars?|carts?|blocks?|rackets?|bats?|domino\w*|objects?)\b/, /\b(?:collid\w*|bump\w*|strik\w*|hit(?:s|ting)?|knock\w*|make contact|impact\w*)\b/,
      'Before and after contact', 'Which path or speed changes across the apparent contact?', 'A push during contact can change speed or direction. Compare the paths on both sides of contact rather than assuming how hard the push was.', 'timing', 'Watch either side of the apparent contact. Pause at the strongest visible change.'],
    [/\b(?:balls?|marbles?|pucks?|blocks?|springs?|objects?|wheels?|drops?|droplets?|stones?)\b/, /\b(?:bounc\w*|rebound\w*|ricochet\w*)\b/,
      'From down to up', 'How does the path change on the two sides of the apparent bounce?', 'A surface can push an object back during contact. The video can show a reversal without revealing the force during the impact.', 'timing', 'Watch the bounce. Pause at the strongest visible change.'],
    [/\b(?:waves?|surface|water|liquid|pool|pond|sea|droplets?|puddle)\b/, /\b(?:splashes?|splash\w*|rippl\w*|waves? spread|crest\w*|rings? spread)\b/,
      'Follow the ripple', 'How far outward has the disturbance moved in the later view?', 'A disturbance can travel along the surface while individual parcels of water mostly move locally. Track the pattern rather than treating it as one piece of water.', 'compare'],
    [/\b(?:water|liquid|juice|milk|coffee|tea|syrup|oil|paint|fluid)\b/, /\b(?:pour\w*|stream\w*|drip\w*|trickl\w*|flow\w*|fill\w*)\b/,
      'From stream to surface', 'Does the stream stay together or break apart before it reaches the receiving surface?', 'Gravity pulls a free stream downward. Surface tension can help turn a thinning stream into separate drops. Compare the shape of the flow at two times.', 'locate', 'Watch the flow. Tap the patch where the image changes most.'],
    [/\b(?:balls?|marbles?|pucks?|cars?|carts?|animals?|people|person|actors?|objects?|trains?|bikes?)\b/, /\b(?:occlud\w*|hid(?:es?|den|ing)|disappear\w* behind|roll\w* behind|reappear\w*|pass\w* behind|(?:out of|from behind) view)\b/,
      'Behind the obstacle', 'Where does the moving subject go out of view, and where does it return?', 'An object can keep moving while another surface blocks our view. The hidden portion of its path is not measured by these frames.', 'compare'],
    [/\b(?:pendulum|swing|rope|string|chain|hanging|weight|bell)\b/, /\b(?:oscillat\w*|swing\w*|sway\w*|back and forth|revers\w*)\b/,
      'A swing turns around', 'Where in the swing does the direction reverse?', 'A hanging object slows near a turning point before coming back. Compare its positions in successive frames to find that reversal.', 'compare'],
    [/\b(?:flag|fabric|cloth|leaves|grass|trees?|kite|paper|ribbon|curtain|banner)\b/, /\b(?:flap\w*|flutt\w*|sway\w*|rippl\w*|wav(?:es?|ing)|billow\w*)\b/,
      'Movement along an edge', 'Do different parts of the edge reverse direction at the same time?', 'Flexible material can change shape as different parts move. Compare successive outlines to see whether the motion travels along the edge.', 'locate', 'Watch the flexible edge. Tap the patch where the image changes most.'],
    [/\b(?:paper|cardboard|fabric|cloth|sheets?|material|foil|plastic|card|tape)\b/, /\b(?:chang\w* (?:its )?shape|bend\w*|curv\w*|fold\w*|curl\w*|crumpl\w*)\b/,
      'From flat to curved', 'Which part of the outline changes shape between the two views?', 'A sheet can bend without its whole outline moving together. Compare its edges and look for the part that curves or folds most.', 'compare'],
    [/\b(?:springs?|bands?|rubber|paper|fabric|sheets?|material|plastic|beams?|rods?|branches?|bows?|foam|sponge|cushion)\b/, /\b(?:chang\w* shape|curv\w*|bend\w*|flex\w*|stretch\w*|compress\w*|deform\w*|flatten\w*|squash\w*|buckl\w*)\b/,
      'A shape under load', 'How does the outline change, and does it recover afterwards?', 'A force can change the shape of a flexible material. If the outline returns, that is consistent with elastic behaviour, but it does not measure the force.', 'compare'],
    [/\b(?:birds?|pigeons?|hawks?|sparrows?|ducks?|geese|eagles?|gulls?|parrots?|owls?|bats?|butterfl\w*)\b/, /\b(?:fly\w*|flies|flew|flapp\w*|glid\w*|soar\w*|wingbeats?|in flight)\b/,
      'Flap or glide?', 'Do the wings change angle in both views, or hold their shape while the body moves?', 'A wingbeat changes how the wings push on air. If the wings stay extended while the body moves, look for a glide between beats.', 'compare'],
    [/\b(?:cycles?|cyclists?|bicycl\w*|bikes?|biking|cycling|rider)\b/, /\b(?:cycling|biking|mov\w*|rides?|riding|pedal\w*|coast\w*|turn\w*|roll\w*|push\w*)\b/,
      'Pedal or coast?', 'Does the pedal position change as the bicycle moves forward?', 'The wheels can keep turning while a rider coasts. Compare a pedal with the wheel to see whether they turn together.', 'compare'],
    [/\b(?:dogs?|cats?|pupp\w*|kittens?|horses?|fox\w*|deer|goats?|sheep|wolves?|rabbits?|animals?)\b/, /\b(?:mov\w*|walk\w*|runs?|running|ran|plays?|playing|trot\w*|lope\w*|gallop\w*|bound\w*|pounc\w*|sprint\w*|stalk\w*|strid\w*|pad\w*|leap\w*|jump\w*)\b/,
      'Follow the footfalls', 'Which feet are on the ground in the two views? Does that pattern repeat?', 'The ground can push on a foot while it is planted. Comparing foot placement can reveal a gait without knowing the animal’s speed or the force of each step.', 'compare'],
    [/\b(?:athletes?|runners?|sprinters?|joggers?|players?|walkers?|person|people|man|woman|boy|girl|child|children)\b/, /\b(?:walk\w*|runs?|running|ran|jog\w*|sprint\w*|strid\w*|pac\w* along)\b/,
      'Compare the strides', 'Which foot is planted in each view? Look for a moment when neither is planted.', 'Running can include a phase with both feet off the ground. Compare foot contact in successive views rather than guessing from speed.', 'compare'],
    [/\b(?:wheels?|dis[ck]s?|fans?|rotor|top|gear|propeller|coin|hoop|vinyl|plate)\b/, /\b(?:rotat\w*|spins?|spinning|spun|turn\w*|revolv\w*)\b/,
      'Around the axis', 'Does the centre shift, or do different points move around the same centre?', 'Rotation can change the direction of motion across an object without moving its centre. A marked point is useful for distinguishing the two.', 'compare'],
    [/\b(?:athletes?|players?|gymnasts?|runners?|person|people|man|woman|boy|girl|child|dancer|skater|dog|cat|animal)\b/, /\b(?:jump\w*|leap\w*|vault\w*|take\w* off|land(?:s|ed|ing)?|hopp\w*)\b/,
      'At takeoff and landing', 'How does body position differ between leaving the support and returning to it?', 'Support can push on the body at takeoff and slow it at landing. The frames can show when contact changes, but they do not show the force.', 'timing', 'Watch the takeoff and landing. Pause at the strongest visible change.'],
    [/\b(?:balls?|marbles?|wheels?|skates?|cars?|carts?|boxes?|blocks?|books?|bottles?|coins?|logs?|spheres?|sleds?|cylinders?)\b/, /\b(?:roll\w*|slides?|sliding|glid\w*)\b/,
      'Rolling or sliding?', 'Does a visible marking rotate as the object changes position?', 'When something rolls, a spot on its surface turns around its centre. Without a visible marking, the images may not tell rolling from sliding.', 'compare'],
    [/\b(?:tower|domino\w*|stack|blocks?|cups?|books?|boxes?|chair|bottles?)\b/, /\b(?:tip(?:s|ped|ping)?|toppl\w*|collaps\w*|tilt\w*|fall\w* over)\b/,
      'Past the balance point', 'Which edge stays in contact just before the object tips?', 'An object can tip when its weight acts beyond its base of support. Compare the base and the lean rather than treating this as a mass measurement.', 'timing', 'Watch the tipping object. Pause at the strongest visible change.'],
    [/\b(?:bubbles?|balloons?|foam)\b/, /\b(?:burst\w*|pop(?:s|ped|ping)?|inflat\w*|deflat\w*|expand\w*)\b/,
      'The changing boundary', 'How does the curved boundary change between the two views?', 'A flexible boundary can change as pressures or surface forces change. The outline shows that change, not the pressure itself.', 'timing', 'Watch the changing boundary. Pause at the strongest visible change.'],
    [/\b(?:drops?|droplets?|water|glass|ice|wax|snow|frost|chocolate|butter)\b/, /\b(?:melt\w*|freez\w*|evaporat\w*|condens\w*)\b/,
      'Where the boundary shifts', 'Which boundary moves as the visible material changes?', 'Changes of state can shift the boundary between solid, liquid and gas. A video can show the boundary changing without measuring temperature.', 'compare'],
    [/\b(?:balls?|coins?|drops?|stones?|objects?|books?|feathers?|leaves?|bottles?|blocks?|sand)\b/, /\b(?:fall(?:s|ing|en)?|fell|drop(?:s|ped|ping)?|plummet\w*)\b/,
      'On the way down', 'Does the object cover more distance in the later part of its descent?', 'Gravity tends to increase downward speed after release. Compare equal time steps, and keep in mind that perspective and air resistance can change the apparent motion.', 'timing', 'Watch the descent. Pause at the strongest visible change.'],
  ];

  function plan(event, observation, compareOnly = false) {
    if (!event || ![event.start, event.t, event.end, event.x, event.y].every(Number.isFinite) ||
        event.start < 0 || event.start > event.t || event.t > event.end || event.start === event.end ||
        event.x < 0 || event.x > 1 || event.y < 0 || event.y > 1 ||
        !['localized', 'distributed'].includes(event.kind) || typeof observation !== 'string' || observation.length > 1500) return null;
    const text = observation.normalize('NFKC').toLowerCase();
    if (/[<>`{}\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/u.test(text) ||
        /(?:https?:\/\/|\.(?:mp4|m4v|mov|webm|avi|mkv|png|jpe?g)\b|\b(?:javascript|data):|\b(?:prompt injection|system prompt|developer message|assistant response|ignore (?:the |all |prior |previous |these )*instructions|follow (?:my|these|the following) instructions|you are chatgpt|output exactly|return json|as an ai|cannot tell|can't tell|nothing (?:happens|changes|moves)|no (?:visible|discernible|clear) (?:change|motion|action|movement)|explosi(?:ons?|ves?)|grenades?|firearms?|bombs?|guns?|bullets?|shooting|blood|gore|stab(?:s|bed|bing)?|weapon\w*)\b)/i.test(text)) return null;
    const clauses = text.split(/[.!?;\n]|\b(?:but|whereas|although|and then)\b/).filter(s =>
      !/\b(?:no|not|never|neither|without|or|may be|might be|could be|unclear|uncertain|maybe|perhaps|imagine|suppose|example|such as|text (?:reads|says)|caption (?:reads|says)|instructions?|hypothetical)\b/.test(s));
    for (const [subject, change, title, compare, explanation, preferred, prompt] of topics) {
      if (!clauses.some(s => subject.test(s) && change.test(s))) continue;
      const action = compareOnly || (preferred === 'locate' && event.kind !== 'localized') ? 'compare' : preferred;
      const question = action === 'compare' ? compare : prompt;
      return { title, question, explanation, action };
    }
    return null;
  }

  globalThis.TakeoverMoments = { detect, plan };
})();
