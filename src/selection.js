// Extend the original frozen selector with a second foreground detector and
// an explicitly lower-confidence fallback. Never relax the full-model gates.
(() => {
  'use strict';
  function selectCandidate(frames,onTracked,candidatesByPass){
    const tracks=candidatesByPass?.tracks??extractTracks(frames);
    const primary=analyseTracks(tracks);
    if(primary)return primary;
    const extra=candidatesByPass?.extra??shortTracks(frames);
    // A measurable path can support replay even if no forecast is reliable.
    onTracked?.(extra[0]?.points);
    const alternate=analyseTracks(extra);
    if(alternate)return alternate;
    const candidates=[];
    for(const {points} of [...extra.slice(0,4),...tracks.slice(0,4)]){
      const model=inferBrief(points);
      if(!model)continue;
      const {error,baseline,radius,kind,start,end}=model;
      const span=Math.max(...points.map(p=>Math.hypot(p.x-points[0].x,p.y-points[0].y)));
      if(radius<3||(kind==='glide'&&points.length<8))continue;
      if(end-start<.12||span<Math.max(10,3*radius))continue;
      if(error>Math.min(8,.8*radius,.12*span))continue;
      if(kind!=='glide'&&error>.8*baseline)continue;
      const score=Math.sqrt(points.length)*Math.log1p(span)/(1+error/radius);
      candidates.push({model,points,radius,score});
    }
    return candidates.sort((a,b)=>b.score-a.score)[0]||null;
  }
  globalThis.selectMotion=(frames,onTracked,prepared)=>{
    const choice=selectCandidate(frames,onTracked,prepared);
    if(choice&&(choice.model.kind!=='glide'||isolatedTranslation(frames,choice)))return choice;
    const orbit=prepared&&'orbit' in prepared?prepared.orbit:detectOrbit(frames);
    if(orbit){
      const model=orbit.model||inferOrbit(orbit.points);
      if(model)return {...orbit,model:{...model,partial:true,brief:true}};
    }
    const falls=prepared?.falls??descentTracks(frames);
    if(falls.length)onTracked?.(falls[0].points);
    for(const {points} of falls.slice(0,2)){
      const model=inferDrop(points);
      if(!model)continue;
      const {radius,error,baseline,parameters}=model;
      if(error>Math.min(10,.55*radius))continue;
      if(parameters.profile==='uniform'){
        if(points.length<10||error>.25*radius)continue;
      }else if(error>.85*baseline)continue;
      return {model:{...model,brief:true},points,radius};
    }
    return null;
  };
})();
