'use strict';
// Rebuild the initial confirmation run without writing into the current tree.
const {mkdirSync,copyFileSync,existsSync,mkdtempSync,readFileSync,readdirSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {resolve,join,basename,dirname}=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=resolve(__dirname,'..');
const dir=mkdtempSync(join(tmpdir(),'takeover-snapshot-'));
const read=name=>readFileSync(join(root,name),'utf8');
const original=read('confirmation/freeze.sha256').trim().split('\n').map(s=>s.split('  '));
function copy(file){
 const prior=join(root,'docs/history',basename(file));
 mkdirSync(dirname(join(dir,file)),{recursive:true});
 copyFileSync(existsSync(prior)?prior:join(root,file),join(dir,file));
}
for(const [,file] of original)if(file!=='dist/index.html')copy(file);
for(const folder of ['examples','examples/thumbs','benchmark','confirmation']){
 for(const file of readdirSync(join(root,folder)))if(/\.(jpg|mp4|json)$/.test(file))copy(join(folder,file));
}
copy('package.json');
execFileSync(process.execPath,['tools/build.cjs'],{cwd:dir});
for(const [digest,file] of original){
 if(createHash('sha256').update(readFileSync(join(dir,file))).digest('hex')!==digest)
  throw Error('Historical file mismatch '+file);
}
console.log('Verified confirmation snapshot in',dir);
