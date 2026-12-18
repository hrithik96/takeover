(() => {
  'use strict';
  const titles={
    roll:'How much less push would it take?',glide:'Where should it finish?',
    reflection:'Redirect the rebound',flight:'Change the flight path',bounce:'Redirect the bounce',
    ramp:'How far will it climb?',impact:'Change the collision',
    descent:'Change the descent',rotation:'Change the rotation rate',swing:'Change the swing length',oscillation:'Change the tempo'
  };
  const colors=['#9dece6','#ffda79'];
  const signed=n=>(n>0?'+':'')+n;
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  globalThis.motionEngine=(still,{model:m,points,radius},w,h,photo)=>{
    const {kind,start,end,period}=m, duration=end-start;
    const sx=still.width/w,sy=still.height/h;
    const unit=Math.max(w,h)/320;
    const scale=photo?Math.min(still.width,1152,Math.floor(900*still.width/still.height))/w:1;
    // The refined center corrects a consistent offset caused by a moving shadow.
    const median=arr=>arr.sort((a,b)=>a-b)[arr.length>>1];
    const offset=key=>photo?median(photo.points.map(p=>p[key]/scale-points.find(q=>q.t===p.t)[key])):0;
    const dx=offset('x'),dy=offset('y');
    const adjusted=p=>({x:p.x+dx,y:p.y+dy});
    const home=adjusted(m.forecast(end,{speed:.8}));
    const descent=kind==='descent',rebound=m.parameters?.profile==='reversal';
    const drop=m.parameters?.release||(descent&&m.parameters.gravity>0);
    const initial=(descent||drop)?[still.width*.5,still.height*.25]:period?[.3*still.width,.5*still.height]:[home.x*sx,home.y*sy];
    function change(x,y){
      if(rebound){
        const restitution=clamp(y/still.height,0,1);
        return {options:{restitution},text:'Rebound speed · '+Math.round(restitution*100)+'% of impact speed'};
      }
      if(descent&&!drop){
        const speed=clamp(.5+y/still.height,.5,1.5);
        return {options:{speed},text:'Starting speed '+signed(Math.round((speed-1)*100))+'%'};
      }
      if(drop){
        const gravityScale=clamp(.5+y/still.height,.5,1.5);
        return {options:{gravityScale},text:'Downward acceleration '+signed(Math.round((gravityScale-1)*100))+'%'};
      }
      if(period){
        const ratio=clamp(.5+x/still.width,.5,1.5);
        const swing=kind==='swing';
        return {options:swing?{length:ratio}:{speed:ratio},
          text:(swing?'Length ':'Rate ')+signed(Math.round((ratio-1)*100))+(m.partial?'% · Estimated period ':'% · Period ')+
            (period*(swing?Math.sqrt(ratio):1/ratio)).toFixed(2)+' s'};
      }
      const target={x:x/sx-dx,y:y/sy-dy};
      const {options,point,miss}=solveTarget(kind==='reflection'?{...m,kind:'bounce'}:m,target);
      const angle=Math.round(options.angle*1800/Math.PI)/10;
      const speed=Math.round(100*(options.speed-1));
      const text='Start speed '+signed(speed)+'%'+(angle?' · '+signed(angle)+'°':'')+
        (miss>radius?' · Closest path, '+Math.round(miss)+' px away':'');
      return {options,point,target,miss,text};
    }
    function stroke(c,path,color,dashed=false){
      c.beginPath();
      path.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));
      c.setLineDash(dashed?[3*unit,2*unit]:[]);
      c.lineWidth=1.15*unit;c.strokeStyle=color;c.stroke();c.setLineDash([]);
    }
    function ring(c,p,r,color){
      c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=1.2*unit;c.stroke();
    }
    let paths=false;
    function render(c,config,t,preview){
      const time=start+Math.min(duration,t);
      const pose=adjusted(m.forecast(time,config.options));
      c.save();c.scale(sx,sy);
      if(photo){
        c.save();c.scale(1/scale,1/scale);photo.draw(c,time,{x:pose.x*scale,y:pose.y*scale});c.restore();
      }else c.drawImage(still,0,0,w,h);
      if(photo&&!preview&&!paths){c.restore();return}
      c.shadowColor='#000b';c.shadowBlur=2*unit*sx;
      const trail=fn=>Array.from({length:101},(_,i)=>fn(start+duration*i/100,config.options));
      stroke(c,points.map(adjusted),colors[0],true);
      const predicted=trail(m.forecast).map(adjusted);
      stroke(c,predicted,colors[1]);
      if(m.forecastOther){
        stroke(c,m.other,colors[0],true);
        stroke(c,trail(m.forecastOther),colors[1]);
        ring(c,m.forecastOther(time,config.options),radius,colors[1]);
      }
      if(!photo)ring(c,pose,Math.max(radius,3*unit),colors[1]);
      if(preview||!photo)ring(c,predicted.at(-1),3.4*unit,colors[1]);
      if(preview&&config.miss>radius){
        const p=adjusted(config.target);
        stroke(c,[p,predicted.at(-1)],'#fffa',true);ring(c,p,2.5*unit,'white');
      }
      c.restore();
    }
    const metric=m.partial?'Partial turn · Full period uncertain':period?'Period '+period.toFixed(2)+' s':kind==='ramp'?'Turns at '+m.turnTime.toFixed(2)+' s':
      kind==='bounce'||kind==='reflection'||kind==='impact'?'Contact at '+m.impactTime.toFixed(2)+' s':
      'Tracking '+duration.toFixed(2)+' s';
    return {
      get paths(){return paths},set paths(on){paths=!!on},initial,photo:!!photo,title:rebound?'Change the rebound':drop?'Change the downward acceleration':titles[kind],
      summary:(m.brief?'Exploratory fit · ':'')+metric+' · '+points.length+' observations. '+(photo?'Move the object in the scene.':'See a projected path over a still frame.'),
      label:rebound?'Drag up for less rebound or down for more. Release to play.':descent&&!drop?'Drag up for a slower descent or down for a faster one. Release to play.':drop?'Drag up to reduce downward acceleration or down to increase it. Release to play.':period?'Drag left or right to adjust, then release.':'Drag the gold endpoint and release. The dashed line shows the recorded path.',
      release(){photo?.release()},
      aim(c,x,y){
        const config=change(x,y);
        render(c,config,0,true);
        document.getElementById('title').textContent=config.text;
      },
      simulate(x,y){
        const config=change(x,y);
        return {duration,result:config.text,options:config.options,draw(c,t){render(c,config,t,false)}};
      }
    };
  };
})();
