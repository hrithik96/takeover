'use strict';
const {execFileSync}=require('child_process');
const assert=require('node:assert/strict');
require('../src/rephoto.js');
for(const n of 'tracks dynamics impact periodic ramp analysis shorttrack brief orbit descent drop selection'.split(' '))require('../src/'+n+'.js');
const img=(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)});
function canvas(width,height){const c={width,height};const g={canvas:c,getImageData(){return structuredClone(this.img)},putImageData(i){this.img=i},createImageData:img};c.getContext=()=>g;return c}
global.document={createElement:()=>canvas(0,0)};
function load(id){
 const decode=(width,indices)=>{
 const height=width*9/16,size=width*height*4;
 const filter=(indices?'select='+indices.map(i=>'eq(n\\,'+i+')').join('+')+',':'')+`scale=${width}:${height}`;
 const raw=execFileSync('ffmpeg',['-v','error','-i',require('node:path').resolve(__dirname,'../gallery/'+id+'.mp4'),'-vf',filter,'-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:100e6});
 return Array.from({length:raw.length/size},(_,i)=>({width,height,t:(indices?.[i]??i)/16,data:raw.subarray(i*size,(i+1)*size)}));};
 const a=selectMotion(decode(320));const points=a.points.map(({t,x,y,r})=>({t,x:x*3,y:y*3,r:r*3}));
 const frames=decode(960,points.map(p=>p.t*16)).map(f=>{const c=canvas(f.width,f.height);c.getContext().img=f;return {t:f.t,canvas:c}});return {points,frames};
}

function synthetic(kind){
  const frames=[],points=[];
  for(let i=0;i<8;i++){
    const t=i/15,x=96,y=kind==='still'?45:30+i*9,r=20;
    const c=canvas(200,150),frame=img(200,150);
    for(let v=0;v<150;v++)for(let u=0;u<200;u++){
      const dx=u+.5-x,dy=v+.5-y;
      const inside=kind==='square'?Math.max(Math.abs(dx),Math.abs(dy))<r:
        kind==='ellipse'?dx*dx*2+dy*dy/2<r*r:dx*dx+dy*dy<r*r;
      const bg=kind==='moving'&&i===3?30:175;
      frame.data.set(inside?(kind==='gray'?[45,45,45,255]:[217,41,73,255]):[bg,bg,bg,255],4*(v*200+u));
    }
    c.getContext().img=frame;frames.push({canvas:c,t});points.push({x,y,r,t});
  }
  return prepareRephoto(frames,points);
}
assert.equal(prepareRephoto([],[]),null);
for(const kind of ['still','gray','moving','ellipse','square'])assert.equal(synthetic(kind),null,kind);
assert.ok(synthetic('circle'));
for(const id of ['c15','e03']){
  const {frames,points}=load(id);
  assert.equal(prepareRephoto(frames.slice().reverse(),points),null);
  const obj=prepareRephoto(frames,points);
  assert.ok(obj,id);
  assert.equal(obj.points.length,frames.length);
  const calls=[];
  const ctx={save(){},restore(){},drawImage(...args){calls.push(args)}};
  for(const f of frames)f.canvas.width=f.canvas.height=1;
  for(const p of points){
    obj.draw(ctx,p.t,p);
    const [tile,x,y,w,h]=calls.at(-1);
    assert.ok(Math.hypot(x+w/2-p.x,y+h/2-p.y)<2);
    const pixels=tile.getContext().img.data;
    const n=(tile.height/2*tile.width+tile.width/2)*4;
    assert.equal(pixels[3],0);assert.equal(pixels[n+3],255);
    assert.ok(Math.max(...pixels.slice(n,n+3))-Math.min(...pixels.slice(n,n+3))>25);
  }
  const plate=calls[0][0].getContext().img;
  const sorted=obj.points.slice().sort((a,b)=>a.y-b.y);
  for(const o of [sorted[0],sorted.at(-1)]){
    const index=obj.points.indexOf(o===sorted[0]?sorted.at(-1):sorted[0]),src=frames[index].canvas.getContext().img;
    let diff=0,count=0;
    for(let v=-10;v<=10;v++)for(let u=-10;u<=10;u++){
      const i=4*((Math.round(o.y)+v)*plate.width+Math.round(o.x)+u);
      for(let k=0;k<3;k++){diff+=Math.abs(plate.data[i+k]-src.data[i+k]);count++}
    }
    assert.equal(diff/count,0,`${id} old center must match the opposite recorded view`);
  }
  obj.release();obj.release();assert.ok(calls.every(([c])=>c.width===1&&c.height===1));
  console.log(`${id} photographic layers verified on ${points.length} real observations`);
}
