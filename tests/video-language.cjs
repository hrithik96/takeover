'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/video-language.js'));
 const {supportsCaption}=await import('data:text/javascript;base64,'+source.toString('base64'));
 const width=100,height=60;
 const frames=draw=>[0,1,2].map(k=>{
  const data=new Uint8ClampedArray(4*width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set([...draw(x,y,k),255],(width*y+x)*4);
  return {width,height,data};
 });
 const text='Steam rises from a vessel.';
 assert.equal(supportsCaption(text,[]),false);
 assert.equal(supportsCaption(text,frames(()=>[110,110,110])),false);
 assert.equal(supportsCaption(text,frames((x,y,k)=>[50*k,50*k,50*k])),false);
 const red=frames((x,y,k)=>Math.abs(x-30-k*10)<8?[255,0,0]:[0,0,0]);
 assert.equal(supportsCaption(text,red),false);
 assert.equal(supportsCaption('A red patch moves.',red),true);
 assert.equal(supportsCaption('A cloud dissipates.',frames((x,y,k)=>{
  const value=145*Math.exp(-((x-35-10*k)**2+(y-35+5*k)**2)/100);
  return [value,value,value];
 })),true);
 console.log('Caption evidence checks passed for static, exposure, colour edge and diffuse changes');
})().catch(e=>{console.error(e);process.exitCode=1});
