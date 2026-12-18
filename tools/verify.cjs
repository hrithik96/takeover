'use strict';
const fs=require('node:fs');
const {join,resolve,dirname}=require('node:path');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
process.chdir(join(__dirname,'..'));
const hash=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const read=f=>fs.readFileSync(f,'utf8');
const media=read('docs/MEDIA.md');
for(const file of fs.readdirSync('examples').filter(x=>x.endsWith('.mp4'))){
 assert.ok(media.includes(hash('examples/'+file)+'  examples/'+file),file+' hash');
}
if(process.argv.includes('--snapshot')){
 for(const line of read('studio.sha256').trim().split('\n')){
  const [expected,file]=line.split('  ');
  assert.equal(hash(file),expected,file+' differs from the evaluated snapshot');
 }
}
const bundle=hash('dist/index.html');
execFileSync(process.execPath,['tools/build.cjs']);
assert.equal(hash('dist/index.html'),bundle);
function walk(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  if(['.git','node_modules','dist','physics_samples','clips'].includes(entry.name))continue;
  const file=join(dir,entry.name);
  if(entry.isDirectory()){walk(file);continue}
  if(!file.endsWith('.md'))continue;
  for(const [,url] of read(file).matchAll(/\]\(([^)]+)\)/g)){
   if(/^(https?:|#)/.test(url))continue;
   assert.ok(fs.existsSync(resolve(dirname(file),url.split('#')[0])),file+' broken link '+url);
  }
 }
}
walk('.');
console.log('Verified video hashes, local documentation links and deterministic build',bundle);
if(process.argv.includes('--snapshot')){
 const json=f=>JSON.parse(read(f));
 const variants=json('docs/robustness.json');
 assert.equal(variants.html,bundle);
 assert.equal(variants.results.length,12);
 for(const key of Object.keys(variants.transforms)){
  const same=variants.results.filter(({cases})=>cases[key].action===cases.source.action);
  assert.equal(variants.retained[key],same.length,'Re-encoding count for '+key);
 }
 const library=Object.values(json('docs/library-results.json'));
 assert.equal(library.length,41);
 assert.ok(library.every(item=>item.credits&&item.duration>0&&item.primary));
 for(const suite of ['benchmark','confirmation','replication']){
  const app=json(suite+'/studio-browser.json'),cli=json(suite+'/final.json');
  const refs=json(suite+'/labels.json').cases;
  const ids=refs.map(x=>x.id);
  assert.equal(app.html,bundle);
  assert.equal(app.harness,hash('tools/browser-eval.cjs'));
  assert.equal(cli.scorerSha256,hash('tools/evaluate-current.cjs'));
  assert.equal(cli.labelsSha256,hash(suite+'/labels.json'));
  assert.equal(cli.manifestSha256,hash(suite+'/manifest.json'));
  for(const [id,digest] of Object.entries(cli.sources))assert.equal(digest,hash('src/'+id+'.js'));
  for(const report of [app,cli]){
   assert.deepEqual(report.results.map(x=>x.id),ids);
   const marks=report.results.flatMap(x=>x.marks||[]);
   assert.equal(report.raw.marks,marks.length);
   assert.equal(report.raw.compared,marks.filter(x=>Number.isFinite(x.rawPx)).length);
   assert.equal(report.forecast.marks,marks.filter(x=>x.future).length);
   assert.equal(report.results.filter(x=>x.localized).length,report.localized??report.localizedPositives);
  }
  assert.equal(app.results.filter(x=>x.replayLocalized&&x.group==='positive').length,app.replayLocalized);
  console.log(suite,'verified',ids.length,'cases');
 }
}
