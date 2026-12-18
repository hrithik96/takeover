// Local fast path for a single, untransformed AVC track. On any mismatch
// leave demuxing to the browser's media element.
(()=>{
'use strict';
const check = ok => { if (!ok) throw Error('Unsupported MP4') };
const u32 = (b,i) => b.getUint32(i);
const u64 = (b,i) => {
  const n = Number(b.getBigUint64(i));
  check(Number.isSafeInteger(n));
  return n;
};
const tag = (b,i) => String.fromCharCode(...new Uint8Array(b.buffer,b.byteOffset+i,4));
const maxEntries = 65536;

function parse(buffer) {
  // Each box gets a bounded view. Walk only known container levels.
  let budget = 4096;
  function children(b,i=0) {
    const boxes = new Map();
    while (i < b.byteLength) {
      check(--budget >= 0 && b.byteLength-i >= 8);
      const type = tag(b,i+4), size = u32(b,i), header = size===1 ? 16 : 8;
      const n = size===1 ? u64(b,i+8) : size || b.byteLength-i;
      check(n>=header && n<=b.byteLength-i);
      if (!boxes.has(type)) boxes.set(type,[]);
      boxes.get(type).push(new DataView(buffer,b.byteOffset+i+header,n-header));
      i += n;
    }
    return boxes;
  }
  function one(boxes,type) {
    const group = boxes.get(type);
    check(group?.length===1);
    return group[0];
  }
  function version(b) {
    const v = b.getUint8(0);
    check(v<=1);
    return v;
  }
  function timescale(b) {
    const scale = u32(b,version(b) ? 20 : 12);
    check(scale>0);
    return scale;
  }
  function identity(b,i) {
    [65536,0,0,0,65536,0,0,0,1073741824].forEach((v,j)=>check(u32(b,i+4*j)===v));
  }
  const root = children(new DataView(buffer)), moov = children(one(root,'moov'));
  const mdat = one(root,'mdat'), mvhd = one(moov,'mvhd');
  check(!root.has('moof') && !moov.has('mvex'));
  check(one(root,'ftyp').byteLength>=8);
  const movieScale=timescale(mvhd);
  identity(mvhd,version(mvhd) ? 48 : 36);
  const videos = [];
  for (const box of moov.get('trak')||[]) {
    const track = children(box), media = children(one(track,'mdia'));
    const h = one(media,'hdlr');
    check(h.byteLength>=12);
    if (tag(h,8)==='vide') videos.push({track,media});
  }
  check(videos.length===1);
  const [{track,media}] = videos, tkhd = one(track,'tkhd');
  identity(tkhd,version(tkhd) ? 52 : 40);
  const scale = timescale(one(media,'mdhd'));
  let start=0, end=Infinity;
  if (track.has('edts')) {
    const edit = one(children(one(track,'edts')),'elst'), wide = version(edit);
    check(u32(edit,4)===1 && edit.byteLength===(wide ? 28 : 20));
    check(u32(edit,wide ? 24 : 16)===65536);
    start = wide ? Number(edit.getBigInt64(16)) : edit.getInt32(12);
    const duration = wide ? u64(edit,8) : u32(edit,8);
    check(Number.isSafeInteger(start) && start>=0 && duration>0);
    end = duration/movieScale;
  }
  const tables = children(one(children(one(media,'minf')),'stbl'));
  const stsd = one(tables,'stsd');
  check(u32(stsd,4)===1);
  const entries = children(stsd,8);
  check(entries.size===1);
  const avc = one(entries,'avc1');
  const codedWidth = avc.getUint16(24), codedHeight = avc.getUint16(26);
  check(codedWidth>0 && codedHeight>0 && Math.max(codedWidth,codedHeight)<=4096 &&
        codedWidth*codedHeight<=4096*2304);
  const extensions = children(avc,78);
  check(!extensions.has('sinf'));
  const description = one(extensions,'avcC');
  check(description.byteLength>=7 && description.byteLength<=65536 && description.getUint8(0)===1);
  const codec = 'avc1.'+[1,2,3].map(i=>description.getUint8(i).toString(16).padStart(2,'0')).join('');
  const config = {codec,codedWidth,codedHeight,description};

  // Validate counts before expanding any run or sample table.
  const sizes = one(tables,'stsz'), fixed = u32(sizes,4), count = u32(sizes,8);
  check(u32(sizes,0)===0 && count>0 && count<=maxEntries && sizes.byteLength===12+(fixed ? 0 : 4*count));
  function table(name,stride) {
    const b = one(tables,name), n = u32(b,4);
    check(n>0 && n<=count && b.byteLength===8+n*stride);
    check(u32(b,0)===0 || (name==='ctts' && u32(b,0)===0x1000000));
    return b;
  }
  const wide = tables.has('co64');
  check(wide!==tables.has('stco'));
  const offsets = table(wide?'co64':'stco',wide?8:4), chunks = u32(offsets,4);
  const runs = table('stsc',12), samples = [];
  let last = mdat.byteOffset;
  for (let j=8;j<runs.byteLength;j+=12) {
    const first = u32(runs,j), length = u32(runs,j+4);
    const next = j+12<runs.byteLength ? u32(runs,j+12) : chunks+1;
    check((j!==8 || first===1) && first<next && next<=chunks+1 &&
          length>0 && u32(runs,j+8)===1 && (next-first)*length<=count-samples.length);
    for (let c=first-1;c<next-1;c++) {
      let pos = wide ? u64(offsets,8+c*8) : u32(offsets,8+c*4);
      check(pos>=last);
      for (let k=0;k<length;k++) {
        const size = fixed || u32(sizes,12+4*samples.length);
        check(size>0 && size<=16777216 && pos+size<=mdat.byteOffset+mdat.byteLength);
        samples.push({pos,size,key:!tables.has('stss')});
        pos += size;
      }
      last = pos;
    }
  }
  check(samples.length===count);
  if (tables.has('stss')) {
    const sync = table('stss',4);
    let prev = 0;
    for (let i=8;i<sync.byteLength;i+=4) {
      const num = u32(sync,i);
      check(num>prev && num<=count);
      samples[num-1].key = true;
      prev = num;
    }
  }
  check(samples[0].key);
  for (const name of ['stts','ctts']) {
    if (name==='ctts' && !tables.has(name)) continue;
    const b = table(name,8);
    let index=0, dts=0;
    for (let i=8;i<b.byteLength;i+=8) {
      const n = u32(b,i), delta = version(b) ? b.getInt32(i+4) : u32(b,i+4);
      check(n>0 && n<=count-index && (name!=='stts' || delta>0));
      for (let k=0;k<n;k++) {
        const sample = samples[index++];
        if (name==='ctts') sample.pts += delta;
        else { sample.pts=dts; dts+=delta }
      }
    }
    check(index===count);
  }
  samples.forEach((s,i)=>{
    s.index=i;
    s.t=(s.pts-start)/scale;
    s.timestamp=Math.round(s.t*1e6);
    check(Number.isSafeInteger(s.timestamp));
  });
  return {config,samples,end};
}

// Choose actual PTS in presentation order, feed dependencies in decode order.
function select({samples,end},limit,hz,capacity) {
  const ordered = samples.slice().sort((a,b)=>a.timestamp-b.timestamp);
  check(ordered[0].t===0);
  let final=ordered.length-1;
  while (final>0 && (ordered[final].t>limit || ordered[final].t>=end)) final--;
  const span=ordered[final].t, rate=Math.min(hz,(capacity-1)/span);
  const wanted = new Map();
  let last=-1, i=0;
  for (let j=1;j<ordered.length;j++) check(ordered[j].timestamp>ordered[j-1].timestamp);
  // Nearest available image per target time. A long still or a gap in a
  // variable-rate stream contributes no synthetic copies.
  for (let slot=0;slot<capacity;slot++) {
    const target=slot===capacity-1 && rate<hz ? span : slot/rate;
    if (target>limit || target>=end) break;
    while (i<final &&
           (ordered[i].t+ordered[i+1].t)/2<target) i++;
    const s=ordered[i];
    wanted.set(s.timestamp,s.t);
    last=Math.max(last,s.index);
  }
  check(last>=0 && last<2048);
  return {wanted,last};
}

function decode(buffer,{config,samples},{wanted,last},width,height,signal,onProgress) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const frames=[];
  return new Promise(resolve=>{
    let decoder, done=false, index=0;
    const timer=setTimeout(fail,8000);
    function finish(result) {
      if (done) return;
      done=true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',fail);
      if (decoder && decoder.state!=='closed') decoder.close();
      canvas.width=canvas.height=1;
      resolve(result);
    }
    function fail() { finish(null) }
    function output(frame) {
      try {
        if (done || !wanted.has(frame.timestamp)) return;
        const t=wanted.get(frame.timestamp);
        // The MP4 sample entry describes visible pixels. Browsers may also
        // apply the pixel aspect ratio to displayWidth (624 becomes 626 in
        // Rolling racers). The destination canvas already sets the display ratio.
        const rect=frame.visibleRect;
        check(rect && rect.width===config.codedWidth && rect.height===config.codedHeight);
        check(frame.displayWidth>0 && frame.displayHeight>0 &&
              Math.max(frame.displayWidth,frame.displayHeight)<=4096 &&
              frame.displayWidth*frame.displayHeight<=4096*2304);
        ctx.drawImage(frame,0,0,width,height);
        const {data}=ctx.getImageData(0,0,width,height);
        frames.push({width,height,data,t});
        wanted.delete(frame.timestamp);
        onProgress?.(t);
      } catch { fail() }
      finally { frame.close() }
    }
    function pump() {
      if (done || index>last) return;
      try {
        while (index<=last && decoder.decodeQueueSize<8) {
          const s=samples[index++];
          decoder.decode(new EncodedVideoChunk({
            timestamp:s.timestamp,type:s.key?'key':'delta',
            data:new Uint8Array(buffer,s.pos,s.size)
          }));
        }
        if (index>last) decoder.flush().then(()=>{
          finish(wanted.size ? null : frames.sort((a,b)=>a.t-b.t));
        },fail);
      } catch { fail() }
    }
    try {
      signal?.addEventListener('abort',fail,{once:true});
      decoder=new VideoDecoder({output,error:fail});
      decoder.ondequeue=pump;
      decoder.configure(config);
      pump();
    } catch { fail() }
  });
}

function readFile(file,signal) {
  if (!signal) return file.arrayBuffer();
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    const cancel=()=>reader.abort();
    reader.onloadend=()=>{
      signal.removeEventListener('abort',cancel);
      if (reader.result) resolve(reader.result);
      else reject(reader.error);
    };
    reader.readAsArrayBuffer(file);
    signal.addEventListener('abort',cancel,{once:true});
  });
}

globalThis.decodeSamples=async function(file,{width,height,limit,hz=24,signal,onProgress}={}) {
  let result=null;
  try {
    check(!signal?.aborted && typeof VideoDecoder==='function' && typeof EncodedVideoChunk==='function');
    check(file instanceof Blob && file.size>0 && file.size<=60*1024*1024);
    check([width,height].every(n=>Number.isInteger(n)&&n>0&&n<=4096));
    check([limit,hz].every(n=>Number.isFinite(n)&&n>0));
    const capacity=Math.min(300,Math.floor(85000000/(width*height*4)));
    check(capacity>=2);
    const buffer=await readFile(file,signal);
    check(!signal?.aborted);
    const track=parse(buffer), selection=select(track,limit,hz,capacity);
    result=await decode(buffer,track,selection,width,height,signal,onProgress);
  } catch { /* The media element handles unsupported files. */ }
  if (signal?.aborted) throw new DOMException('Cancelled','AbortError');
  return result;
};
})();
