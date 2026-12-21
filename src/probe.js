// Inspect the recording at fixed image coordinates. These measurements are
// independent of the model, tracking and the compensated peak used for scoring.
(() => {
  'use strict';
  const clamp = v => Math.max(0,Math.min(1,v));
  function measure(frames,x,y) {
    const {width:w,height:h} = frames[0];
    const r = Math.max(2,Math.round(Math.min(w,h)*.036));
    const cx = Math.round(clamp(x)*(w-1)), cy = Math.round(clamp(y)*(h-1));
    const offsets=[];
    for(let j=Math.max(0,cy-r);j<=Math.min(h-1,cy+r);j++){
      for(let i=Math.max(0,cx-r);i<=Math.min(w-1,cx+r);i++){
        if((i-cx)**2+(j-cy)**2<=r*r)offsets.push((j*w+i)*4);
      }
    }
    const values=[0];
    let peak=0;
    for(let k=1;k<frames.length;k++){
      const a=frames[k-1].data,b=frames[k].data;
      let sum=0;
      for(const i of offsets){
        sum+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
      }
      values.push(sum/(765*offsets.length));
      if(values[k]>values[peak])peak=k;
    }
    return {x:cx/(w-1),y:cy/(h-1),r,values,peak:values[peak]>=.035?peak:null};
  }
  // Pick separated, unambiguous peaks using the same measure as the graph.
  // Order the labels by position so neither colour gives away the answer.
  function findPair(frames){
    if(frames.length<4||frames.length>120)return null;
    const {width:w,height:h}=frames[0],short=Math.min(w,h);
    if(short<48||frames.some((f,k)=>!Number.isFinite(f.t)||(k&&f.t<=frames[k-1].t)))return null;
    const cols=Math.min(20,Math.round(10*w/short)),rows=Math.min(20,Math.round(10*h/short));
    const points=[],counts=new Map();
    for(let j=1;j<rows;j++)for(let i=1;i<cols;i++){
      const p=measure(frames,i/cols,j/rows);
      if(p.peak===null)continue;
      const peak=p.values[p.peak];
      if(peak<.08)continue;
      counts.set(p.peak,1+(counts.get(p.peak)||0));
      const other=Math.max(...p.values.map((v,k)=>k===p.peak?0:v));
      if(other<=peak*.75)points.push({...p,strength:peak-other});
    }
    // Skip changes common to most of the frame, such as flashes or cuts.
    const candidates=points.filter(p=>counts.get(p.peak)<.55*(cols-1)*(rows-1));
    let best=null,score=0;
    for(const a of candidates)for(const b of candidates){
      if(a.x>b.x||(a.x===b.x&&a.y>=b.y))continue;
      if(Math.abs(a.peak-b.peak)<2||Math.abs(frames[a.peak].t-frames[b.peak].t)<.12)continue;
      const distance=Math.hypot((a.x-b.x)*w,(a.y-b.y)*h)/short;
      if(distance<.24)continue;
      const merit=Math.sqrt(a.strength*b.strength)*Math.min(1,distance/.65);
      if(merit>score){score=merit;best=[a,b]}
    }
    return best;
  }
  let dispose;
  const close=()=>dispose?.();
  function open({frames,event}){
    close();
    if(!frames||frames.length<3||!event)return false;
    const {width,height}=frames[0], first=frames[0].t,last=frames.at(-1).t;
    if(width<2||height<2||!(last>first))return false;
    const dialog=document.createElement('dialog');
    dialog.id='challenge';dialog.setAttribute('aria-labelledby','probeTitle');
    dialog.innerHTML=`
      <div class="line"><span class="ch-mode">Inspect motion</span><button class="plain small ch-close">Close</button></div>
      <h2 id="probeTitle">When did this spot change?</h2>
      <p id="challengeQuestion">Move the ring over the video. It jumps to the biggest change at that spot.</p>
      <div class="ch-image" data-mode="probe" role="button" aria-label="Move the ring with arrow keys. Enter pins a point." tabindex="0">
        <canvas></canvas><span class="probe-ring fixed" hidden>A</span><span class="probe-ring active">A</span>
      </div>
      <div class="ch-times mono"><span></span><span></span></div>
      <div class="probe-graph" tabindex="0" role="slider" aria-label="Review samples" aria-valuemin="0"><canvas width="1200" height="108"></canvas></div>
      <div class="ch-controls">
        <div class="ch-result" role="status"></div>
        <div class="row probe-manual"><button class="probe-quiz" hidden>Which peaks first?</button><button class="probe-play">Replay ½×</button><button class="ch-extra">Before</button><button class="gold ch-act">Pin A</button></div>
      </div>
      <div class="row probe-choices" hidden>
        <button class="probe-a">A first</button><button class="probe-b">B first</button>
        <button class="plain probe-skip">Back to inspect</button>
      </div>
      <p id="chHint" class="sub"></p>
      <details><summary>How this works</summary>
        <p>Each bar shows the average colour change inside the ring from the previous sample. Bars share a scale. The highest bar marks the later of the two frames. Tiny changes below 3.5% of the colour range get no marker. Moving shadows, lighting and camera shake count too. The time between peaks does not establish a cause.</p>
      </details>`;
    const get=s=>dialog.querySelector(s);
    const area=get('.ch-image'),photo=get('.ch-image canvas'),graph=get('.probe-graph');
    const curve=get('.probe-graph canvas'),g=curve.getContext('2d');
    const pin=get('.ch-act'),before=get('.ch-extra'),response=get('.ch-result'),hint=get('#chHint');
    const current=get('.active'),saved=get('.fixed'),[time,amount]=get('.ch-times').children;
    area.style.aspectRatio=width+'/'+height;
    area.style.width='min(100%, '+42*width/height+'dvh)';
    photo.width=width;photo.height=height;
    graph.setAttribute('aria-valuemax',frames.length-1);
    let a=null,b=null,index=0;
    const stamp=i=>frames[i].t.toFixed(3).replace(/0$/,'')+' s';
    const pos=i=>(frames[i].t-first)/(last-first);
    const replay=get('.probe-play');
    let timer=null;
    function stop(){
      clearTimeout(timer);timer=null;replay.textContent='Replay ½×';
    }
    replay.onclick=()=>{
      if(timer!==null)return stop();
      replay.textContent='Stop';
      const start=performance.now();
      function tick(i){
        draw(i);
        if(i===frames.length-1)return stop();
        const delay=2000*(frames[i+1].t-first)-(performance.now()-start);
        timer=setTimeout(()=>tick(i+1),Math.max(0,delay));
      }
      tick(0);
    };
    function draw(i){
      index=i;
      const f=frames[i];
      photo.getContext('2d').putImageData(new ImageData(f.data,width,height),0,0);
      time.textContent='Frame · '+stamp(i);
      amount.textContent=i?(a?'B':'A')+' change · '+(100*b.values[i]).toFixed(1)+'%':'First sample';
      graph.setAttribute('aria-valuenow',i);
      graph.setAttribute('aria-valuetext',stamp(i));
      const scale=Math.max(.07,...b.values,...(a?.values||[]));
      g.clearRect(0,0,1200,108);
      for(const line of [a,b]){
        if(!line)continue;
        for(let k=1;k<frames.length;k++){
          const left=pos(k-1)*1200,span=(pos(k)-pos(k-1))*1200;
          const h=Math.max(3,line.values[k]/scale*98);
          g.fillStyle=line===b?'#ffd47a':'#7ed8ff';
          g.globalAlpha=k===line.peak?1:.52;
          g.fillRect(left+(a&&line===b?span/2:0),108-h,Math.max(1,span/(a?2:1)-3),h);
        }
      }
      g.globalAlpha=1;g.fillStyle='#fff';g.fillRect(Math.min(1196,pos(i)*1196),0,4,108);
      before.textContent=i===b.peak?'Before':'Peak';
      before.disabled=b.peak===null;
    }
    function mark(el,point){
      el.dataset.label=el.textContent;
      el.classList.toggle('below',point.y<.18);
      el.style.left=point.x*100+'%';el.style.top=point.y*100+'%';
      el.style.width=point.r*200/width+'%';el.style.height=point.r*200/height+'%';
    }
    function move(x,y){
      stop();
      title.textContent=original[0];question.textContent=original[1];
      b=measure(frames,x,y);current.textContent=a?'B':'A';mark(current,b);
      pin.disabled=!a&&b.peak===null;
      if(b.peak===null)response.textContent='Little change here';
      else if(!a)response.textContent='Peak at '+stamp(b.peak);
      else{
        const delta=Math.round(frames[b.peak].t*1000)-Math.round(frames[a.peak].t*1000);
        response.textContent=delta?'B peaks '+Math.abs(delta)+' ms '+(delta<0?'before':'after')+' A':'Both peak in the same sample';
      }
      hint.textContent=a?'Blue is A at '+stamp(a.peak)+'. Move the gold ring to compare a second spot. Drag across the bars to replay.':
        'Pin a spot to compare two times. Drag across the bars or use the arrow keys to review the frames.';
      draw(b.peak??index);
    }
    const pair=findPair(frames),quiz=get('.probe-quiz'),choices=get('.probe-choices');
    const title=get('#probeTitle'),question=get('#challengeQuestion');
    const original=[title.textContent,question.textContent];
    quiz.hidden=!pair;
    function setGuessing(on){
      choices.hidden=!on;
      graph.hidden=get('.ch-controls').hidden=area.inert=on;
      title.textContent=on?'Which spot peaks first?':original[0];
      question.textContent=on?'Which ring has its largest colour change earlier in the clip?':original[1];
    }
    quiz.onclick=()=>{
      stop();setGuessing(true);
      current.textContent='B';mark(saved,pair[0]);mark(current,pair[1]);saved.hidden=false;
      draw(0);
      hint.textContent='This is the first sample. Choose A or B to reveal both times.';
      get('.probe-a').focus();
    };
    get('.probe-skip').onclick=()=>{
      setGuessing(false);saved.hidden=!a;
      if(a)mark(saved,a);
      move(b.x,b.y);quiz.focus();
    };
    function answer(pick){
      setGuessing(false);
      a=pair[0];pin.textContent='Unpin A';
      move(pair[1].x,pair[1].y);
      const first=+(a.peak>b.peak);
      const winner=first?'B':'A';
      title.textContent=(first===pick?'Correct. ':'')+winner+' peaked first';
      question.textContent='You chose '+(pick?'B':'A')+'. A peaked at '+stamp(a.peak)+' and B at '+stamp(b.peak)+'.';
      draw(pair[first].peak);
      hint.textContent='Replay at half speed or drag across the bars. Blue marks A and gold marks B.';
      graph.focus();
    }
    get('.probe-a').onclick=()=>answer(0);
    get('.probe-b').onclick=()=>answer(1);
    function draggable(el,fn){
      let drag=null;
      function update(e){
        const box=el.getBoundingClientRect();
        fn(clamp((e.clientX-box.left)/box.width),clamp((e.clientY-box.top)/box.height));
      }
      el.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        stop();drag=e.pointerId;el.setPointerCapture(drag);update(e);
      };
      el.onpointermove=e=>{if(drag===e.pointerId)update(e)};
      el.onpointercancel=el.onlostpointercapture=()=>{drag=null};
    }
    draggable(area,move);
    draggable(graph,x=>draw(frames.reduce((k,_,i)=>Math.abs(pos(i)-x)<Math.abs(pos(k)-x)?i:k,0)));
    graph.onkeydown=e=>{
      const i={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:frames.length-1}[e.key];
      if(i!==undefined){e.preventDefault();stop();draw(Math.min(frames.length-1,Math.max(0,i)))}
    };
    area.onkeydown=e=>{
      if(e.key.startsWith('Arrow')){
        e.preventDefault();
        const step=e.shiftKey?.1:.02;
        move(b.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft')),b.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp')));
      }else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)pin.click()}
    };
    pin.onclick=()=>{
      a=a?null:b;
      saved.hidden=!a;
      if(a)mark(saved,a);
      pin.textContent=a?'Unpin A':'Pin A';
      move(b.x,b.y);area.focus({preventScroll:true});
    };
    before.onclick=()=>{stop();draw(index===b.peak?b.peak-1:b.peak)};
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.oncancel=e=>{e.preventDefault();close()};
    get('.ch-close').onclick=close;
    dispose=()=>{
      stop();dispose=null;dialog.onclose=null;dialog.close();dialog.remove();
      photo.width=curve.width=1;
    };
    dialog.onclose=dispose;document.body.append(dialog);
    move(event.x,event.y);dialog.showModal();area.focus({preventScroll:true});return true;
  }
  globalThis.TakeoverProbe={open,close,measure,findPair};
})();
