'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../src/descent.js');
function scene(ys,{width=240,height=150,x=110,body=(dx,dy)=>Math.abs(dx)<10 && Math.abs(dy)<14,
  color=[33,39,48],background=()=>140,fps=16}={}) {
  return ys.map((y,i)=>{
    const data=new Uint8ClampedArray(4*width*height);
    for(let v=0;v<height;v++)for(let u=0;u<width;u++){
      const k=4*(v*width+u),gray=background(u,v,i);
      data[k]=data[k+1]=data[k+2]=gray;data[k+3]=255;
      if(y!=null && body(u+.5-x,v+.5-y))data.set(color,k);
    }
    return {t:i/fps,width,height,data};
  });
}
const down=[24,24,24,24,30,43,68,103,126,126,126,126];
function check(ys,options,start,end,tolerance=1) {
  const frames=scene(ys,options);
  const tracks=descentTracks(frames);
  assert.equal(tracks.length,1);
  const [{points,score}]=tracks;
  assert.ok(Number.isFinite(score) && score>0);
  assert.equal(points.length,end-start+1);
  for(const [j,p] of points.entries()){
    assert.equal(p.t,frames[start+j].t);
    assert.ok(p.r>0 && Number.isFinite(p.r));
    assert.ok(Math.hypot(p.x-(options.x||110),p.y-ys[start+j])<=tolerance);
  }
}

test('rectangular body with long stationary lead-in and tail',()=>{
  check(down,{},3,8);
});
test('elongated bright domino',()=>{
  check(down,{body:(x,y)=>Math.abs(x)<4 && Math.abs(y)<21,color:[215,230,243]},3,8);
});
test('irregular outline with changing width',()=>{
  check(down,{body:(x,y)=>Math.abs(x)<14 && Math.abs(y)<10+4*Math.cos(x),
    color:[226,220,212]},3,8,13);
});
test('low-contrast paper on a neutral background',()=>{
  check(down,{body:(x,y)=>x*x+y*y<13**2,color:[163,157,151]},3,8,13);
});
test('slow descent covers the whole sequence',()=>{
  check(Array.from({length:44},(_,i)=>20+i*2),{fps:30},0,43);
});
test('partially cropped ball rebounds and retains the repeated exposure',()=>{
  check([12,12,12,22,40,66,98,124,124,103,80,62,53,47,47,47],
    {body:(x,y)=>x*x+y*y<16**2,color:[40,145,22]},2,13,3);
});
test('missing observation splits the path',()=>{
  const frames=scene([18,28,38,48,null,75,85,95,105]);
  const ranges=descentTracks(frames).map(t=>t.points.map(p=>16*p.t));
  assert.deepEqual(ranges.sort((a,b)=>a[0]-b[0]),[[0,1,2,3],[5,6,7,8]]);
});
test('temporal differences alone cannot create a centre on an empty frame',()=>{
  assert.deepEqual(descentTracks(scene([null,null,25,null,67,null,111,null,null])),[]);
});
test('timestamp gaps prevent continuous paths',()=>{
  const frames=scene([20,30,40,50,60,70,80,90]);
  for(const frame of frames.slice(4))frame.t+=1;
  for(const {points} of descentTracks(frames)){
    assert.ok(points.at(-1).t<1 || points[0].t>=1);
  }
});
test('static objects, cuts and a moving background abstain',()=>{
  assert.deepEqual(descentTracks(scene(Array(20).fill(68))),[]);
  for(const background of [
    (x,y,i)=>i>8?25:100,
    (x,y,i)=>(Math.floor((y-3*i)/12)+Math.floor(x/15))%2?125:45
  ])assert.deepEqual(descentTracks(scene(Array(25).fill(null),{background})),[]);
});
test('invalid clips abstain',()=>{
  const valid=scene(down);
  for(const frames of [null,[],valid.slice(0,3),[...valid,null],[...valid,valid[1]],
    [...valid,{...valid[0],t:NaN}],[...valid,{...valid[0],t:8,data:new Uint8Array(0)}]])
    assert.deepEqual(descentTracks(frames),[]);
});

// Optional detector-only measurement. Score the first path after extraction.
if(process.argv.includes('--real')){
  const {readFileSync}=require('node:fs');
  const {join,resolve}=require('node:path');
  const {execFileSync}=require('node:child_process');
  const {createHash}=require('node:crypto');
  const stride=320*180*4;
  for(const [index,group] of ['benchmark','confirmation'].entries()){
    test('public regression on '+group,()=>{
      const dir=resolve(process.argv[process.argv.indexOf('--real')+1+index] || join(__dirname,'..',group));
      const cases=require('../'+group+'/labels.json').cases;
      const manifest=require('../'+group+'/manifest.json');
      const errors=[];
      let localized=0,marks=0,hits=0,controls=0,failures=0,ambiguous=0,withinUncertainty=0;
      for(const ref of cases){
        const meta=manifest.find(m=>m.id===ref.id);
        const file=join(dir,meta.file);
        assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),meta.sha256);
        const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-map','0:v:0',
          '-vf','scale=320:180:flags=bicubic','-fps_mode','passthrough','-f','rawvideo',
          '-pix_fmt','rgba','pipe:1'],{maxBuffer:(meta.frames+2)*stride});
        assert.equal(bytes.length,meta.frames*stride);
        const frames=Array.from({length:meta.frames},(_,i)=>({
          t:i/meta.fps,width:320,height:180,data:bytes.subarray(i*stride,(i+1)*stride)
        }));
        const points=descentTracks(frames)[0]?.points || [];
        if(ref.kind==='negative'){
          controls++;
          if(points.length)failures++;
        }else if(ref.kind==='ambiguous'){
          if(points.length)ambiguous++;
        }else{
          const span=(axis,n)=>n*(Math.max(...ref.points.map(q=>q[axis]))-
            Math.min(...ref.points.map(q=>q[axis])));
          const vertical=['fall','descent','rebound'].includes(ref.motion) &&
            span('y',ref.height)>span('x',ref.width);
          let count=0;
          for(const q of ref.points){
            const p=points.find(p=>Math.abs(p.t-q.t)<1e-6);
            if(!p)continue;
            const error=Math.hypot((p.x/320-q.x)*ref.width,(p.y/180-q.y)*ref.height);
            if(error<=ref.radius_px)count++;
            if(vertical){errors.push(error);if(error<=q.uncertainty_px)withinUncertainty++;}
          }
          if(count>=Math.max(3,Math.ceil(ref.points.length/2)))localized++;
          if(vertical){marks+=ref.points.length;hits+=count;}
          if(points.length)console.log(ref.id,count+'/'+ref.points.length);
        }
      }
      errors.sort((a,b)=>a-b);
      const median=(errors[Math.floor((errors.length-1)/2)]+errors[Math.floor(errors.length/2)])/2;
      console.log(group,{localized,marks,hits,controls,failures,ambiguous,
        observed:errors.length,withinUncertainty,medianPx:median,worstPx:errors.at(-1)});
      assert.equal(failures,0);
      assert.ok(hits>=(index===0?14:43));
      assert.ok(localized>=(index===0?2:7));
    });
  }
}
