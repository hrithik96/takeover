// Metadata guides browsing only. Every selected clip enters the same analyzer.
const prompts={
 pool:['Sport','Aim and shoot'],second:['Sport','Aim and shoot'],jump:['Sport','Measure airtime'],
 toss:['Motion','Change the toss'],peg:['Experiments','Move the peg'],ball:['Motion','Change the roll'],
 rebound:['Motion','Change the bounce'],ramp:['Motion','Change the push'],basket:['Motion','Change the drop'],
 roll:['Experiments','Race the rollers'],magnet:['Experiments','Study motion'],wheel:['Everyday','Study motion']
};
let previewURL='',previewTimer,previewClip,filter='All',libraryOpener=null;
function stopPreview(){
 clearTimeout(previewTimer);
 if(previewClip){release(previewClip);previewClip.remove();previewClip=null}
 if(previewURL)URL.revokeObjectURL(previewURL);
 previewURL='';
}
function preview(b,preset){
 stopPreview();
 if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 previewTimer=setTimeout(()=>{
  const v=document.createElement('video');previewClip=v;
  v.muted=true;v.playsInline=true;v.loop=true;v.disableRemotePlayback=true;v.setAttribute('aria-hidden','true');
  v.src=previewURL=URL.createObjectURL(example(preset.bytes));
  v.onloadedmetadata=()=>{if(v===previewClip)v.currentTime=Math.max(0,(preset.time||0)-1)};
  v.onplaying=()=>{if(v===previewClip)b.querySelector('figure').append(v)};
  v.play().catch(()=>{if(v===previewClip)stopPreview()});
 },260);
}
function showCredit(p){
 const link=(url,name)=>{const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noreferrer';a.textContent=name;return a};
 const c=$('credits');c.replaceChildren(link(p.page,p.label),' · '+p.credit+' · ',p.licenseUrl?link(p.licenseUrl,p.license):p.license,' · Silent resized excerpt. Interactive adaptations follow the source license.');
}
function refreshLibrary(){
 stopPreview();
 const wide=document.body.classList.contains('wide'),q=$('search').value.trim().toLowerCase();
 let n=0;
 for(const b of $('examples').children){
  b.hidden=wide?!(filter==='All'||b.dataset.category===filter||b.dataset.kind===filter)||!b.dataset.search.includes(q):!featured.includes(b.id);
  if(!b.hidden)n++;
 }
 put('count',String(n));show('count',wide);show('noMatches',wide&&!n);
}
const featured=['pool','jump','ball','rebound'];
const order=[...new Set([...featured,...Object.keys(samples)])];
for(const id of order){
 const preset=samples[id];if(!preset)continue;
 const [category,hint]=prompts[id]||[preset.category,'Study motion'];
 const info=Object.hasOwn(catalog,id)?catalog[id]:null;
 const b=document.createElement('button'),img=document.createElement('img'),frame=document.createElement('figure');
 const caption=document.createElement('div'),title=document.createElement('strong'),subtitle=document.createElement('small');
 b.id=id;b.className='small';img.alt='';img.src='data:image/jpeg;base64,'+preset.thumb;
 b.dataset.category=category;b.dataset.kind=info?.kind||'Review';
 title.textContent=preset.label;
 subtitle.textContent=info?.action||hint;
 b.dataset.search=[preset.label,category,hint,subtitle.textContent,preset.description].join(' ').toLowerCase();
 frame.append(img);
 const tag=document.createElement('span');tag.className='kind';tag.textContent=b.dataset.kind==='Path'?'Path overlay':b.dataset.kind;
 caption.append(title,subtitle,tag);b.append(frame,caption);
 b.onpointerenter=e=>{if(e.pointerType==='mouse')preview(b,preset)};
 b.onpointerleave=stopPreview;
 b.onclick=()=>{load(null,id,visionExamples);$('source').focus({preventScroll:true})};
 $('examples').append(b);
}
function setWide(on,opener=null){
 const wasWide=document.body.classList.contains('wide');
 if(on===wasWide)return;
 document.body.classList.toggle('wide',on);
 for(const id of ['browse','quickLibrary'])$(id).setAttribute('aria-expanded',String(on));
 put('browse',on?'Back to player':'View all');put('quickLibrary',on?'Player':'Library');
 put('libraryLabel',on?'Video library':'Try another video');
 show('viewer',!on);show('filters',on);refreshLibrary();
 if(on){
  libraryOpener=opener;slowPreview?.pause();if(mode==='reaction'||mode==='tether')watch(clip.currentTime);clip.pause();if(mode==='sim'&&run?.playing)$('toggle').click();
  window.scrollTo(0,0);$('search').focus({preventScroll:true});
 }else if(opener){
  (libraryOpener||$('quickLibrary')).focus();libraryOpener=null;
 }else libraryOpener=null;
}
$('quickLibrary').onclick=e=>setWide(!document.body.classList.contains('wide'),e.currentTarget);
$('browse').onclick=e=>setWide(!document.body.classList.contains('wide'),e.currentTarget);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('wide'))setWide(false,$('quickLibrary'))});
$('search').oninput=refreshLibrary;
$('filter').onchange=e=>{filter=e.target.value;refreshLibrary()};
$('resetFilter').onclick=()=>{$('search').value='';filter=$('filter').value='All';refreshLibrary()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview()});
refreshLibrary();
