// Moving-pivot rigid pendulum. Image coordinates increase right and down.
(()=>{
 'use strict';
 // Smooth tracking jitter once while preserving constant-velocity motion,
 // then solve the natural cubic spline for acceleration at each knot.
 function axis(path,key,h){
  const n=path.length,p=path.map((v,i)=>{
   if(!i||i===n-1)return v[key];
   const u=h[i-1]/(h[i-1]+h[i]);
   return .5*(v[key]+(1-u)*path[i-1][key]+u*path[i+1][key]);
  });
  const a=new Float64Array(n),upper=new Float64Array(n);
  for(let i=1;i<n-1;i++){
   const l=h[i-1],r=h[i],d=2*(l+r)-l*upper[i-1];
   upper[i]=r/d;
   a[i]=(6*((p[i+1]-p[i])/r-(p[i]-p[i-1])/l)-l*a[i-1])/d;
  }
  for(let i=n-2;i>0;i--)a[i]-=upper[i]*a[i+1];
  return (i,u)=>{
   const v=1-u;
   return [v*p[i]+u*p[i+1]+h[i]*h[i]/6*((v*v*v-v)*a[i]+(u*u*u-u)*a[i+1]),v*a[i]+u*a[i+1]];
  };
 }
 globalThis.solveTether=function(path,length,angle=0,damping=.46){
  if(!Array.isArray(path)||path.length<3||!(length>0)||!(damping>=0)||
     ![length,angle,damping].every(Number.isFinite)||path.some((p,i)=>!p||![p.t,p.x,p.y].every(Number.isFinite)||
        (i&&(!(p.t>path[i-1].t)||p.t-path[i-1].t>1))))return [];
  const h=path.slice(1).map((p,i)=>p.t-path[i].t),x=axis(path,'x',h),y=axis(path,'y',h);
  // A half-metre virtual rod sets the scale. No real scene calibration.
  const g=9.81/.5,states=[];
  let omega=0;
  function record(t,px,py){
   states.push({t,px,py,x:px+length*Math.sin(angle),y:py+length*Math.cos(angle),angle,omega});
  }
  record(path[0].t,path[0].x,path[0].y);
  for(let i=0;i<h.length;i++){
   const n=Math.ceil(h[i]*240),dt=h[i]/n;
   function accel(u,theta,w){
    return -(g-y(i,u)[1]/length)*Math.sin(theta)-x(i,u)[1]/length*Math.cos(theta)-damping*w;
   }
   for(let j=0;j<n;j++){
    const mid=(j+.5)/n,end=(j+1)/n;
    const k1=accel(j/n,angle,omega),w2=omega+dt*k1/2;
    const k2=accel(mid,angle+dt*omega/2,w2),w3=omega+dt*k2/2;
    const k3=accel(mid,angle+dt*w2/2,w3),w4=omega+dt*k3;
    const k4=accel(end,angle+dt*w3,w4);
    angle+=dt*(omega+2*w2+2*w3+w4)/6;
    omega+=dt*(k1+2*k2+2*k3+k4)/6;
    record(j===n-1?path[i+1].t:path[i].t+end*h[i],x(i,end)[0],y(i,end)[0]);
   }
  }
  return states;
 };
})();
