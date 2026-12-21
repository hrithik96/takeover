'use strict';
const {execFileSync}=require('node:child_process');
const {join}=require('node:path');
const run=(file,...args)=>execFileSync(process.execPath,[join(__dirname,'../tests',file+'.cjs'),...args],{stdio:'inherit'});
for(const name of ['phys-tests','env-tests','coach-tests','grab-tests','tracks','impact','periodic','photoplay','dynamics','ramp','jump','analysis','evidence','timing','orbit','descent','drop','shorttrack','brief','athlete','flow','interpolate','field','tether','rephoto','moments','forecast','video-language'])run(name);
