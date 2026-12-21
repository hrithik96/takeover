// Fixed English prompt only. Frame labels describe sequence order in the
// model's two-second template. Scores always use source sample times.
// Shapes and special token IDs are specific to the pinned SmolVLM2 revision.
export function tokens(tokenizer){
 const vocab=tokenizer.model.vocab,merges=new Map(tokenizer.model.merges.map((pair,i)=>[pair.join(' '),i]));
 const tokenByID=Object.fromEntries(Object.entries(vocab).map(([s,id])=>[id,s]));
 function wordTokens(token){
  const parts=[...token.replaceAll(' ','Ġ').replaceAll('\n','Ċ')];
  while(parts.length>1){
   let rank=Infinity,best;
   for(let i=1;i<parts.length;i++){
    const pair=parts[i-1]+' '+parts[i],v=merges.get(pair);
    if(v<rank){best=pair;rank=v}
   }
   if(!best)break;
   for(let i=1;i<parts.length;i++)if(parts[i-1]+' '+parts[i]===best)parts.splice(i-1,2,parts[i-1]+parts[i]);
  }
  return parts.map(s=>vocab[s]);
 }
 const encode=s=>s.match(/ ?[a-zA-Z]+| ?[^\sA-Za-z0-9]+|[0-9]|\s+/g).flatMap(wordTokens);
 return {encode,decode:id=>(tokenByID[id]||'').replaceAll('Ġ',' ').replaceAll('Ċ','\n')}
}
export async function generate(ort,sessions,tokenizer,frames,prompt,maxTokens=40){
 const [vision,embed,decoder]=sessions;
 const {Tensor}=ort;
 const i64=ids=>new Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]);
 const {encode,decode}=tokenizer;
 let ids=[1,...encode('User: You are provided the following series of three frames from a 0:00:02 [H:MM:SS] video.\n')];
 const tags=[];
 for(const f of frames){
  ids.push(...encode('\nFrame from 00:0'+tags.length+':'),49189,49152);tags.push(ids.length);
  ids.push(...Array(64).fill(49190),49189);
 }
 ids.push(...encode('\n\n'+prompt),49279,...encode('\nAssistant:'));
 const features=[];
 for(const pixels of frames){
  const size=512*512,norm=new Float32Array(size*3);
  for(let i=0;i<size;i++)for(let c=0;c<3;c++)norm[c*size+i]=pixels[3*i+c]/127.5-1;
  const pixel_values=new Tensor('float32',norm,[1,1,3,512,512]);
  const pixel_attention_mask=new Tensor('bool',new Uint8Array(size).fill(1),[1,1,512,512]);
  const {image_features}=await vision.run({pixel_values,pixel_attention_mask});
  features.push(image_features.data);
 }
 const past={};
 for(const key of decoder.inputNames.slice(3))past[key]=new Tensor('float32',new Float32Array(0),[1,3,0,64]);
 let total=0,text='';
 for(let j=0;j<maxTokens;j++){
  const {inputs_embeds}=await embed.run({input_ids:i64(ids)});
  if(j===0)features.forEach((vec,i)=>inputs_embeds.data.set(vec,tags[i]*576));
  const position_ids=i64(ids.map((_,i)=>total+i));
  total+=ids.length;
  const attention_mask=i64(Array(total).fill(1));
  const out=await decoder.run({inputs_embeds,attention_mask,position_ids,...past});
  for(const key in past)past[key]=out[key.replace('past_key_values','present')];
  const scores=out.logits.data.subarray(-49280);
  let next=0;
  for(let k=1;k<scores.length;k++)if(scores[k]>scores[next])next=k;
  if([0,2,49279].includes(next))break;
  text+=decode(next);ids=[next];
  if(/[.!?]\s*$/.test(text))break;
 }
 return text.trim()
}

// A caption can invent steam from the presence of a kettle. Reject a plume
// interpretation if the change consists almost entirely of coloured edges.
// Smooth brightness change also occurs in shadows, so it cannot establish smoke.
export function supportsCaption(text,frames){
 if(!/\b(?:smoke|mist|vapou?r|fog|steam|dust|cloud|plume)\b/i.test(text))return true;
 if(!Array.isArray(frames)||frames.length!==3)return false;
 const {width:w,height:h}=frames[0],stride=w*4;
 if(w<8||h<8||frames.some(f=>f.width!==w||f.height!==h||f.data.length!==stride*h))return false;
 const neighbours=[-4,4,-stride,stride];
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1].data,b=frames[i].data;
  let active=0,soft=0;
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const j=y*stride+x*4;
   const r=b[j]-a[j],g=b[j+1]-a[j+1],blue=b[j+2]-a[j+2];
   const change=Math.abs(r+g+blue)/3;
   if(change<15)continue;
   active++;
   if(Math.max(r,g,blue)-Math.min(r,g,blue)>change*.5+6)continue;
   if(neighbours.every(d=>Math.abs((b[j+d+1]-a[j+d+1])-g)<=change*.5+5))soft++;
  }
  if(active>.4*w*h||soft<Math.max(12,active/16))return false;
 }
 return true;
}
