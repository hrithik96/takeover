// Optional real-world fixtures. The standalone player never runs this script.
'use strict';
const fs=require('node:fs');
const {resolve,join}=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const dir=resolve(process.argv[2]||'physics_samples');
fs.mkdirSync(dir,{recursive:true});
const verify=(bytes,item)=>{
 if(bytes.length!==item.bytes||createHash('sha256').update(bytes).digest('hex')!==item.sha256)
  throw Error('Unexpected contents for '+item.filename);
};
for(const item of require('./development.json').clips.filter(c=>c.split==='dev')){
 const file=join(dir,item.filename);
 if(fs.existsSync(file))verify(fs.readFileSync(file),item);
 else{
  const url=item.source_url+'?generation='+item.gcs_generation;
  const bytes=execFileSync('curl',['-fsSL','--proto','=https','--max-time','120',url],{maxBuffer:item.bytes+1});
  verify(bytes,item);
  fs.writeFileSync(file,bytes,{flag:'wx'});
 }
 console.log('Verified',item.filename);
}
