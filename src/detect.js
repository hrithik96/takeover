// Local, geometry-only blue-cloth carom detector. No preset or file information.
globalThis.detectCarom = function detectCarom({width:w,height:h,data:raw}){
 const n=w*h; if(w<160||h<80||raw.length!==4*n)return null;
 const m=new Uint8Array(n),q=new Int32Array(n);
 for(let i=0,j=0;i<n;i++,j+=4){
   const r=raw[j],g=raw[j+1],b=raw[j+2];
   m[i]=b>80&&b>r+49&&b>g+28&&g>r+23?1:0;
 }
 function flood(i,tag){
  let end=1;q[0]=i;m[i]=tag;
  for(let k=0;k<end;k++){
    let a=q[k];
    if(m[a-w]===1){m[a-w]=tag;q[end++]=a-w}
    if(m[a+w]===1){m[a+w]=tag;q[end++]=a+w}
    if(m[a-1]===1&&a%w){m[a-1]=tag;q[end++]=a-1}
    if(m[a+1]===1&&(a+1)%w){m[a+1]=tag;q[end++]=a+1}
  }
  return end;
 }
 let best=0,seed=-1;
 for(let i=0;i<n;i++)if(m[i]===1){
   const count=flood(i,2);
   if(count>best){seed=i;best=count}
 }
 if(best<n*.045||best>n*.92)return null;
 for(let i=0;i<n;i++)m[i]=m[i]===2?1:0;
 flood(seed,3);
 const left=new Int32Array(h).fill(w),right=new Int32Array(h),top=new Int32Array(w).fill(h),bot=new Int32Array(w);
 let xmin=w,xmax=0,ymin=h,ymax=0;
 for(let k=0;k<best;k++){
   const i=q[k],x=i%w,y=(i/w)|0;
   if(x<left[y])left[y]=x;if(x>right[y])right[y]=x;
   if(y<top[x])top[x]=y;if(y>bot[x])bot[x]=y;
   xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
 }
 const W=xmax-xmin,H=ymax-ymin;
 if(W<140||H<65||W/H<.68||W/H>4.6||best<W*H*.51)return null;
 // Seek inner cushion intensity drops on three sides; front edge is occluded by nose.
 function line(lo,hi,edge,move,isX,flip=false){
  let pts=[];
  const by=move*(isX?1:w);
  const luma=i=>raw[i*4+1]+raw[i*4+2]*.58;
  const d=Math.max(1,Math.round(W*.002));
  for(let i=Math.ceil(lo);i<hi;i++){
    let j=edge[i],offset=0,s=-Infinity;
    if(!flip){
     let a=isX?i*w+j:j*w+i;
     for(let k=Math.max(d,Math.round(W*(isX?.017:.004)));k<W*(isX?.052:.031);k++){
       const z=a+by*k,drop=luma(z-by*d)-luma(z+by*d);
       if(drop>s){s=drop;offset=k}
     }
     if(s<12)continue;
    }else offset=W*.0082;
    pts.push([i,j+offset*move]);
  }
  for(let iter=0;iter<4;iter++){
    const count=pts.length;if(count<9)return null;
    let xx=0,xy=0,x=0,y=0;
    for(const [a,b] of pts){xx+=a*a;xy+=a*b;x+=a;y+=b}
    const slope=(count*xy-x*y)/(count*xx-x*x),base=(y-x*slope)/count;
    if(iter===3)return [base,slope];
    pts=pts.filter(([u,v])=>Math.abs(v-base-slope*u)<Math.max(1.8,W*[.03,.009,.004][iter]));
  }
 }
 const L=line(ymin+H*.12,ymax-H*.09,left,1,true),R=line(ymin+H*.12,ymax-H*.09,right,-1,true),
 T=line(xmin+W*.24,xmax-W*.24,top,1,false),B=line(xmin+W*.24,xmax-W*.24,bot,-1,false,true);
 if(!L||!R||!T||!B)return null;
 const at=(l,x)=>l[0]+x*l[1],corner=(a,b)=>{let y=(b[0]+b[1]*a[0])/(1-a[1]*b[1]);return [at(a,y),y]};
 const quad=[corner(L,T),corner(R,T),corner(R,B),corner(L,B)];
 if(quad.some(([x,y])=>!(x>1&&y>1&&x<w-2&&y<h-2)))return null;
 const widthAt=y=>at(R,y)-at(L,y);
 if(widthAt(ymin)<.43*W||widthAt(ymax)<.54*W)return null;
 m.fill(0);
 for(let y=ymin;y<ymax;y++)for(let x=Math.ceil(at(L,y));x<at(R,y);x++){
   if(y<at(T,x)||y>at(B,x))continue;
   const i=y*w+x,k=4*i,r=raw[k],g=raw[k+1],b=raw[k+2];
   if((r>73&&r+13>g&&r>b+32)||(g>75&&r>68&&r>b+8&&g>b+7))m[i]=1;
 }
 const candidates=[[],[],[]];
 for(let i=ymin*w;i<(ymax+1)*w;i++)if(m[i]===1){
   let count=flood(i,2);if(count<6)continue;
   let l=w,r=0,t=h,b=0,nRed=0,nGold=0,nWhite=0;
   for(let j=0;j<count;j++){
    const a=q[j],x=a%w,y=(a/w)|0,k=a*4,rr=raw[k],gg=raw[k+1],bb=raw[k+2];
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    if(rr>gg*1.6&&bb>gg*.67-8)nRed++;
    if(rr>gg+17&&gg>bb*1.65)nGold++;
    if(rr-gg<18&&bb>55)nWhite++;
   }
   const cx=(l+r)*.5,exp=widthAt((t+b)*.5)*.0615/1.42,dx=r-l+1,dy=b-t+1;
   if(dx<exp*.52||dx>exp*1.53||dy<exp*.36||dy>exp*1.4||count<exp*exp*.19||count<dx*dy*.35)continue;
   let id=nRed>count*.38?2:nWhite>nGold?1:0;
   let rad=.5*(.65*exp+.35*dx),cy=t+rad*.915; // warm threshold omits the desaturated upper rim
   const quality=[nGold,nWhite,nRed][id]/count-Math.abs(dx/exp-1)*.6-Math.abs(dy/exp-.85)*.23;
   candidates[id].push({ball:[cx,cy,rad],quality});
 }
 if(candidates.some(a=>!a.length))return null;
 const balls=candidates.map(a=>a.sort((x,y)=>y.quality-x.quality)[0].ball);
 return {quad,balls};
};
