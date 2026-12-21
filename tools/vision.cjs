// Prepare the optional static site. No runtime CDN or remote inference.
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const target=path.resolve(process.argv[2]||'dist/site'), dest=path.join(target,'vision');
const cache=path.resolve(process.env.VISION_CACHE||path.join(root,'dist/vision-cache'));
const runtime='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const weights='https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/6b7c523703ae26e39be4b03774966f8571c7f523/';
const files={
 'ort-wasm-simd-threaded.mjs':[runtime,'30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8'],
 'ort-wasm-simd-threaded.wasm':[runtime,'71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4'],
 'ort.wasm.min.mjs':[runtime,'6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265'],
 'text_model_quantized.onnx':[weights+'onnx/','73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a'],
 'vision_model_quantized.onnx':[weights+'onnx/','583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299'],
 'merges.txt':[weights,'9fd691f7c8039210e0fced15865466c65820d09b63988b0174bfe25de299051a'],
 'vocab.json':[weights,'5047b556ce86ccaf6aa22b3ffccfc52d391ea4accdab9c2f2407da5b742d4363']
};
async function asset([name,[base,hash]]){
 const p=path.join(cache,name);
 if(!fs.existsSync(p)){
  require('node:child_process').execFileSync('curl',['-fsSL','--retry','3','--max-time','240',base+name,'-o',p]);
 }
 if(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==hash)throw Error('Unexpected digest for '+name);
 if(name.startsWith('ort')||name.startsWith('vision'))fs.copyFileSync(p,path.join(dest,name));
}
async function main(){
 fs.mkdirSync(cache,{recursive:true});fs.mkdirSync(dest,{recursive:true});
 for(const file of Object.entries(files))await asset(file);
 const ort=await import(pathToFileURL(path.join(cache,'ort.wasm.min.mjs')));
 ort.env.wasm.numThreads=1;
 const session=await ort.InferenceSession.create(fs.readFileSync(path.join(cache,'text_model_quantized.onnx')));
 const vocab=JSON.parse(fs.readFileSync(path.join(cache,'vocab.json')));
 // CLIP byte-pair encoding for the fixed lowercase ASCII vocabulary.
 const ranks=new Map(fs.readFileSync(path.join(cache,'merges.txt'),'utf8').trim().split('\n').slice(1).map((pair,i)=>[pair,i]));
 function encode(word){
  if(!/^[a-z]+$/.test(word))throw Error('Unsupported prompt word');
  const parts=[...word];parts[parts.length-1]+='</w>';
  while(parts.length>1){
   let best=Infinity,pair;
   for(let i=1;i<parts.length;i++){
    const key=parts[i-1]+' '+parts[i],rank=ranks.get(key);
    if(rank<best){best=rank;pair=key}
   }
   if(!pair)break;
   for(let i=1;i<parts.length;i++){
    if(parts[i-1]+' '+parts[i]===pair)parts.splice(i-1,2,parts[i-1]+parts[i]);
   }
  }
  return parts.map(x=>BigInt(vocab[x]));
 }
 const scenes=require('../src/scenes.json'),bank=[];
 for(const prompts of scenes){
  const mean=new Float32Array(512);
  for(const phrase of prompts){
   const ids=('a photo of '+phrase).split(' ').flatMap(encode);
   const tokens=BigInt64Array.from([49406n,...ids,49407n]);
   const input_ids=new ort.Tensor('int64',tokens,[1,tokens.length]);
   const v=(await session.run({input_ids})).text_embeds.data,n=Math.hypot(...v);
   v.forEach((x,i)=>mean[i]+=x/n);
  }
  const norm=Math.hypot(...mean);
  bank.push({label:prompts[0],vector:Array.from(mean,x=>Math.round(32767*x/norm))});
 }
 await session.release();
 fs.writeFileSync(path.join(dest,'bank.json'),JSON.stringify(bank));
 for(const name of ['vision-worker.js','VISION.md'])fs.copyFileSync(path.join(root,name.endsWith('js')?'src':'docs',name),path.join(dest,name));
 require('./video-model.cjs')(dest);
 const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
 if(!html.includes("worker-src blob:;")||!html.includes('<body>'))throw Error('Check player CSP');
 fs.writeFileSync(path.join(target,'index.html'),html.replace("worker-src blob:;","worker-src blob: 'self';").replace('<body>','<body data-vision="clip">'));
 console.log('Prepared',target);
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
