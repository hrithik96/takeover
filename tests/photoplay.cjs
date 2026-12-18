// Run with node tests/photoplay.cjs. No DOM or package installation required.
'use strict';
const assert=require('node:assert/strict');
require('../src/photoplay.js');

// A memory-backed Canvas read/write surface. Record draw calls so the full
// plate, foreground and shadow can be checked independently of interpolation.
const image=(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)});
function canvas(w,h) {
  const c={width:w,height:h};
  const g={canvas:c,createImageData:image,getImageData:()=>structuredClone(g.rgba),
    putImageData(a){this.rgba=a}};
  c.getContext=()=>g;
  return c;
}
global.document={createElement:()=>canvas(0,0)};
const w=320,h=160,r=12;
const reference=image(w,h);
for(let i=0;i<w*h;i++)reference.data.set([119+i%11,150+i%31,170+i%19,255],4*i);
function movie(kind) {
  const frames=[],points=[];
  for(let i=0;i<12;i++) {
    const t=12+i*.08,x=kind==='static'?55:45+Math.min(i,4)*54;
    const y=kind==='arc'?115-64*Math.sin(Math.min(4,i)*Math.PI/4):83;
    const c=canvas(w,h),frame=image(w,h),d=frame.data;
    for(let v=0;v<h;v++)for(let u=0;u<w;u++) {
      const idx=4*(v*w+u),shift=kind==='pan'?i%3:0;
      const k=4*(v*w+(u+shift)%w);
      d.set(reference.data.subarray(k,k+4),idx);
      const dx=u+.5-x,dy=v+.5-y;
      if((dx-6)**2/19**2+(dy-r)**2/4**2<1)
        for(let j=0;j<3;j++)d[idx+j]*=.81;
      const shape=kind==='square'?Math.max(Math.abs(dx),Math.abs(dy))<r:
        kind==='ellipse'?dx*dx/2+dy*dy*2<r*r:dx*dx+dy*dy<r*r;
      if(shape)d.set([245,70,41,255],idx);
      if(kind==='second'&&(dx*dx+(dy+52)**2<r*r))d.set([50,229,44,255],idx);
      if(kind==='hand'&&i===3&&dx>3&&dx<21&&dy<1&&dy>-63)d.set([211,156,129,255],idx);
    }
    c.getContext().putImageData(frame);
    frames.push({t,canvas:c});
    points.push({x:x+4,y:y-3,r,t});
  }
  return {frames,points};
}
for(const kind of ['static','square','ellipse','pan','second','hand']) {
  const {frames,points}=movie(kind);
  assert.equal(preparePhoto(frames,points),null,kind);
}
assert.equal(preparePhoto([],[]),null);
for(const kind of ['rolling','arc']) {
  const {frames,points}=movie(kind);
  assert.equal(preparePhoto(frames,points.slice().reverse()),null);
  const obj=preparePhoto(frames,points);
  assert.ok(obj,kind);
  assert.equal(obj.points.length,points.length);
  assert.ok(obj.points.every(({x,y,r:rad,t},i)=>t===points[i].t&&
    Math.hypot(x-points[i].x+4,y-points[i].y-3)<1&&Math.abs(rad-r)<1));
  const calls=[];
  const ctx={save(){},restore(){},translate(){},scale(){},fillRect(){},
    createRadialGradient(){return {addColorStop(){}}},
    drawImage(...args){calls.push(args)}};
  obj.draw(ctx,12.88,{x:120,y:110});
  const [[clean,ox,oy],[shadow]]=calls;
  assert.deepEqual([ox,oy],[0,0]);
  assert.deepEqual(clean.getContext().rgba.data,reference.data,'plate including occupied endpoints');
  assert.ok(shadow.getContext().rgba.data.some(v=>v>0));
  const [sprite,x,y,width,height]=calls.at(-1);
  assert.ok(Math.abs(x+width/2-120)<1&&Math.abs(y+height/2-110)<1);
  const k=4*(sprite.width/2+sprite.width*sprite.height/2);
  assert.deepEqual([...sprite.getContext().rgba.data.slice(k,k+4)],[245,70,41,255]);
  obj.release();obj.release();
  assert.ok(calls.every(([c])=>c.width===1&&c.height===1));
  assert.ok(frames.every(f=>f.canvas.width===w));
}
console.log('Photoplay passed rolling, arc, stopped-ball restoration, release, and abstention checks.');

// Optional smoke test against a local development clip. Compare the restored
// track corridor with an independent frame taken before the ball arrived.
if(process.argv.includes('--real')) {
  const {execFileSync}=require('node:child_process');
  const path=require('node:path');
  require('../src/tracks.js');
  const file=process.argv[process.argv.indexOf('--real')+1]||
    path.resolve(__dirname,'../physics_samples/0023-ball-rolls-off.mp4');
  function decode(width,filter) {
    const height=width*9/16;
    const d=execFileSync('ffmpeg',['-v','error','-i',file,'-vf',filter+'scale='+width+':'+height,
      '-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgba','pipe:1'],{maxBuffer:64*1024*1024});
    const size=width*height*4;
    return Array.from({length:d.length/size},(_,i)=>({width,height,t:i/16,data:d.subarray(i*size,(i+1)*size)}));
  }
  const track=extractTracks(decode(320,''))[0];
  assert.ok(track,'development clip needs a track');
  const points=track.points.map(({x,y,r,t})=>({x:3*x,y:3*y,r:3*r,t}));
  const selected=[points[0].t*16-4,...points.map(p=>16*p.t)];
  const [empty,...full]=decode(960,'select='+selected.map(n=>'eq(n\\,'+n+')').join('+')+',');
  const frames=full.map((rgba,i)=>{
    const c=canvas(rgba.width,rgba.height);
    c.getContext().rgba=rgba;
    return {canvas:c,t:points[i].t};
  });
  const obj=preparePhoto(frames,points);
  assert.ok(obj,'expected a usable plate');
  let plate;
  obj.draw({save(){},restore(){},drawImage(c){plate??=c.getContext().rgba.data}},points[0].t,{x:100,y:0});
  let worst=0;
  for(const {x,y,r} of obj.points) {
    let total=0,n=0;
    for(let v=Math.floor(y-r);v<y+r;v++)for(let u=Math.floor(x-r);u<x+r;u++) {
      if(Math.hypot(u-x,v-y)>r)continue;
      for(let c=0;c<3;c++) {
        const k=(v*empty.width+u)*4+c;
        total+=Math.abs(plate[k]-empty.data[k]);n++;
      }
    }
    worst=Math.max(worst,total/n);
  }
  assert.ok(worst<6,'possible ghost at an original ball position');
  console.log('Worst mean absolute RGB difference at any original position',worst.toFixed(2),'/ 255');
  obj.release();
}
