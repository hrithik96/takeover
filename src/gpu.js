/* Optional hardware camera compositor. The immutable clean plate stays on
   the GPU. Only the exterior camera texture changes during playback. */
(() => {
  'use strict';
  const vertex=`#version 300 es
  void main() {
    // Single triangle covering the output. No vertex buffer or seam.
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(2.0*p-1.0,0.0,1.0);
  }`;
  const fragment=`#version 300 es
  precision highp float;
  uniform highp sampler2D plate, exterior;
  uniform vec2 sizePx, shiftPx;
  uniform vec3 edges[4];
  uniform bool openExterior;
  out vec4 color;
  void main(){
    // DOM textures are uploaded top row first. Classify pixel centres in
    // the registered plate's coordinates, never in the unshifted camera.
    vec2 pixel=vec2(gl_FragCoord.x,sizePx.y-gl_FragCoord.y);
    vec2 registered=pixel-shiftPx;
    vec3 p=vec3(registered,1.0);
    float margin=min(min(dot(p,edges[0]),dot(p,edges[1])),
                     min(dot(p,edges[2]),dot(p,edges[3])));
    if(openExterior && margin < -0.001){
      color=vec4(texture(exterior,pixel/sizePx).rgb,1.);
    }else{
      color=vec4(texture(plate,registered/sizePx).rgb,1.);
    }
  }`;

  // Four inward-facing signed distances for a convex TL,TR,BR,BL quad.
  function border(q){
    if(!Array.isArray(q)||q.length!==4||!q.every(p=>p?.length===2&&
      Number.isFinite(p[0])&&Number.isFinite(p[1])))return null;
    const planes=new Float32Array(12);
    for(let i=0;i<4;i++){
      const [x,y]=q[i],[u,v]=q[(i+1)%4],[s,t]=q[(i+2)%4];
      const dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
      if(!(len>0&&dx*(t-v)-dy*(s-u)>0))return null;
      planes.set([-dy/len,dx/len,(dy*x-dx*y)/len],3*i);
    }
    return planes.every(Number.isFinite)?planes:null;
  }
  globalThis.makeCameraGPU=function makeCameraGPU(cleanCanvas,borderQuad){
    const edges=border(borderQuad),w=cleanCanvas?.width,h=cleanCanvas?.height;
    if(!edges||!(w>0&&h>0))return null;
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    let gl,program,shift,show,renderer,liveWidth=0,liveHeight=0;
    const textures=[],shaders=[];
    function active(){return !!gl&&!gl.isContextLost()}
    function release(){
      canvas.removeEventListener('webglcontextlost',release);
      if(gl&&!gl.isContextLost()){
        gl.useProgram(null);
        for(const t of textures)gl.deleteTexture(t);
        if(program)gl.deleteProgram(program);
        for(const s of shaders)gl.deleteShader(s);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      textures.length=shaders.length=0;
      program=shift=show=gl=null;
      canvas.width=canvas.height=1;
    }
    function abort(){release();return null}
    function compile(type,source){
      const s=gl.createShader(type);
      if(!s)return false;
      shaders.push(s);
      gl.shaderSource(s,source);gl.compileShader(s);
      gl.attachShader(program,s);
      return true;
    }
    function texture(unit){
      const t=gl.createTexture();
      if(!t)return false;
      textures.push(t);
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      return true;
    }
    try{
      gl=canvas.getContext('webgl2',{alpha:false,depth:false,stencil:false,
        antialias:false,preserveDrawingBuffer:false,failIfMajorPerformanceCaveat:true,
        powerPreference:'high-performance'});
      if(!gl)return null;
      // Don't label software rasterization or an unidentified adapter as
      // hardware acceleration. Never persist or expose the adapter ID.
      const debug=gl.getExtension('WEBGL_debug_renderer_info');
      const adapter=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
      if(!adapter||/swiftshader|llvmpipe|softpipe|software|swrast|basic render|\bwarp\b/i.test(adapter)||
        !/apple|nvidia|geforce|intel|radeon|amd|adreno|mali|powervr|qualcomm|tegra|arm\b|videocore/i.test(adapter))
        return abort();
      renderer=/metal/i.test(adapter)?'WebGL2 · Metal':'WebGL2';
      if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)return abort();
      canvas.addEventListener('webglcontextlost',release);
      program=gl.createProgram();
      if(!program||!compile(gl.VERTEX_SHADER,vertex)||!compile(gl.FRAGMENT_SHADER,fragment))return abort();
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))return abort();
      gl.useProgram(program);gl.disable(gl.DITHER);
      gl.viewport(0,0,w,h);
      const uniform=name=>gl.getUniformLocation(program,name);
      gl.uniform2f(uniform('sizePx'),w,h);
      gl.uniform3fv(uniform('edges[0]'),edges);
      gl.uniform1i(uniform('plate'),0);gl.uniform1i(uniform('exterior'),1);
      shift=uniform('shiftPx');show=uniform('openExterior');
      if(!texture(0))return abort();
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cleanCanvas);
      // Leave unit 1 bound for streaming directly from the browser decoder.
      // It must be complete even when the exterior is disabled.
      if(!texture(1))return abort();
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      if(gl.getError()!==gl.NO_ERROR)return abort();
      cleanCanvas=borderQuad=null;
    }catch{return abort()}

    function draw(ctx,video,dx,dy,open){
      if(!active()||!Number.isFinite(dx)||!Number.isFinite(dy))return false;
      try{
        const visible=!!(open&&video&&(video.readyState==null||video.readyState>=2));
        if(visible){
          const width=video.videoWidth||video.width,height=video.videoHeight||video.height;
          if(!(width>0&&height>0))return false;
          if(liveWidth!==width||liveHeight!==height){
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
            if(gl.getError()!==gl.NO_ERROR){release();return false}
            liveWidth=width;liveHeight=height;
          }else{
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,video);
          }
        }
        gl.uniform2f(shift,dx,dy);gl.uniform1i(show,visible?1:0);
        gl.drawArrays(gl.TRIANGLES,0,3);
        if(!active())return false;
        ctx.drawImage(canvas,0,0,w,h);
        return true;
      }catch{release();return false}
    }
    return Object.freeze({draw,release,get hardware(){return active()},
      get renderer(){return active()?renderer:null}});
  };
})();
