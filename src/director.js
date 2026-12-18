// Two optional edits, both made entirely from the local recording.
// Play 0..first[0].start, one first choice, then one second choice.
// 'follow' uses the focus track for a tighter crop. 'wide' keeps the source.
(() => {
  'use strict';

  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  function median(values) {
    if (!values.length) return 0;
    const a = values.slice().sort((x,y) => x-y);
    return a[Math.floor(a.length/2)];
  }

  // Coarse colour distribution distinguishes a change of shot from motion.
  // The 12 x 8 grid localizes movement without identifying people or objects.
  const COLS = 12, ROWS = 8, CELLS = COLS * ROWS;
  function measure(frame, prev) {
    const {width:w, height:h, data, t} = frame;
    const histogram = new Uint32Array(64);
    const energy = new Float64Array(CELLS), count = new Uint32Array(CELLS);
    const before = prev?.data, n = w*h;
    let mean=0, delta=0, edges=0, visible=0;
    for (let y=0, i=0; y<h; y++) {
      const row = Math.floor(y*ROWS/h)*COLS;
      for (let x=0; x<w; x++, i+=4) {
        const r=data[i], g=data[i+1], b=data[i+2];
        histogram[((r>>6)<<4)|((g>>6)<<2)|(b>>6)]++;
        const luma = (r+2*g+b)/4;
        mean += luma;
        if (luma>13 && luma<246) visible++;
        if (x) edges += Math.abs(g-data[i-3]);
        if (y) edges += Math.abs(g-data[i+1-4*w]);
        if (!before) continue;
        const diff = (Math.abs(r-before[i])+Math.abs(g-before[i+1])+Math.abs(b-before[i+2]))/3;
        delta += diff;
        const cell = row+Math.floor(x*COLS/w);
        energy[cell] += Math.max(0,diff-12);
        count[cell]++;
      }
    }
    let histogramChange=0, total=0, mx=0, my=0;
    if (before) {
      for (let i=0;i<64;i++) histogramChange+=Math.abs(histogram[i]-prev.histogram[i]);
      histogramChange /= 2*n;
      for (let i=0;i<CELLS;i++) energy[i] /= count[i] || 1;
      const floor = median(energy);
      for (let i=0;i<CELLS;i++) {
        // Suppress whole-frame exposure changes, favour localized movement.
        const v = Math.max(0,energy[i]-floor-1) ** 1.4;
        total+=v;
        mx+=v*((i%COLS)+.5)/COLS;
        my+=v*(Math.floor(i/COLS)+.5)/ROWS;
      }
    }
    return {t, histogram, data, delta:delta/n, histogramChange,
      quality: visible/n + Math.min(1, edges/(n*24)) - Math.abs(mean/n-128)/480,
      x: total ? mx/total : .5, y: total ? my/total : .5, weight: Math.min(1,total/64)};
  }

  function analyse(frames) {
    const m=[];
    for (const f of frames) m.push(measure(f, m.at(-1)));
    const changes = m.slice(1).map(f => f.delta);
    const typical = median(changes);
    const jump = Math.max(16, typical+4*median(changes.map(v=>Math.abs(v-typical))));
    for (let i=0; i<m.length; i++) {
      const f=m[i];
      const nearby = Math.max(m[i-1]?.delta || 0, m[i+1]?.delta || 0);
      // A large step to a different colour distribution can be a transition.
      // Penalize isolated flashes and highly active stretches.
      f.cut = f.delta>jump && f.histogramChange>.19 && f.delta>nearby*1.2
        ? Math.min(1, f.histogramChange + f.delta/220) : 0;
      f.motion = f.cut ? 0 : Math.max(0,f.delta-1.5) + 2*f.weight;
    }
    return m;
  }

  function camera(samples) {
    // Smooth the centre within each shot, without panning across a cut.
    return samples.map((f,i)=>{
      let w=.25,x=.125,y=.125;
      for (let k=Math.max(0,i-2); k<=Math.min(samples.length-1,i+2); k++) {
        const s=samples[k];
        if (s.cut || samples.slice(Math.min(k,i)+1,Math.max(k,i)+1).some(v=>v.cut)) continue;
        const a = s.weight * (3-Math.abs(k-i));
        x+=s.x*a; y+=s.y*a; w+=a;
      }
      return {t:f.t, x:clamp(x/w,.04,.96), y:clamp(y/w,.04,.96)};
    });
  }

  globalThis.planStory = function planStory(frames,duration) {
    if (!Number.isFinite(duration) || duration<=0) throw RangeError('Expected a positive video duration.');
    const valid = Array.isArray(frames) && frames.length>1 && frames.every((f,i)=>
      f && Number.isFinite(f.t) && f.t>=0 && f.t<=duration && (!i || frames[i-1].t<f.t) &&
      Number.isInteger(f.width) && Number.isInteger(f.height) && f.width>0 && f.height>0 &&
      f.width===frames[0].width && f.height===frames[0].height && f.data?.length===4*f.width*f.height);
    // Repeated timestamps or unavailable pixels still allow a source-only edit.
    const m = valid ? analyse(frames) : [];
    const flat = !m.some(s=>s.delta>2.5 || s.weight>.35);
    const focus = flat ? [{t:0,x:.5,y:.5},{t:duration,x:.5,y:.5}] : camera(m);

    // Seek near a real cut if possible, else just before a local motion peak.
    // Disjoint windows guarantee ordered choices for very short clips too.
    function split(at, radius) {
      let pick = duration*at, best=0;
      for (let i=1; i<m.length; i++) {
        const f=m[i], distance=Math.abs(f.t/duration-at)/radius;
        if (distance>1) continue;
        const onset = Math.max(0, f.motion - m[i-1].motion);
        const score = 4*f.cut + Math.min(1,onset/15) - distance*.55;
        if (score>best) { best=score; pick=f.t; }
      }
      return pick;
    }
    const bounds = [split(.13,.062),split(.34,.08),split(.56,.084),split(.77,.077),duration];
    const ranges = bounds.slice(0,4).map((start,i)=>{
      const end=bounds[i+1], mid=(start+end)*.5;
      const group=m.filter(s=>s.t>=start && s.t<end);
      let thumb=mid,best=-Infinity,activity=0;
      for (const s of group) {
        // Prefer a legible image inside the chosen interval over a flash or fade.
        const q=s.quality-.5*Math.abs(s.t-mid)/(end-start)-.2*s.cut;
        if (q>best) {thumb=s.t;best=q}
        activity+=s.motion;
      }
      return {start,end,thumb,activity:activity/Math.max(1,group.length),cut:!!group[0]?.cut};
    });
    function choice(i,kind,label) {
      const {start,end,thumb}=ranges[i];
      return {start,end,thumb,kind,label};
    }
    const active = i => ranges[i].activity>2.7;
    const early = active(0) && ranges[0].activity>1.25*ranges[1].activity;
    return {
      first: [
        choice(0,early?'follow':'wide', early?'Follow the motion':flat?'Stay wide':'Stay with this scene'),
        choice(1,early?'wide':'follow', early?'Jump ahead':flat?'Look closer':
          ranges[1].cut?'Explore the next shot':active(1)?'Jump to the action':'Skip ahead for a close-up')
      ],
      second: [
        choice(2,'follow',active(2)?'Follow the movement':'See the details'),
        choice(3,'wide',flat?'Finish in wide view':'Cut to the ending')
      ],
      focus, flat
    };
  };
})();
