import * as ort from './ort.wasm.min.mjs';
import {tokens,generate,supportsCaption} from './video-language.js';
import {files} from './smol-files.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
async function load(name){
 const res=await fetch('./'+name,{mode:'same-origin',redirect:'error',credentials:'omit'});
 if(!res.ok)throw Error('Fetch failed');
 const bytes=await res.arrayBuffer();
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!==files[name])throw Error('Digest mismatch');
 return bytes;
}
function rgb({data,width,height}){
 const src=new OffscreenCanvas(width,height),out=new OffscreenCanvas(512,512).getContext('2d');
 src.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
 out.imageSmoothingQuality='high';out.drawImage(src,0,0,512,512);
 const pixels=out.getImageData(0,0,512,512).data;
 const result=new Uint8Array(512*512*3);
 for(let i=0;i<512*512;i++)for(let j=0;j<3;j++)result[i*3+j]=pixels[i*4+j];
 return result;
}
onmessage=async({data})=>{
 const sessions=[];
 try{
  if(!Array.isArray(data)||data.length!==3)throw Error('Expected three frames');
  const tokenizer=tokens(JSON.parse(new TextDecoder().decode(await load('tokenizer.json'))));
  for(const f of Object.keys(files).filter(f=>f.endsWith('.onnx'))){
   sessions.push(await ort.InferenceSession.create(await load(f),{executionProviders:['wasm']}));
  }
  postMessage({stage:'inference'});
  const prompt='What happens in this video? Describe the main action in one short sentence.';
  const text=await generate(ort,sessions,tokenizer,data.map(rgb),prompt);
  const observation=/^[A-Za-z][A-Za-z0-9 ,.'-]{8,200}[.!]$/.test(text)&&supportsCaption(text,data)?text:'';
  postMessage({observation});
 }catch(e){postMessage({failed:true})}
 finally{for(const s of sessions)await s.release()}
};
