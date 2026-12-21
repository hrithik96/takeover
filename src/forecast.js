// A prediction game scored against a tracked point in the recording.
// This is not a trajectory extrapolator. All three references are measured.
(() => {
  'use strict';
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const median = xs => xs.sort((a, b) => a - b)[xs.length >> 1];

  // Compare both adjacent samples and the first frame. A slow pan can move
  // very little per step but still carry a background detail across the view.
  function stationary(a, b) {
    const { width: w, height: h } = a, u = a.data, v = b.data;
    const step = Math.max(1, Math.floor(Math.min(w, h) / 55));
    let changed = 0, total = 0, strong = 0, moved = 0;
    const cells = new Uint16Array(48);
    for (let y = 1; y < h - 1; y += step) for (let x = 1; x < w - 1; x += step) {
      const i = (y * w + x) * 4;
      total++;
      if (Math.abs(u[i] - v[i]) + Math.abs(u[i + 1] - v[i + 1]) + Math.abs(u[i + 2] - v[i + 2]) > 52) {
        cells[Math.floor(y * 6 / h) * 8 + Math.floor(x * 8 / w)]++;
        changed++;
      }
      const gx = u[i + 5] - u[i - 3], gy = u[i + 4 * w + 1] - u[i - 4 * w + 1];
      if (Math.abs(gx) + Math.abs(gy) < 28) continue;
      strong++;
      if (Math.abs(gx - v[i + 5] + v[i - 3]) + Math.abs(gy - v[i + 4 * w + 1] + v[i - 4 * w + 1]) > 27) moved++;
    }
    const active = cells.reduce((n, k) => n + (k > total / 900), 0);
    return changed < total * .22 && active < 21 && !(strong > total * .04 && moved > strong * .72 && active >= 10);
  }

  // A second candidate of similar appearance close to the proposed path
  // can make an identity exchange impossible to see in either flow pass.
  function ambiguous(p, tracks, width, data) {
    const colour = (x, y) => {
      const rgb = [0, 0, 0];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = ((Math.floor(y) + j) * width + Math.floor(x) + i) * 4;
        for (let c = 0; c < 3; c++) rgb[c] += data[k + c] / 9;
      }
      return rgb;
    };
    const a = colour(p.x, p.y);
    for (const { points } of tracks) {
      const b = points.find(q => q.t === p.t);
      if (!b || Math.max(p.r, b.r) > Math.min(p.r, b.r) * 1.55) continue;
      const d = distance(p, b);
      if (d < Math.max(p.r, b.r) || d > 2.2 * (p.r + b.r)) continue;
      if (colour(b.x, b.y).every((x, c) => Math.abs(x - a[c]) < 32)) return true;
    }
    return false;
  }

  // Coordinates from component extraction refer to pixel edges, while
  // followPoint works in pixel centres. Keep both conventions explicit.
  function verify(frames, track, peers) {
    const { points } = track, mid = points[points.length >> 1];
    const begin = frames.findIndex(f => f.t === points[0].t);
    const range = frames.slice(begin, begin + points.length);
    if (begin < 0 || points.some((p, i) => range[i]?.t !== p.t)) return [];
    const trace = (sample, i) => globalThis.followPoint(range, i, sample.x - .5, sample.y - .5)
      .map(p => ({ t: p.t, x: p.x + .5, y: p.y + .5 }));
    const path = trace(mid, points.length >> 1);
    if (path.length < 7) return [];
    // Keep the longest unbroken interval near this seed with independent
    // support from both a connected foreground component and patch flow.
    const valid = p => {
      const j = points.findIndex(q => q.t === p.t), q = points[j];
      return q && distance(p, q) < Math.max(2.5, .66 * q.r)
        && !ambiguous(q, peers, range[j].width, range[j].data);
    };
    let left = path.findIndex(p => p.t === mid.t), right = left;
    if (!valid(mid)) return [];
    while (left > 0 && valid(path[left - 1])) left--;
    while (right < path.length - 1 && valid(path[right + 1])) right++;
    if (right - left < 6) return [];
    const end = path[right], endIndex = points.findIndex(q => q.t === end.t);
    const reverse = trace(end, endIndex);
    const out = [];
    for (let i = right; i >= left; i--) {
      const p = path[i], b = reverse.find(q => q.t === p.t), q = points.find(q => q.t === p.t);
      if (!b || distance(p, b) > Math.max(1.8, q.r * .3)) break;
      out.unshift({ ...p, r: q.r });
    }
    return out;
  }

  function choose(path, width, height, event) {
    if (path.length < 7) return null;
    const r = median(path.map(p => p.r)), size = Math.max(width, height);
    const minTravel = Math.max(.045 * size, 1.45 * r, 5);
    if (r < 2.4 || r > size * .105) return null;
    let best = null;
    for (let stop = 3; stop < path.length - 2; stop++) {
      const pivot = path[stop];
      const start = path.findIndex(p => p.t >= pivot.t - .85);
      const lead = pivot.t - path[start].t;
      if (stop - start < 3 || lead < .28 || distance(pivot, path[start]) < .6 * minTravel) continue;
      for (let end = stop + 3; end < path.length; end++) {
        const target = path[end], dt = target.t - pivot.t;
        if (dt < .30 - 1e-6 || dt > .70 + 1e-6) continue;
        // An unambiguous fragment elsewhere in the window may belong to a
        // different action. Require overlap within two samples of the peak.
        if (event.t < path[start].t - .21 || event.t > target.t + .21) continue;
        const travel = distance(pivot, target);
        if (travel < minTravel) continue;
        let jump = 0, walk = 0, bend = 0;
        for (let i = start + 1; i <= end; i++) {
          const a = path[i - 1], b = path[i], step = distance(a, b);
          jump = Math.max(jump, step);
          walk += step;
          if (i > start + 1) {
            const q = path[i - 2], rate = (b.t - a.t) / (a.t - q.t);
            bend += Math.hypot(b.x - a.x - rate * (a.x - q.x), b.y - a.y - rate * (a.y - q.y));
          }
        }
        if (walk < 2 * minTravel || jump > .4 * walk || bend > .95 * walk) continue;
        const score = Math.min(2.5, travel / minTravel) + lead - 2 * Math.abs(dt - .5)
          - Math.abs(event.t - pivot.t) * .5 - .9 * bend / walk;
        if (!best || score > best.score) best = {
          score, start: path[start].t, stop: pivot.t, end: target.t,
          radius: clamp(r, 4, size * .055) / width,
          points: path.slice(start, end + 1).map(({ x, y, t }) => ({ x: x / width, y: y / height, t }))
        };
      }
    }
    return best;
  }

  function find(frames, event) {
    if (!Array.isArray(frames) || frames.length < 7 || frames.length > 512 ||
        !event || event.kind !== 'localized' || ![event.start, event.t, event.end, event.x, event.y].every(Number.isFinite)
        || event.start < 0 || event.start > event.t || event.end < event.t ||
        event.x < 0 || event.x > 1 || event.y < 0 || event.y > 1) return null;
    const { width, height } = frames[0] || {};
    if (![width, height].every(Number.isInteger) || Math.min(width, height) < 32 ||
        width * height > 160000 || typeof globalThis.followPoint !== 'function' ||
        typeof globalThis.extractTracks !== 'function' || typeof globalThis.shortTracks !== 'function') return null;
    const window = [];
    let prev = -Infinity;
    for (const f of frames) {
      if (!f || f.width !== width || f.height !== height || !Number.isFinite(f.t) || f.t < 0 || f.t <= prev ||
          !ArrayBuffer.isView(f.data) || f.data.BYTES_PER_ELEMENT !== 1 || f.data.length !== 4 * width * height) return null;
      prev = f.t;
      if (f.t >= event.start && f.t <= event.end) window.push(f);
    }
    if (window.length < 7 || window.length > 36) return null;
    for (let i = 1; i < window.length; i++) {
      if (window[i].t - window[i - 1].t >= .2 - 1e-6 || !stationary(window[i - 1], window[i]) ||
          (i > 1 && !stationary(window[0], window[i]))) return null;
    }
    const focus = { x: event.x * width, y: event.y * height }, scale = Math.max(width, height);
    const tracks = [...globalThis.extractTracks(window), ...globalThis.shortTracks(window)]
      .filter(track => track.points.length >= 7);
    const candidates = tracks.map(track => {
      const offset = Math.min(...track.points.map(p => distance(p, focus) / scale + .2 * Math.abs(p.t - event.t)));
      return { track, offset, rank: Math.sqrt(track.score) - 2 * offset };
    }).filter(c => c.offset < .24).sort((a, b) => b.rank - a.rank);
    let best = null;
    for (const { track, offset } of candidates.slice(0, 4)) {
      const result = choose(verify(window, track, tracks), width, height, event);
      if (!result) continue;
      result.score -= 2 * offset;
      if (!best || best.score < result.score) best = result;
    }
    if (!best) return null;
    const { points, start, stop, end, radius } = best;
    return { points, start, stop, end, radius };
  }
  globalThis.TakeoverForecast = { find };
})();
