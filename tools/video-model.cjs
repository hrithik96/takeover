'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base='https://huggingface.co/HuggingFaceTB/SmolVLM2-256M-Video-Instruct/resolve/9cda5c165b28c68a52e9bb542d2b89f0f6963709/';
module.exports=function prepareVideoModel(dist){
const files={
 'onnx/vision_encoder_q4.onnx':'253d225bf96b6203118d16e57bb2890c2dc542dd989d484cb9541dc4d4ae719b',
 'onnx/embed_tokens_int8.onnx':'e2cdc3690af5719c7463254f96c3b665a9e24add2a1fa6f594347d67a422710a',
 'onnx/decoder_model_merged_q4.onnx':'ce4021b8e2242cbd4caac06b259e1b15e085c6a4b900af40f1e0abec7a6c6df2',
 'tokenizer.json':'5ece781dc8d2b2f3e2f289ca0ae50b17cfc27dd27bfe7971bb8241e0b964331a'
};
for(const [name,digest] of Object.entries(files)){
 const cached=path.resolve(process.env.SMOL_CACHE||path.join(__dirname,'../dist/video-cache'),name);
 fs.mkdirSync(path.dirname(cached),{recursive:true});
 if(!fs.existsSync(cached))require('node:child_process').execFileSync('curl',['-fsSL','--retry','3','--max-time','240',base+name,'-o',cached]);
 if(crypto.createHash('sha256').update(fs.readFileSync(cached)).digest('hex')!==digest)throw Error('Digest mismatch '+name);
 const out=path.join(dist,name);
 fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.copyFileSync(cached,out);
}
fs.writeFileSync(path.join(dist,'smol-files.mjs'),'export const files='+JSON.stringify(files)+';');
for(const name of ['smol-worker.js','video-language.js']){
 fs.copyFileSync(path.join(__dirname,'../src',name),path.join(dist,name));
}
};
