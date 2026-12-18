// Two-frame interpolation. All motion is estimated from the supplied pixels.
(() => {
  'use strict';
  const step=4;

  function pyramid(rgba,w,h) {
    let y=new Uint8Array(w*h);
    for(let i=0;i<y.length;i++) {
      const j=i*4;
      y[i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;
    }
    const levels=[{y,w,h}];
    while(levels.length<3 && Math.min(w,h)>=32) {
      const nw=w>>1, nh=h>>1, out=new Uint8Array(nw*nh);
      for(let r=0;r<nh;r++) for(let x=0;x<nw;x++) {
        const i=r*2*w+2*x;
        out[r*nw+x]=(y[i]+y[i+1]+y[i+w]+y[i+w+1]+2)>>2;
      }
      y=out; w=nw; h=nh;
      levels.push({y,w,h});
    }
    return levels;
  }

  // Grid of overlapping 8 x 8 blocks. Propagate several candidates from the
  // coarser level so a small moving object can retain motion near a boundary.
  function flow(A,B) {
    let parent;
    for(let level=A.length-1;level>=0;level--) {
      const {y:a,w,h}=A[level], b=B[level].y;
      const cols=Math.ceil(w/step)-1, rows=Math.ceil(h/step)-1;
      const dx=new Int16Array(cols*rows),dy=new Int16Array(cols*rows);
      const cost=new Float32Array(cols*rows);
      let x,y,best,bx,by;
      function test(u,v) {
        if(x+u<0 || x+u>w-8 || y+v<0 || y+v>h-8) return;
        const offset=u+v*w;
        let sum=5*(Math.abs(u)+Math.abs(v));
        for(let j=y*w+x,end=j+w*8;j<end;j+=w) {
          for(let i=j;i<j+8;i++) sum+=Math.abs(a[i]-b[i+offset]);
          if(sum>=best) return;
        }
        best=sum; bx=u; by=v;
      }
      for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
        x=Math.min(c*step,w-8); y=Math.min(r*step,h-8);
        const k=r*cols+c;
        best=Infinity;
        test(0,0);
        if(best>100) {
          if(parent) {
            for(let j=Math.max(0,(r-1)>>1);j<=Math.min((r>>1)+1,parent.rows-1);j++) {
              for(let i=Math.max(0,(c-1)>>1);i<=Math.min((c>>1)+1,parent.cols-1);i++) {
                const p=j*parent.cols+i;
                test(2*parent.dx[p],2*parent.dy[p]);
              }
            }
            if(c) test(dx[k-1],dy[k-1]);
            if(r) test(dx[k-cols],dy[k-cols]);
          } else {
            for(let j=-10;j<=10;j+=2) for(let i=-10;i<=10;i+=2) test(i,j);
          }
          const u=bx,v=by;
          for(let j=v-1;j<=v+1;j++) for(let i=u-1;i<=u+1;i++) test(i,j);
        }
        dx[k]=bx; dy[k]=by; cost[k]=best/64;
      }
      parent={dx,dy,cost,cols,rows};
    }
    return parent;
  }

  const windowWeights=[1,3,5,7,7,5,3,1];
  // Forward splat each visible patch. Low photometric error and a matching
  // reverse vector give it priority when several patches land on one pixel.
  function project(a,b,t,f,rev,out) {
    const {width:w,height:h,data:src}=a, dst=b.data;
    const {cols,rows,dx,dy,cost}=f;
    for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
      const k=r*cols+c, u=dx[k],v=dy[k];
      const x=Math.min(c*step,w-8), y=Math.min(r*step,h-8);
      const p=Math.round((y+v)/step)*cols+Math.round((x+u)/step);
      const mismatch=Math.abs(u+rev.dx[p])+Math.abs(v+rev.dy[p]);
      const confidence=(1-t)*(1+Math.min(12,Math.abs(u)+Math.abs(v)))/
        ((1+cost[k]/12)*(1+Math.min(6,mismatch)*.4));
      const sx=Math.floor(t*u), sy=Math.floor(t*v), fx=t*u-sx, fy=t*v-sy;
      const offset=(v*w+u)*4;
      for(let j=0;j<8;j++) for(let i=0;i<8;i++) {
        const pixel=(y+j)*w+x+i, s=pixel*4, d=s+offset;
        const error=Math.abs(src[s]-dst[d])+Math.abs(src[s+1]-dst[d+1])+Math.abs(src[s+2]-dst[d+2]);
        const weight=confidence*windowWeights[i]*windowWeights[j]/(1+error*error/1024);
        const target=pixel+sx+sy*w;
        for(let l=0;l<=(fy>0?1:0);l++) for(let m=0;m<=(fx>0?1:0);m++) {
          const q=(target+l*w+m)*5, z=weight*(l?fy:1-fy)*(m?fx:1-fx);
          out[q]+=z*src[s]; out[q+1]+=z*src[s+1]; out[q+2]+=z*src[s+2];
          out[q+3]+=z*src[s+3]; out[q+4]+=z;
        }
      }
    }
  }

  globalThis.interpolateFrame=function interpolateFrame(a,b,u) {
    const {width:w,height:h}=a||{}, n=w*h;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||n>1000000||
        b?.width!==w||b?.height!==h||a.data?.length!==4*n||b.data?.length!==4*n||
        !Number.isFinite(u)||u<0||u>1) return null;
    const left=a.data,right=b.data;
    if(u===0||u===1) return {width:w,height:h,data:new Uint8ClampedArray(u===0?left:right)};
    let error=0,changed=0;
    for(let i=0;i<4*n;i+=4) {
      const diff=Math.abs(left[i]-right[i])+Math.abs(left[i+1]-right[i+1])+Math.abs(left[i+2]-right[i+2]);
      error+=diff;
      if(diff>96) changed++;
    }
    const A=pyramid(left,w,h),B=pyramid(right,w,h),forward=flow(A,B);
    // A pan can change the whole frame. Only abstain when the inferred
    // motion also fails to align colors across most of the grid.
    if(error>n*135&&changed>.6*n) {
      const {cols,rows,dx,dy}=forward;
      let matches=0;
      for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) {
        const k=r*cols+c;
        const i=((Math.min(r*step,h-8)+4)*w+Math.min(c*step,w-8)+4)*4;
        const j=i+(dy[k]*w+dx[k])*4;
        if(Math.abs(left[i]-right[j])+Math.abs(left[i+1]-right[j+1])+Math.abs(left[i+2]-right[j+2])<72) matches++;
      }
      if(matches<rows*cols*.4) return null;
    }
    const back=flow(B,A);
    const out=new Float32Array(n*5),data=new Uint8ClampedArray(n*4);
    project(a,b,u,forward,back,out);
    project(b,a,1-u,back,forward,out);
    for(let i=0,j=0;i<n*4;i+=4,j+=5) {
      // Dilate nearby reliable colors into holes and isolated low-confidence
      // samples in newly revealed regions. Keep the accumulator immutable.
      const weight=out[j+4];
      if(weight<.5) {
        const x=(i>>2)%w, y=Math.floor((i>>2)/w);
        const sums=[0,0,0,0];
        let total=0;
        for(let r=Math.max(0,y-2);r<=Math.min(h-1,y+2);r++) {
          for(let c=Math.max(0,x-2);c<=Math.min(w-1,x+2);c++) {
            const q=(r*w+c)*5, z=out[q+4];
            if(z<=weight) continue;
            const scale=1/((1+(x-c)**2+(y-r)**2)*Math.max(12,z));
            total+=z*scale;
            for(let k=0;k<4;k++) sums[k]+=out[q+k]*scale;
          }
        }
        if(total) {
          for(let k=0;k<4;k++) data[i+k]=(out[j+k]+sums[k]*(.5-weight))/(weight+total*(.5-weight));
          continue;
        }
      }
      for(let k=0;k<4;k++) data[i+k]=weight ? out[j+k]/weight : left[i+k]*(1-u)+right[i+k]*u;
    }
    return {width:w,height:h,data};
  };
})();
