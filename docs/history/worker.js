// Compiled into a local Blob. Never read the File itself or receive its name.
self.onmessage=({data:frames})=>{
  const timeline=motionTimeline(frames);
  const jump=detectJump(frames);
  const tracks=jump?[]:extractTracks(frames);
  const extra=jump?[]:shortTracks(frames);
  self.postMessage({timeline,jump,tracks,extra});
};
