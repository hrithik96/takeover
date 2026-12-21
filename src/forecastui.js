// A prediction stays in image coordinates. No inferred mass or distance scale.
(() => {
  'use strict';
  let dispose;
  const close = () => dispose?.();
  const clamp = v => Math.min(1, Math.max(0, v));
  function open(frames, track) {
    close();
    const { points, start, stop, end, radius } = track;
    const pause = points.findIndex(p => p.t === stop);
    const byTime = new Map(frames.map(f => [f.t, f]));
    if (pause < 1 || pause >= points.length - 1 || points.some(p => !byTime.has(p.t))) return false;
    const { width, height } = frames[0];
    const dialog = document.createElement('dialog');
    dialog.id = 'challenge';
    dialog.setAttribute('aria-labelledby', 'predictTitle');
    dialog.innerHTML = `
      <div class="line"><span class="ch-mode">Predict the path</span><button class="plain small ch-close">Close</button></div>
      <h2 id="predictTitle"></h2>
      <p id="challengeQuestion">The gold trail shows the last few positions. Tap where you think the marked detail goes next.</p>
      <div class="ch-image" tabindex="0" role="button" aria-describedby="chHint">
        <canvas></canvas><canvas></canvas>
      </div>
      <div class="ch-times mono"><span></span><span></span></div>
      <div class="ch-controls">
        <div class="ch-result" role="status"></div>
        <div class="row"><button class="ch-extra" hidden>Watch again</button><button class="ch-act gold">Replay clue</button></div>
      </div>
      <p id="chHint" class="sub">Tap or drag to predict. With a keyboard, move with the arrows and press Enter.</p>
      <p class="ch-lesson" hidden></p>
      <details><summary>How this works</summary>
        <p>Takeover tracks a small patch forwards and backwards in the recording. The gold ring follows its estimated centre. The error is a fraction of the image diagonal. Perspective and camera motion can affect the apparent path.</p>
      </details>`;
    const get = s => dialog.querySelector(s);
    const surface = get('.ch-image'), [photo, marks] = surface.querySelectorAll('canvas');
    const result = get('.ch-result'), hint = get('#chHint'), lesson = get('.ch-lesson');
    const act = get('.ch-act'), again = get('.ch-extra'), question = get('#challengeQuestion');
    const clue = question.textContent, guide = hint.textContent;
    const [readout, endStamp] = get('.ch-times').children;
    const duration = (end - stop).toFixed(2).replace(/0$/, '');
    get('#predictTitle').textContent = 'Where will it be in ' + duration + ' s?';
    endStamp.textContent = 'Target · ' + end.toFixed(2) + ' s';
    surface.style.aspectRatio = width + '/' + height;
    surface.style.width = get('.ch-times').style.width = 'min(100%, ' + 45 * width / height + 'dvh)';
    photo.width = width; photo.height = height;
    const scale = 1200 / Math.max(width,height);
    marks.width = Math.round(width*scale); marks.height = Math.round(height*scale);
    const g = marks.getContext('2d'), W = marks.width, H = marks.height;
    const final = points.length - 1;
    let raf = 0, phase = '', pick = null, pointer = null;
    function paint(index) {
      const p = points[index], f = byTime.get(p.t);
      photo.getContext('2d').putImageData(new ImageData(f.data,width,height),0,0);
      readout.textContent = p.t.toFixed(2) + ' s';
      g.clearRect(0,0,W,H);
      g.shadowColor = '#000a'; g.shadowBlur = 6; g.lineCap = g.lineJoin = 'round';
      g.lineWidth = 4; g.strokeStyle = '#ffd47a';
      g.beginPath();
      for (let i=0;i<=index;i++) g.lineTo(points[i].x*W,points[i].y*H);
      g.stroke();
      for (let i=0;i<=index;i++) {
        g.fillStyle='#ffd47a';g.beginPath();g.arc(points[i].x*W,points[i].y*H,5,0,Math.PI*2);g.fill();
      }
      g.beginPath();g.arc(p.x*W,p.y*H,Math.max(18,radius*W),0,Math.PI*2);g.stroke();
      if (!pick) return;
      g.strokeStyle='#fff';g.fillStyle='#fff';
      g.beginPath();g.arc(pick.x*W,pick.y*H,9,0,Math.PI*2);g.fill();
      g.setLineDash([10,10]);g.lineWidth=3;
      g.beginPath();g.moveTo(p.x*W,p.y*H);g.lineTo(pick.x*W,pick.y*H);g.stroke();g.setLineDash([]);
    }
    function choose() {
      phase='pick';surface.dataset.mode='predict';
      surface.setAttribute('aria-label','Choose the next position');
      act.disabled=false;act.textContent='Replay clue';again.hidden=lesson.hidden=true;
      result.textContent='Your prediction';question.textContent=clue;hint.textContent=guide;
      paint(pause);
    }
    function score() {
      phase='answer';surface.dataset.mode='answer';paint(final);
      const last=points[final];
      const miss=Math.hypot((last.x-pick.x)*W,(last.y-pick.y)*H)/Math.hypot(W,H);
      result.textContent = miss<.005?'Within 0.5% of the diagonal':(miss*100).toFixed(1)+'% of the diagonal away';
      question.textContent='White is your prediction. Gold follows the recording.';
      hint.textContent='Each gold dot is a tracked sample. The dotted line shows the gap to your prediction.';
      const a=points[0], b=points[pause];
      const projected={x:b.x+(b.x-a.x)*(end-stop)/(stop-start),y:b.y+(b.y-a.y)*(end-stop)/(stop-start)};
      const baseline=Math.hypot((last.x-projected.x)*W,(last.y-projected.y)*H)/Math.hypot(W,H);
      lesson.textContent='Continuing at the same average speed and direction would miss by '+(100*baseline).toFixed(1)+'% of the diagonal. '+
        (Math.abs(miss-baseline)<.005?'Your prediction was about as close.':miss<baseline?'Your prediction was closer.':'Watch the spacing of the dots for clues about speed.');
      lesson.hidden=again.hidden=false;act.disabled=false;act.textContent='Try again';
      surface.setAttribute('aria-label','Replay the tracked motion');
    }
    function play(reveal) {
      cancelAnimationFrame(raf);pointer=null;
      if(!reveal)pick=null;
      phase=reveal?'reveal':'clue';surface.dataset.mode=phase;
      act.disabled=true;again.hidden=lesson.hidden=true;
      question.textContent=reveal?'Follow the gold ring to check your prediction.':clue;
      result.textContent='Playing at ½×';hint.textContent='Watch the gold ring.';
      surface.setAttribute('aria-label','Playing the recorded motion');
      const limit=reveal?final:pause;
      let i=0;
      paint(i);
      const t0=performance.now();
      function tick(now){
        if(!dialog.open)return;
        const t=start+(now-t0)/2000;
        const prior=i;
        while(i<limit&&points[i+1].t<=t)i++;
        if(i===limit)return reveal?score():choose();
        if(i!==prior)paint(i);
        raf=requestAnimationFrame(tick);
      }
      if(matchMedia('(prefers-reduced-motion: reduce)').matches)return reveal?score():choose();
      raf=requestAnimationFrame(tick);
    }
    function move(e){
      const r=surface.getBoundingClientRect();
      pick={x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};
      paint(pause);
    }
    surface.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      if(phase==='answer')return play(true);
      if(phase!=='pick')return;
      pointer=e.pointerId;surface.setPointerCapture(pointer);move(e);
    };
    surface.onpointermove=e=>{if(pointer===e.pointerId)move(e)};
    surface.onpointerup=e=>{
      if(pointer!==e.pointerId)return;
      move(e);pointer=null;play(true);
    };
    surface.onpointercancel=surface.onlostpointercapture=()=>{if(pointer!==null){pointer=pick=null;choose()}};
    surface.onkeydown=e=>{
      if(phase==='answer'&&['Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat)play(true);return}
      if(phase!=='pick'||pointer!==null)return;
      if(e.key.startsWith('Arrow')){
        e.preventDefault();pick??={...points[pause]};
        const step=e.shiftKey?.1:.01;
        pick.x=clamp(pick.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')));
        pick.y=clamp(pick.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
        result.textContent='Across '+Math.round(pick.x*100)+'% · Down '+Math.round(pick.y*100)+'%';
        paint(pause);
      }else if(['Enter',' '].includes(e.key)){
        e.preventDefault();if(!e.repeat){pick??={...points[pause]};play(true)}
      }
    };
    act.onclick=()=>play(false);again.onclick=()=>play(true);
    get('.ch-close').onclick=close;
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.oncancel=e=>{e.preventDefault();close()};
    dispose=()=>{
      dispose=null;cancelAnimationFrame(raf);dialog.onclose=null;dialog.close();dialog.remove();
      marks.width=photo.width=1;byTime.clear();
    };
    dialog.onclose=dispose;document.body.append(dialog);dialog.showModal();
    surface.focus({preventScroll:true});play(false);return true;
  }
  globalThis.TakeoverForecastUI={open,close};
})();
