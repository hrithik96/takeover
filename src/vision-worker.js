// A disposable, single-threaded worker. No request URL depends on the clip.
import * as ort from './ort.wasm.min.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
const side=224,area=side*side;
function preprocess({width,height,data,focus},wide){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||
    !(data instanceof Uint8ClampedArray)||data.length!==width*height*4)throw Error('Invalid frame');
 const image=new OffscreenCanvas(width,height);
 image.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
 const ctx=new OffscreenCanvas(side,side).getContext('2d');
 ctx.imageSmoothingQuality='high';
 const edge=Math.min(width,height);
 // Focus the first two views on the measured change. Keep the whole
 // final view for context, including objects outside the square crop.
 function origin(size,position){
  const center=Number.isFinite(position)&&position>=0&&position<=1?position:.5;
  return Math.min(size-edge,Math.max(0,size*center-edge/2));
 }
 if(wide)ctx.drawImage(image,0,0,side,side);
 else ctx.drawImage(image,origin(width,focus?.x),origin(height,focus?.y),edge,edge,0,0,side,side);
 const pixels=ctx.getImageData(0,0,side,side).data;
 const normalized=new Float32Array(area*3);
 const mean=[.48145466,.4578275,.40821073],sd=[.26862954,.26130258,.27577711];
 for(let c=0;c<3;c++)for(let i=0;i<area;i++)normalized[c*area+i]=(pixels[4*i+c]/255-mean[c])/sd[c];
 return new ort.Tensor('float32',normalized,[1,3,side,side]);
}
let model;
async function initialize(){
 const response=await fetch('./bank.json',{credentials:'omit',redirect:'error'});
 const bank=await response.json();
 const weights=await fetch('./vision_model_quantized.onnx',{credentials:'omit',redirect:'error'});
 if(!weights.ok)throw Error('Weights unavailable');
 const buffer=await weights.arrayBuffer();
 const hash=await crypto.subtle.digest('SHA-256',buffer);
 if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!=='583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299')throw Error('Invalid model');
 postMessage({stage:'inference'});
 const session=await ort.InferenceSession.create(buffer,{executionProviders:['wasm']});
 return {bank,session};
}
async function classify(frames){
 if(!Array.isArray(frames)||frames.length!==3)throw Error('Expected three frames');
 if(model)postMessage({stage:'inference'});
 const {bank,session}=await (model??=initialize());
 const scores=bank.map(({label})=>({label,similarity:0,votes:0}));
 for(const [i,frame] of frames.entries()){
  const output=await session.run({pixel_values:preprocess(frame,i===2)});
  const vector=output.image_embeds.data,norm=Math.hypot(...vector);
  const row=bank.map(({vector:v},j)=>{
   const score=vector.reduce((sum,x,i)=>sum+x*v[i],0)/(32767*norm);
   scores[j].similarity+=score/frames.length;
   return score;
  });
  scores[row.indexOf(Math.max(...row))].votes++;
 }
 scores.sort((a,b)=>b.similarity-a.similarity);
 const best=scores[0],gap=best.similarity-scores[1].similarity;
 // A CLIP score measures scene resemblance, not motion. Avoid selecting
 // a specific action on the basis of a narrow lead or a single frame.
 const accepted=best.votes>=2&&best.similarity>=.245&&gap>=.010;
 return {observation:accepted?best.label:''};
}
onmessage=async({data})=>{
 try{postMessage(await classify(data))}
 catch{postMessage({failed:true})}
};
