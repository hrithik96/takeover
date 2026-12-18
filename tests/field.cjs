'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const file=path.join(__dirname,'../src/field.js');
require(file);
// Inspect the numerical kernels in an isolated copy without shipping test hooks.
const kernels={};
require('node:vm').runInNewContext(fs.readFileSync(file,'utf8').replace('globalThis.createField=',
 'Object.assign(globalThis,{project,estimate,luminance});globalThis.createField='),kernels);
const w=160,h=100;
function synthetic(kind){
  return Array.from({length:20},(_,i)=>{
    const data=new Uint8ClampedArray(w*h*4);
    const dx=kind==='shift'?2*i:kind==='cut'&&i>=10?4:0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const u=(x-dx+w)%w;
      const value=kind==='flash'?i%2*255:(u*19+y*35+u*y*11)%256;
      data.set([value,value,value,255],4*(x+y*w));
    }
    return {width:w,height:h,t:1+i*.1,data};
  });
}
for(const kind of ['still','flash','cut'])assert.equal(createField(synthetic(kind)),null,kind);
const frames=synthetic('shift');
for(const bad of [[],null,frames.slice(0,3),[...frames,frames[0]],frames.with(1,{}),frames.with(0,null)])assert.equal(createField(bad),null);
const [a,b]=frames.slice(0,2).map(kernels.luminance);
const {active,u,v}=kernels.estimate(a,b,{w,h,n:32,m:20},.1);
assert.ok(active.length>400);
assert.ok(active.every(i=>Math.abs(u[i]-4)<.001&&v[i]===0),'known translation in cells per second');
const divergence=()=>u.reduce((total,val,i)=>total+(val+v[i]-(i%32?u[i-1]:0)-(i>=32?v[i-32]:0))**2,0);
for(let i=0;i<u.length;i++){
  u[i]=i%32===31?0:Math.sin(i*.6);v[i]=i>=608?0:Math.cos(i*.13);
}
const before=divergence();kernels.project(u,v,32,20);
assert.ok(divergence()<before*.01,'pressure reduces divergence energy by at least 99% on test field');
let image,source;
global.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:x=>image=x.data})})};
let segments=[];
const context={save(){},restore(){},beginPath(){},moveTo(){},lineTo(x,y){segments.push([x,y])},arc(){},fill(){},stroke(){},drawImage(x){source=x}};
const video={readyState:2,currentTime:0};
const engine=createField(frames,w,h,video);
assert.equal(engine.t,1);
engine.aim(context,...engine.initial);assert.deepEqual(image,frames[0].data);
const [x,y]=engine.origin;
const run=engine.simulate(x+40,y),reverse=engine.simulate(x-40,y);
function positions(sim,t){segments=[];sim.draw(context,t);return segments}
video.currentTime=1.3;
const right=positions(run,.3);assert.equal(source,video);
assert.ok(right.length>100);
const left=positions(reverse,.3),initial=positions(run,0);
const near=initial.map(([a,b],i)=>Math.hypot(a-x,b-y)<10&&i%57<48?i:-1).filter(i=>i>=0);
assert.ok(near.length>10&&near.reduce((s,i)=>s+right[i][0]-left[i][0],0)>near.length*4,'drag direction affects nearby particles');
positions(run,run.duration);assert.deepEqual(image,frames.at(-1).data);
assert.deepEqual(positions(run,.3),right,'seek');
assert.deepEqual(positions(engine.simulate(x+40,y),.3),right,'replay');
if(process.argv.includes('--real')){
  const {execFileSync}=require('node:child_process');
  const files=process.argv.slice(3);
  for(const name of files.length?files:['examples/0020.mp4','examples/movement.mp4']){
    const stride=320*180*4;
    const raw=execFileSync('ffmpeg',['-v','error','-i',name,'-t','8','-vf','fps=10,scale=320:180','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:stride*82});
    const samples=Array.from({length:raw.length/stride},(_,i)=>({t:i/10,width:320,height:180,data:raw.subarray(i*stride,(i+1)*stride)}));
    const e=createField(samples);assert.ok(e,name);
    const sim=e.simulate(...e.initial);
    for(let t=0;t<sim.duration;t+=.1)assert.ok(positions(sim,t).every(([a,b])=>a>=0&&a<=320.02&&b>=0&&b<=180));
    console.log(name,'start',e.t,'duration',sim.duration,'origin',e.origin);
  }
}
console.log('Field estimation, pressure, controls and replay passed.');
