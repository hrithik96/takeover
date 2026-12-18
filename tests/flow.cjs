'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
require('../src/flow.js');
const follow=globalThis.followPoint;

// Analytic patches and an independently translating background. Time jitter
// deliberately prevents recovering timestamps by counting samples.
function scene(i,mode) {
  const width=320,height=180,data=new Uint8ClampedArray(width*height*4);
  const x=mode==='pan'?58+6*i:32+(mode==='fast'?30:7.25)*i,y=80+12*Math.sin(i*.21);
  for(let j=0;j<height;j++)for(let k=0;k<width;k++) {
    const u=k-x,v=j-y,offset=(j*width+k)*4;
    let c=70+17*Math.sin((k+2*i)*.3)+12*Math.cos((j-3*i)*.26);
    if(mode==='pan'||(u*u+v*v<110&&!(mode==='hidden'&&i>=17&&i<=20)))
      c=130+40*Math.cos(.55*u)+35*Math.sin(.63*v)+28*Math.cos(.27*u+.35*v)+22*Math.sin(.52*u-.32*v)+i*.4;
    if(mode==='blank')c=70;
    if(mode==='edge')c=k<x?30:210;
    data[offset]=84;data[offset+1]=c;data[offset+2]=75;data[offset+3]=255;
  }
  return {width,height,t:(i+.02*(i%3))/24,data,x,y};
}
function sequence(mode,n=33) {return Array.from({length:n},(_,i)=>scene(i,mode))}
function check(frames,index,start,end) {
  const {x,y}=frames[index],p=follow(frames,index,x,y);
  assert.equal(p.length,end-start+1);
  p.forEach(({x,y,t,r},i)=>{
    const f=frames[start+i];
    assert.equal(t,f.t);assert.ok(Number.isFinite(r)&&r>0);
    assert.ok(Math.hypot(x-f.x,y-f.y)<.65,`unexpected drift at ${start+i}: ${x},${y}`);
  });
  assert.deepEqual(p,follow(frames,index,x,y));
}
check(sequence('pan'),16,0,32);
check(sequence('subject'),16,0,32);
check(sequence('fast',9),0,0,8);
const occluded=sequence('hidden');
check(occluded,11,0,16);check(occluded,27,21,32);
for(const mode of ['blank','edge'])assert.deepEqual(follow(sequence(mode,6),0,32,80),[]);
const f=scene(0),a=[f,{...f,t:1},{...f,t:2}];
for(const bad of [null,[],[f],a.slice(0,2),[f,f,f],[f,null,f],[f,{...f,t:1,data:new Uint8Array(5)},a[2]]])
  assert.deepEqual(follow(bad,0,32,80),[]);
for(const args of [[-1,32,80],[3,32,80],[1,NaN,80],[1,32,Infinity],[1,1,1]])
  assert.deepEqual(follow(a,...args),[]);
assert.equal(follow(Array.from({length:300},(_,t)=>({...f,t})),150,32,80).length,300);
console.log('PASS point tracking: translation, moving background, occlusion, weak texture, malformed data, 300 frames');

if(process.argv.includes('--real')) {
  // Hand-read approximate feature locations on two development examples.
  // The assertions test registration and coverage, not generalization.
  function testClip(name,index,x,y,checks) {
    const data=execFileSync('ffmpeg',['-nostdin','-loglevel','error','-i',join(__dirname,'../examples',name+'.mp4'),
      '-vf','fps=24,scale=320:180','-pix_fmt','rgba','-f','rawvideo','-'],{maxBuffer:80000000});
    const stride=320*180*4;
    const frames=Array.from({length:data.length/stride},(_,i)=>({t:i/24,width:320,height:180,
      data:data.subarray(stride*i,stride*(i+1))}));
    const p=follow(frames,index,x,y);
    for(const [i,cx,cy] of checks) {
      const q=p.find(pt=>pt.t===i/24);
      assert.ok(q&&Math.hypot(q.x-cx,q.y-cy)<5,`${name} sample ${i}`);
    }
    console.log(`PASS ${name} from sample ${Math.round(p[0].t*24)} through ${Math.round(p.at(-1).t*24)}`);
  }
  testClip('jump',7,159,59,[[0,159,59],[18,160,104],[38,160,42],[54,160,112]]);
  testClip('0011',78,156,67,[[70,59,65],[74,108,66],[82,203,67],[90,288,67]]);
}
