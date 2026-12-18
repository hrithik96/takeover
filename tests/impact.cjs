'use strict';
const assert=require('node:assert/strict');
require('../src/impact.js');
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,a+' differs from '+b);
const track=points=>({points,score:1});

// Analytic collision with known contact positions and velocities.
// Image y increases down. At t=5 the centres are 20 px apart.
function sample({e=.8,nx=1,ny=0,v=-40,noise=0,pass=false}={}){
  return [0,1].map(id=>track(Array.from({length:41},(_,i)=>{
    const t=4+i/20,dt=t-5;
    const change=pass?0:(id?1:-1)*(1+e)*(80-v)*nx/2*Math.max(dt,0);
    const x=140+20*nx*id+(id?v:80)*dt+change*nx;
    const y=85+20*ny*id+change*ny;
    return {t,x:x+noise*Math.sin(2*i+id),y:y+noise*Math.cos(3*i+id),r:10};
  })));
}
for(const e of [0,.4,1]){
  const tracks=sample({e});
  const fit=inferImpact(tracks.slice().reverse());
  assert.equal(fit.kind,'impact');
  assert.equal(fit.points[0],tracks[0].points[0]);
  close(fit.start,4);close(fit.end,6);close(fit.split,5.4);
  close(fit.impactTime,5);close(fit.restitution,e);close(fit.error,0);
  assert.ok(fit.baseline>30);
  close(fit.forecast(6).x,160-60*e);
  close(fit.forecastOther(6).x,180+60*e);
  close(fit.forecast(6,{restitution:1}).x,100);
  close(fit.forecast(4.7,{speed:2}).x,172-(1+e)*100*.1);
  close(fit.forecast(6,{angle:Math.PI/2}).y,-75);
  close(fit.forecastOther(6,{angle:Math.PI/2}).x,120);
}
const oblique=sample({nx:.8,ny:.6});
const broken=oblique.flatMap(g=>[track(g.points.slice(0,19)),track(g.points.slice(22))]);
for(const tracks of [oblique,broken,[...broken.slice(0,2),oblique[1]]]){
  const fit=inferImpact(tracks);
  close(fit.error,0);close(fit.restitution,.8);
  close(fit.forecast(6).y,oblique[0].points.at(-1).y);
  close(fit.forecastOther(6).x,oblique[1].points.at(-1).x);
}
const noisy=inferImpact(sample({nx:.8,ny:.6,noise:.25}));
close(noisy.restitution,.8,.04);
assert.ok(noisy.error<1);
const shifted=sample({v:0});
for(const p of shifted[1].points)if(p.t>5.4)p.y+=3;
const shiftedFit=inferImpact(shifted);
close(shiftedFit.restitution,.8);
close(shiftedFit.error,3/Math.sqrt(2));
for(const p of shifted[1].points)if(p.t>5.4)p.y+=10;
assert.equal(inferImpact(shifted),null);
const unbalanced=sample();
for(const p of unbalanced[1].points)p.x=160-40*(p.t-5);
const miss=sample();
for(const p of miss[1].points)p.y+=35;
for(const input of [null,[],[null],oblique.slice(0,1),sample({pass:true}),miss,unbalanced,
  oblique.map(g=>track(g.points.slice(0,25)))]){
  assert.equal(inferImpact(input),null);
}
console.log('Impact tests passed. Noisy oblique RMS',noisy.error,'px, baseline',noisy.baseline,'px.');

// Integration check with independently rasterized, contrasting discs.
require('../src/tracks.js');
const frames=Array.from({length:41},(_,i)=>{
  const width=320,height=180,data=new Uint8ClampedArray(width*height*4);
  const dt=(i-20)/20;
  for(let j=3;j<data.length;j+=4)data[j]=255;
  for(let id=0;id<2;id++){
    const cx=140+20*id+(id?-40:80)*dt+(id?108:-108)*Math.max(0,dt);
    for(let y=75;y<95;y++)for(let x=0;x<width;x++)
      if((x+.5-cx)**2+(y+.5-85)**2<100)data[(y*width+x)*4+id]=255;
  }
  return {width,height,data,t:i/20};
});
const video=inferImpact(extractTracks(frames));
assert.ok(video&&video.error<1&&video.baseline>70);
close(video.restitution,.8,.04);
close(video.impactTime,1,.01);
console.log('Raster test RMS',video.error,'px, baseline',video.baseline,'px, e',video.restitution);
