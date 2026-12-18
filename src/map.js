// Local carom registration. Coordinates are pixels in the oriented source
// image and metres from the table centre. Inputs are rail-nose intersections.
// The camera model assumes square pixels, no skew and a centred table.
(() => {
  'use strict';
  const R = .03075, X = 1.42, Y = .71, heightDelta = R - .037;
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1];
  const cross = (a,b) => a[0]*b[1] - a[1]*b[0];
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
  const norm = a => Math.hypot(...a);
  const clamp = (v,limit) => Math.max(-limit,Math.min(limit,v));
  const point = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite);

  // The affine denominator of the unit-square homography is 1 + g*u + h*v.
  function unitSquare(q) {
    const [a,b,c,d] = q, i = sub(b,c), j = sub(d,c);
    const k = sub(sub(a,b),sub(d,c)), det = cross(i,j);
    const g = cross(k,j)/det, h = cross(i,k)/det;
    if (!(Math.min(1+g,1+h,1+g+h)>.1)) return null;
    return [[(1+g)*b[0]-a[0],(1+h)*d[0]-a[0],a[0]],
            [(1+g)*b[1]-a[1],(1+h)*d[1]-a[1],a[1]],[g,h,1]];
  }

  function mapping(H) {
    function project(x,y) {
      const w=H[2][0]*x+H[2][1]*y+H[2][2];
      return [(H[0][0]*x+H[0][1]*y+H[0][2])/w,(H[1][0]*x+H[1][1]*y+H[1][2])/w];
    }
    function unproject(px,py) {
      const a=H[0][0]-px*H[2][0], b=H[0][1]-px*H[2][1], c=px*H[2][2]-H[0][2];
      const d=H[1][0]-py*H[2][0], e=H[1][1]-py*H[2][1], f=py*H[2][2]-H[1][2];
      return [(c*e-b*f)/(a*e-b*d),(a*f-c*d)/(a*e-b*d)];
    }
    // A sphere's silhouette is not a foreshortened disk on the cloth.
    // Approximate its projected radius using the major metric scale of H.
    function radiusAt(x,y) {
      const [u,v]=project(x,y);
      const w=H[2][0]*x+H[2][1]*y+H[2][2];
      const a=H[0][0]-u*H[2][0], b=H[0][1]-u*H[2][1];
      const c=H[1][0]-v*H[2][0], d=H[1][1]-v*H[2][1];
      return R*(Math.hypot(a+d,b-c)+Math.hypot(a-d,b+c))*.5/Math.abs(w);
    }
    return {project,unproject,radiusAt};
  }

  function candidate(unit,depth,balls) {
    // For a table receding along its long axis, +x points away from the
    // camera, +y to the viewer's left. Otherwise +x right, +y toward the top.
    const H=unit.map(([u,v,c])=>[
      (depth?-v:u)/(2*X), (depth?-u:-v)/(2*Y), c+.5*(u+v)
    ]);
    const scale=H[2][2];
    for(const row of H) for(let i=0;i<3;i++) row[i]/=scale;
    const m=mapping(H);
    const error=balls.map(([u,v,r])=>Math.log(m.radiusAt(...m.unproject(u,v))/r));
    const loss=error.reduce((s,e)=>s+e*e,0)/3;
    return {H,loss,orientation:depth?'depth':'width'};
  }

  // Recover an approximate focal length by fitting equal-length,
  // perpendicular camera rotation columns K^-1 H[:,0:2]. A fronto-parallel
  // view does not constrain focal length; skip its unobservable height shift.
  function adjustHeight(H,cx,cy) {
    const i=H[2][0],j=H[2][1];
    const a=[H[0][0]-cx*i,H[1][0]-cy*i], b=[H[0][1]-cx*j,H[1][1]-cy*j];
    const d=i*i-j*j, s=2*i*j;
    const den=d*d+s*s;
    if (den < 1e-11) return;
    const f2=-(d*(dot(a,a)-dot(b,b))+s*2*dot(a,b))/den;
    if (!Number.isFinite(f2)||f2<=0) return;
    const f=Math.sqrt(f2), A=[a[0]/f,a[1]/f,i], B=[b[0]/f,b[1]/f,j];
    const n=[A[1]*j-i*B[1],i*B[0]-A[0]*j,cross(A,B)];
    const l=norm(n);
    if (!(l>1e-10 && n[2]<0)) return;
    const k=heightDelta*.5*(norm(A)+norm(B))/l;
    H[0][2]+=k*(f*n[0]+cx*n[2]);
    H[1][2]+=k*(f*n[1]+cy*n[2]);
    H[2][2]+=k*n[2];
  }

  globalThis.registerTable = function registerTable(scene) {
    const q=scene?.quad,balls=scene?.balls;
    if(!Array.isArray(q)||q.length!==4||!q.every(point)||
       !Array.isArray(balls)||balls.length!==3||
       !balls.every(b=>Array.isArray(b)&&b.length===3&&b.every(Number.isFinite)&&b[2]>0)) return null;
    for(let i=0;i<4;i++){
      const a=sub(q[(i+1)%4],q[i]),b=sub(q[(i+2)%4],q[(i+1)%4]);
      if(!(cross(a,b)>.065*norm(a)*norm(b)))return null;
    }
    const unit=unitSquare(q);
    if(!unit)return null;
    const [best,other]=[candidate(unit,false,balls),candidate(unit,true,balls)].sort((a,b)=>a.loss-b.loss);
    if(!Number.isFinite(best.loss)||best.loss>.30**2||!(other.loss-best.loss>.025)) return null;
    const cx=q.reduce((s,p)=>s+p[0]/4,0),cy=q.reduce((s,p)=>s+p[1]/4,0);
    adjustHeight(best.H,cx,cy);
    const m=mapping(best.H),layout=[];
    let adjusted=false;
    for(const [u,v,r] of balls) {
      const xy=m.unproject(u,v);
      if(!point(xy))return null;
      const center=[clamp(xy[0],X-R),clamp(xy[1],Y-R)];
      const pixels=m.project(...center), rr=m.radiusAt(...center);
      if(!point(pixels)||!Number.isFinite(rr)||rr/r<.67||rr/r>1.45||
         norm(sub(pixels,[u,v]))>=.22*(2*r))return null;
      if(center[0]!==xy[0]||center[1]!==xy[1])adjusted=true;
      if(layout.some(prev=>norm(sub(center,prev))<2*R-1e-12))return null;
      layout.push(center);
    }
    return {...m,layout,orientation:best.orientation,adjusted};
  };
})();
