'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
require('../src/jump.js');
require('../src/athlete.js');
const file=path.resolve(__dirname,'../examples/jump.mp4');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} differs from ${b}`);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
function decode(width){
  const height=width*9/16,size=width*height*4;
  const raw=execFileSync('ffmpeg',['-v','error','-i',file,'-vf',`scale=${width}:${height}`,'-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:100e6});
  return Array.from({length:raw.length/size},(_,i)=>({width,height,t:i/30,data:raw.subarray(i*size,(i+1)*size)}));
}
assert.equal(prepareAthlete([],null),null);
for(const width of [320,640]){
  const frames=decode(width),height=frames[0].height,jump=detectJump(frames);
  const rig=prepareAthlete(frames,jump);
  assert.ok(rig);
  if(width===640){
    const small=detectJump(decode(320));
    const canvases=frames.map(f=>({t:f.t,canvas:{width,height,getContext:()=>({getImageData:()=>f})}}));
    assert.ok(prepareAthlete(canvases,{...small,frameHeight:180}));
  }
  assert.equal(prepareAthlete(frames.slice().reverse(),jump),null);
  assert.equal(prepareAthlete(frames.map(f=>({...f,data:frames[0].data})),jump),null);
  const ctx={canvas:{width,height},createImageData:()=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(image){this.data=image.data}};
  const time=(p,u)=>jump.takeoff+jump.flight*p*u;
  const reference=rig.draw(ctx,time(1,.5),1);
  assert.ok(frames[Math.round(time(1,.5)*30)].data.equals(Buffer.from(ctx.data.buffer)));
  for(const p of [.75,1.15,1.35]){
    near(rig.landing(p),time(p,1));
    near(rig.duration(p),frames.at(-1).t+jump.flight*(p-1));
    near(rig.pose(time(p,1)+.1,p).sourceTime,jump.landing+.1);
    const pose=rig.draw(ctx,time(p,.5),p),a=reference.joints,b=pose.joints;
    near(pose.sourceTime,reference.sourceTime);
    near(pose.dy,(1-p*p)*rig.rise);
    const initial=rig.pose(time(p,0),p).centerY;
    for(let i=0;i<=18;i++){
      const u=i/18;
      near(rig.pose(time(p,u),p).centerY,initial-4*u*(1-u)*rig.rise*p*p);
    }
    for(const s of ['left','right']){
      for(const [u,v] of [['Shoulder','Elbow'],['Elbow','Tip'],['Hip','Knee'],['Knee','Ankle'],['Ankle','Toe']]){
        near(distance(a[s+u],a[s+v]),distance(b[s+u],b[s+v]));
      }
      assert.ok(Math.abs(b[s+'Tip'].x-a[s+'Tip'].x)>width*.02);
      assert.ok(Math.abs(b[s+'Knee'].z-a[s+'Knee'].z)>height*.006);
      // Check actual output pixels near the moved hand and shoe.
      for(const name of ['Tip','Toe']){
        const {x,y}=b[s+name];
        let ink=0;
        const r=Math.ceil(height*.025);
        for(let j=Math.max(0,Math.round(y)-r);j<=y+r;j++)for(let i=Math.round(x)-r;i<=x+r;i++){
          if(ctx.data[4*(j*width+i)+2]<170)ink++;
        }
        assert.ok(ink>3,`missing ${s}${name} at ${p}`);
      }
    }
    const saved=ctx.data.slice();
    for(let i=0;i<=18;i++)rig.draw(ctx,time(p,i/18),p);
    rig.draw(ctx,time(p,.5),p);
    assert.deepEqual(ctx.data,saved);
    rig.draw(ctx,0,p);assert.ok(frames[0].data.equals(Buffer.from(ctx.data.buffer)));
    rig.draw(ctx,rig.duration(p),p);assert.ok(frames.at(-1).data.equals(Buffer.from(ctx.data.buffer)));
  }
  console.log(`jump.mp4 ${width}x${height} supported, flight ${jump.flight.toFixed(3)}s, fitted rise ${rig.rise}px`);
}
