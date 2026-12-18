'use strict';
const assert=require('node:assert/strict');
require('../src/evidence.js');
function example(travel,r){
 const points=[],frames=[];
 for(let i=0;i<16;i++){
  const x=40+i*travel/15,y=50,t=i/16;
  points.push({x,y,t,r:6});
  const data=new Uint8ClampedArray(160*100*4);
  for(let j=0;j<100;j++)for(let k=0;k<160;k++){
   if((j-y)**2+(k-x)**2<r*r)data[4*(j*160+k)]=255;
  }
  frames.push({width:160,height:100,data,t});
 }
 return isolatedTranslation(frames,{points,radius:6});
}
assert.equal(example(80,6),true);
assert.equal(example(15,6),false);
assert.equal(example(80,22),false);
console.log('PASS isolated motion, short drift and moving background');
