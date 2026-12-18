'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
require('../src/interpolate.js');
const {interpolateFrame}=globalThis;
function square(x,width=65,height=43) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4) data[i+3]=255;
  for(let j=12;j<28;j++) data.fill(255,(j*width+x)*4,(j*width+x+16)*4);
  return {width,height,data};
}
const a=square(12), b=square(24), pristine=a.data.slice();
for(const u of [0,.25,.5,.75,1]) {
  const result=interpolateFrame(a,b,u), expected=square(12+12*u);
  assert(result.data instanceof Uint8ClampedArray && result.data!==a.data && result.data!==b.data);
  assert.equal(result.width,a.width);
  assert.equal(result.height,a.height);
  let error=0,fade=0;
  for(let i=0;i<result.data.length;i++) {
    error+=Math.abs(result.data[i]-expected.data[i]);
    fade+=Math.abs(a.data[i]*(1-u)+b.data[i]*u-expected.data[i]);
  }
  assert(fade ? error<fade*.65 : error===0,`u=${u} error=${error} fade=${fade}`);
}
assert.deepEqual(a.data,pristine);
assert.deepEqual(interpolateFrame(a,a,.5),a);
assert.equal(interpolateFrame(a,{...a,data:a.data.slice().fill(255)},.5),null);
assert.equal(interpolateFrame(a,square(12,66),.5),null);
assert.equal(interpolateFrame(a,b,NaN),null);
// A high-contrast camera pan changes most pixels without a scene cut.
let seed=11;
const texture=Uint8ClampedArray.from({length:320*180*4},(_,i)=>{
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return i%4===3?255:seed>>>24;
});
const pan={width:320,height:180,data:texture};
const shifted={...pan,data:texture.map((_,i)=>texture[(i+32)%texture.length])};
assert(interpolateFrame(pan,shifted,.5));
console.log('Interpolation unit checks passed');

function measure(clip) {
  const width=320,height=180,size=width*height*4;
  const bytes=execFileSync('ffmpeg',['-loglevel','error','-i',path.join(__dirname,'../examples',clip+'.mp4'),
    '-vf',`scale=${width}:${height}:flags=bicubic`,'-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:128*1024*1024});
  const frame=i=>({width,height,t:i,data:bytes.subarray(i*size,(i+1)*size)});
  const timings=[],all=[0,0,0],moving=[0,0,0];
  let count=0,changed=0,cuts=0;
  for(let i=1;i+1<bytes.length/size;i+=2) {
    const left=frame(i-1),right=frame(i+1),truth=frame(i).data;
    const start=performance.now(),prediction=interpolateFrame(left,right,.5);
    if(!prediction) { cuts++; continue; }
    timings.push(performance.now()-start);
    for(let j=0;j<size;j+=4) {
      const active=Math.abs(left.data[j]-right.data[j])+Math.abs(left.data[j+1]-right.data[j+1])+Math.abs(left.data[j+2]-right.data[j+2])>60;
      for(let k=j;k<j+3;k++) {
        const nearest=(left.data[k]-truth[k])**2,fade=((left.data[k]+right.data[k])/2-truth[k])**2;
        const interpolated=(prediction.data[k]-truth[k])**2;
        all[0]+=nearest; all[1]+=fade; all[2]+=interpolated; count++;
        if(active) { moving[0]+=nearest; moving[1]+=fade; moving[2]+=interpolated; changed++; }
      }
    }
  }
  timings.sort((a,b)=>a-b);
  const psnr=(values,n)=>values.map(x=>+(10*Math.log10(255**2*n/x)).toFixed(2));
  console.log({clip,pairs:timings.length,cuts,all:psnr(all,count),moving:psnr(moving,changed),
    medianMs:timings[Math.floor(timings.length*.5)],p95Ms:timings[Math.floor(timings.length*.95)]});
  assert.equal(cuts,0);
  assert(all[2]<all[1] && all[2]<all[0] && moving[2]<moving[1] && moving[2]<moving[0]);
}
if(process.argv.includes('--real')) {
  console.log('Pooled RGB PSNR (dB) in order of nearest, crossfade, interpolated');
  for(const name of ['jump','example','second']) measure(name);
}
