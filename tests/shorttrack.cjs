'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../src/shorttrack.js');

const ball=(x,y,r=8,rgb=[39,125,185])=>({x,y,r,rgb});
function render(positions,options={}) {
  const {w=240,h=160,fps=16,background=()=>112}=options;
  return positions.map((subjects,i)=>{
    const data=new Uint8ClampedArray(4*w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const k=4*(w*y+x),level=background(x,y,i);
      data[k]=data[k+1]=data[k+2]=level;
      data[k+3]=255;
    }
    for(const {x,y,r,rgb} of subjects) {
      for(let a=Math.max(0,Math.floor(y-r));a<Math.min(h,y+r);a++){
        for(let b=Math.max(0,Math.floor(x-r));b<Math.min(w,x+r);b++){
          if((a+.5-y)**2+(b+.5-x)**2<=r*r)data.set(rgb,4*(w*a+b));
        }
      }
    }
    return {width:w,height:h,t:i/fps,data};
  });
}

function check(track,frames,positions,start,end) {
  assert.ok(track && Number.isFinite(track.score) && track.score>0);
  assert.equal(track.points.length,end-start+1);
  for(const [i,p] of track.points.entries()){
    const a=positions[start+i][0];
    assert.equal(p.t,frames[start+i].t);
    assert.ok(Math.hypot(p.x-a.x,p.y-a.y)<1);
    assert.ok(Math.abs(p.r-a.r)<1);
  }
}

for(const length of [4,5,8,12])test(length+' visible samples of a vertical fall',()=>{
  const positions=Array.from({length:length+32},(_,i)=>{
    const k=Math.max(0,Math.min(length-1,i-15));
    return [ball(94,20+105*(k/(length-1))**1.65)];
  });
  const frames=render(positions);
  const tracks=shortTracks(frames);
  assert.equal(tracks.length,1);
  // Fast releases include one observed stationary sample before motion.
  check(tracks[0],frames,positions,length<=5 ? 14 : 15,14+length);
});
test('vertical ground contact ends the descent',()=>{
  const positions=[18,29,54,93,136,113,101,96,102,114].map(y=>[ball(110,y)]);
  const frames=render(positions);
  check(shortTracks(frames)[0],frames,positions,0,4);
});
test('horizontal wall rebound retains both legs',()=>{
  const positions=[20,49,80,109,140,170,192,173,155,137,119,101].map(x=>[ball(x,64)]);
  const frames=render(positions);
  check(shortTracks(frames)[0],frames,positions,0,11);
});
test('bright uncoloured subject on textured ground',()=>{
  const positions=Array.from({length:7},(_,i)=>[ball(29+28*i,72,7,[225,225,225])]);
  const frames=render(positions,{background:(x,y)=>(13*x+7*y)%33+66});
  check(shortTracks(frames)[0],frames,positions,0,6);
});
test('repeated presentations preserve timestamps inside a projectile arc',()=>{
  const positions=Array.from({length:61},(_,i)=>{
    const k=Math.floor(i/5);
    return [ball(136+k,25+2.8*(k-6)**2,4,[148,39,25])];
  });
  const frames=render(positions);
  check(shortTracks(frames)[0],frames,positions,4,60);
});
test('motion in a distracting scene keeps the same subject',()=>{
  const positions=Array.from({length:9},(_,i)=>[
    ball(34+i*21,88),ball(78+i*3,40,15,[220,175,128])
  ]);
  const frames=render(positions);
  check(shortTracks(frames)[0],frames,positions,0,8);
});
test('a missed frame produces independent measured fragments',()=>{
  const positions=Array.from({length:11},(_,i)=>i===5?[]:[ball(28+18*i,74)]);
  const frames=render(positions);
  const tracks=shortTracks(frames).sort((a,b)=>a.points[0].t-b.points[0].t);
  assert.equal(tracks.length,2);
  check(tracks[0],frames,positions,0,4);
  check(tracks[1],frames,positions,6,10);
});
test('reject stationary objects, single jumps and clips with fewer than four observations',()=>{
  for(const coords of [[35,35,35,35,35],[30,30,30,155,155,155],[25,75,125]]){
    assert.deepEqual(shortTracks(render(coords.map(x=>[ball(x,70)]))),[]);
  }
});
test('reject widespread changes from a pan or a cut',()=>{
  const positions=Array.from({length:15},(_,i)=>[ball(15+i*15,62)]);
  for(const background of [
    (x,y,i)=>i<8?35:175,
    (x,y,i)=>((Math.floor((x+i*2)/13)+Math.floor(y/17))%2?166:55)
  ])assert.deepEqual(shortTracks(render(positions,{background})),[]);
});
test('malformed frame arrays fail closed',()=>{
  const frames=render([[],[],[],[],[]]);
  for(const bad of [null,{},[],[...frames,frames[0]],[...frames,null],
    [...frames,{...frames[0],t:6,data:new Uint8Array(10)}]]) assert.deepEqual(shortTracks(bad),[]);
});

// Public regression only. No filenames, labels or scores enter the detector.
if(process.argv.includes('--real'))test('first candidate on the public motion diagnostic',()=>{
  const {readFileSync}=require('node:fs');
  const {join,resolve}=require('node:path');
  const {execFileSync}=require('node:child_process');
  const {createHash}=require('node:crypto');
  const root=resolve(process.argv[process.argv.indexOf('--real')+1] || join(__dirname,'../benchmark'));
  const labels=require('../benchmark/labels.json').cases;
  const manifest=require('../benchmark/manifest.json');
  let positives=0,localized=0,negatives=0,falseDetections=0,ambiguous=0,marks=0,hits=0;
  const stride=320*180*4;
  for(const ref of labels){
    const meta=manifest.find(m=>m.id===ref.id);
    const file=join(root,meta.file);
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),meta.sha256);
    const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-i',file,'-map','0:v:0',
      '-vf','scale=320:180:flags=bicubic','-fps_mode','passthrough','-f','rawvideo',
      '-pix_fmt','rgba','pipe:1'],{maxBuffer:(meta.frames+2)*stride});
    assert.equal(bytes.length,meta.frames*stride);
    const frames=Array.from({length:meta.frames},(_,i)=>({
      t:i/meta.fps,width:320,height:180,data:bytes.subarray(i*stride,(i+1)*stride)
    }));
    const path=shortTracks(frames)[0]?.points || [];
    if(ref.kind==='positive'){
      positives++;
      const match=ref.points.filter(q=>{
        const p=path.find(a=>Math.abs(a.t-q.t)<1e-6);
        return p && Math.hypot((p.x/320-q.x)*ref.width,(p.y/180-q.y)*ref.height)<=ref.radius_px;
      }).length;
      marks+=ref.points.length;
      hits+=match;
      if(match>=Math.max(3,Math.ceil(ref.points.length/2)))localized++;
      console.log(ref.id,match+'/'+ref.points.length);
    }else if(ref.kind==='negative'){
      negatives++;
      if(path.length)falseDetections++;
    }else if(path.length)ambiguous++;
  }
  console.log({positives,localized,marks,hits,negatives,falseDetections,ambiguous});
  assert.ok(localized>=9 && positives===10);
  assert.ok(falseDetections===0 && negatives===6);
});
