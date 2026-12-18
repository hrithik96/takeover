'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
process.chdir(path.resolve(__dirname, '..'));
const read = file => fs.readFileSync(file,'utf8');
const samples = {
  pool:['example','Corner shot'], second:['second','Long shot'], ball:['0011','Table roll'],
  jump:['jump','Power jump'],toss:['e14','Vertical toss'],rebound:['e21','Rebound'], ramp:['0020','Uphill return'], basket:['0014','Basket drop'],
  peg:['blocked','Pendulum'], roll:['movement','Rolling racers'], magnet:['magnet','Magnet']
};
const sources = 'physics environment coach scan grab director cue model detect map balls motion race pendulum gpu matte decode tracks dynamics periodic impact jump photoplay'.split(' ');
sources.push('ramp','analysis','shorttrack','brief','selection','timing','compute','lab','player');
const examples = Object.fromEntries(Object.entries(samples).map(([id,[file,label]])=>
  [id,{label,thumb:fs.readFileSync('examples/thumbs/'+file+'.jpg').toString('base64'),bytes:fs.readFileSync('examples/'+file+'.mp4').toString('base64')}]));
const worker=['tracks','shorttrack','jump','timing'].map(name=>read('src/'+name+'.js')).join('\n;\n')+'\n'+read('src/worker.js');
new (require('node:vm').Script)(worker,{filename:'worker.js'});
const js = 'const workerSource='+JSON.stringify(worker)+';\nconst samples='+JSON.stringify(examples)+';\n'+sources.map(name=>read('src/'+name+'.js')).join('\n;\n');
new (require("node:vm").Script)(js,{filename:"takeover.js"});
if(/<\/script/i.test(js)) throw Error('Unsafe script boundary');
const html = read('src/player.html').replace('/*BUNDLE*/',()=>js);
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',html);
console.log(crypto.createHash('sha256').update(html).digest('hex'),'dist/index.html');
