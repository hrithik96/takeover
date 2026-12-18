(() => {
  'use strict';
  globalThis.computeTracks=async(frames,signal)=>{
    signal.throwIfAborted();
    const fallback=()=>({jump:detectJump(frames),timeline:motionTimeline(frames)});
    if(typeof Worker!=='function')return fallback();
    const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
    let worker,timer,abort;
    try{
      // Structured cloning keeps the source frames available for instant scrubbing.
      // Terminate the worker as soon as the compact tracks are returned.
      worker=new Worker(url);
      return await new Promise((resolve,reject)=>{
        abort=()=>reject(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
        timer=setTimeout(()=>reject(Error('Analysis timeout')),8000);
        worker.onmessage=e=>resolve(e.data);
        worker.onerror=e=>{e.preventDefault();reject(Error('Worker failed'))};
        worker.onmessageerror=()=>reject(Error('Worker response unavailable'));
        worker.postMessage(frames);
      });
    }catch(error){
      signal.throwIfAborted();
      return fallback();
    }finally{
      clearTimeout(timer);
      if(abort)signal.removeEventListener('abort',abort);
      worker?.terminate();URL.revokeObjectURL(url);
    }
  };
})();
