'use strict';
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
require('../src/jump.js');

// Rasterize a side view with a bending knee, a separate shoe and a torso.
function clip(hz,kind='person',portrait=false,light=false,duration=.48){
  const width=portrait?180:320,height=portrait?320:180;
  const frames=[],scale=height/180;
  for(let i=0;i<2*hz;i++){
    const t=i/hz,elapsed=t-.81;
    const lift=kind==='squat'?0:Math.max(0,400*elapsed*(duration-elapsed));
    const bend=kind==='rigid'?0:Math.max(0,1-Math.min(Math.abs(elapsed+.18),Math.abs(elapsed-duration-.18))/.18);
    const data=new Uint8ClampedArray(width*height*4).fill(light?35:220);
    for(let j=3;j<data.length;j+=4)data[j]=255;
    function rect(x,y,w,h){
      const l=Math.max(0,Math.round(width/2+x*scale)),r=Math.min(width,Math.round(width/2+(x+w)*scale));
      for(let row=Math.max(0,Math.round(y*scale));row<Math.min(height,Math.round((y+h)*scale));row++){
        for(let p=(row*width+l)*4;p<(row*width+r)*4;p+=4){
          data[p]=data[p+1]=data[p+2]=light?190:35;
        }
      }
    }
    const foot=158-lift,hip=foot-53+22*bend;
    if(kind==='ball')rect(-9,foot-18,18,18);
    else if(kind==='pendulum'){
      const angle=.65*Math.sin(5*t);
      for(let r=0;r<110;r++)rect(r*Math.sin(angle),15+r*Math.cos(angle),2,2);
      rect(110*Math.sin(angle)-9,6+110*Math.cos(angle),18,18);
    }else{
      rect(-7,foot-6,19,6);
      for(let k=0;k<53-22*bend;k++)rect(-5+12*bend*Math.sin(k*Math.PI/(53-22*bend)),foot-k-1,10,2);
      rect(-11,hip-36,22,37);
      rect(-7,hip-51,15,15);
    }
    frames.push({t,width,height,data});
  }
  return frames;
}
for(const [hz,portrait,light,duration] of [[10,false,false,.48],[15,true,true,.42],[30,false,true,.53]]){
  const result=detectJump(clip(hz,'person',portrait,light,duration));
  assert.ok(result,'missed synthetic jump '+hz);
  assert.ok(Math.abs(result.flight-duration)<.02);
  assert.ok(Math.abs(result.height-9.80665*duration**2/8)<result.uncertainty);
  assert.ok(result.points.every(p=>[p.t,p.x,p.y,p.r].every(Number.isFinite)));
}
for(const kind of ['rigid','ball','pendulum','squat'])assert.equal(detectJump(clip(15,kind)),null,kind);
const single=clip(10);
assert.equal(detectJump(single.concat(single.map(p=>({...p,t:p.t+2})))),null,'two jumps');
const duplicate=clip(10);
duplicate[5].t=duplicate[4].t;
assert.equal(detectJump(duplicate),null);
assert.equal(detectJump([]),null);
console.log('Synthetic jump and rejection checks passed');

function decode(file,filter,hz){
  const size=320*180*4;
  const raw=execFileSync('ffmpeg',['-v','error','-i',file,'-vf',filter,'-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:64*1024**2});
  return Array.from({length:raw.length/size},(_,i)=>({t:i/hz,width:320,height:180,data:raw.subarray(i*size,(i+1)*size)}));
}
const sample=process.argv[2]||path.resolve(__dirname,'../examples/jump.mp4');
if(process.argv[2]||fs.existsSync(sample)){
  const all=decode(sample,'scale=320:180',30);
  for(const hz of [10,15,30]){
    for(let phase=0;phase<30/hz;phase++){
      const result=detectJump(all.filter((p,i)=>i%(30/hz)===phase));
      assert.ok(result,'missed sample '+hz+' Hz phase '+phase);
      // Visual brackets in the supplied excerpt, with a frame of tolerance.
      assert.ok(Math.abs(result.takeoff-42.5/30)<=1/30);
      assert.ok(Math.abs(result.landing-54.5/30)<=1/30);
      console.log(hz+' Hz, phase '+phase,result.flight.toFixed(3)+' s',result.height.toFixed(3)+' m');
    }
  }
}else console.log('Real check skipped. Supply the Army excerpt as argument 1.');
if(process.argv[3]){
  const directory=process.argv[3],files=fs.readdirSync(directory);
  for(const id of ['0002','0008','0023','0035','0062','0095','0104','0155']){
    const file=path.join(directory,files.find(f=>f.startsWith(id+'-')&&f.endsWith('.mp4')));
    assert.equal(detectJump(decode(file,'fps=10,scale=320:180',10)),null,id);
  }
  console.log('Eight development negatives rejected');
}
