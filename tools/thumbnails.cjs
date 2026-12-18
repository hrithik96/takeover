'use strict';
// Optional refresh. Extract a representative still from each licensed example.
const {execFileSync}=require('node:child_process');
const {mkdirSync}=require('node:fs');
process.chdir(require('node:path').join(__dirname,'../examples'));
mkdirSync('thumbs',{recursive:true});
for(const [name,time] of Object.entries({example:3,second:1.9,blocked:8.4,movement:3,magnet:3,
    '0011':3.25,'0014':3.4,'0020':3.5,jump:1.65,e14:5,e21:3.1,c03:1.65})){
  execFileSync('ffmpeg',['-v','error','-y','-ss',String(time),'-i',name+'.mp4','-frames:v','1',
    '-vf','scale=280:158:force_original_aspect_ratio=increase,crop=280:158','-q:v','3','thumbs/'+name+'.jpg']);
}
