'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
process.chdir(path.resolve(__dirname, '..'));
const read = file => fs.readFileSync(file,'utf8');
const samples = {
  pool:['example','Corner shot'], second:['second','Long shot'], ball:['0011','Table roll'],
  jump:['jump','Power jump'],toss:['e14','Vertical toss'],rebound:['e21','Rebound'], ramp:['0020','Uphill return'], basket:['0014','Basket drop'],
  peg:['blocked','Pendulum'], roll:['movement','Rolling racers'], magnet:['magnet','Magnet'],wheel:['c03','Turntable']
};
const sources = 'physics environment coach scan grab director cue model detect map balls motion race pendulum gpu matte decode tracks dynamics periodic impact jump photoplay'.split(' ');
sources.push('ramp','analysis','shorttrack','brief','evidence','orbit','descent','drop','selection','timing','compute','lab','player');
const examples = Object.fromEntries(Object.entries(samples).map(([id,[file,label]])=>
  [id,{label,thumb:fs.readFileSync('examples/thumbs/'+file+'.jpg').toString('base64'),bytes:fs.readFileSync('examples/'+file+'.mp4').toString('base64')}]));
for(const dir of ['gallery','outdoors']){

 for(const p of JSON.parse(read(dir+'/manifest.json'))){
  if(!/^[a-z][a-z0-9_-]+$/.test(p.id)||p.id in examples||!p.page||[p.page,p.licenseUrl].some(x=>x&&new URL(x).protocol!=='https:'))throw Error('Invalid clip '+p.id);
  const bytes=fs.readFileSync(dir+'/'+p.id+'.mp4');
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==p.sha256)throw Error('Media changed '+p.id);
  examples[p.id]={...p,thumb:fs.readFileSync(dir+'/'+p.id+'.jpg').toString('base64'),bytes:bytes.toString('base64')};
 }
}
const modules=['flow','rephoto','bridge','athlete','interpolate','field','tether','moments','scenequestions','challenge','forecast','forecastui','probe'];
sources.splice(-1,0,...modules);
const inline=['vision','window','export','jumpui','pointui','slowui','fieldui','tetherui','reactionui'].map(n=>read('src/'+n+'.js')).join('\n;\n');
const worker=['tracks','shorttrack','jump','timing','orbit','descent'].map(name=>read('src/'+name+'.js')).join('\n;\n')+'\n'+read('src/worker.js');
new (require('node:vm').Script)(worker,{filename:'worker.js'});
const js = 'const catalog='+read('src/catalog.json')+';\nconst workerSource='+JSON.stringify(worker)+';\nconst samples='+JSON.stringify(examples)+';\n'+sources.map(name=>read('src/'+name+'.js').replace('/*LIBRARY*/',()=>read('src/library.js')).replace('/*TOOLS*/',()=>inline)).join('\n;\n');
new (require("node:vm").Script)(js,{filename:"takeover.js"});
if(/<\/script/i.test(js)) throw Error('Unsafe script boundary');
const html = require('./integrity.cjs')(read('src/player.html').replace('/*STYLE*/',()=>read('src/studio.css')+'\n'+read('src/challenge.css')).replace('/*BUNDLE*/',()=>js));
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',html);
console.log(crypto.createHash('sha256').update(html).digest('hex'),'dist/index.html');
