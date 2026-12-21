'use strict';
const fs=require('node:fs'),{chromium}=require('playwright'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const path=require('node:path')
const root=path.resolve(__dirname,'../../dist/scene-eval')
const clips=path.resolve(process.env.TAKEOVER_SCENES||path.join(root,'clips'))
fs.mkdirSync(root,{recursive:true})
const manifest=require('./manifest.json'),rubric=require('./prereg.json'),url=new URL(process.argv[2]||'http://127.0.0.1:8080/'),name=process.argv[3]||String(Date.now())
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');assert.match(name,/^[a-zA-Z0-9_-]+$/)
assert.ok(!url.username&&!url.password&&!url.search&&url.pathname==='/'&&['','#auto'].includes(url.hash))
const auto=url.hash==='#auto'
const sha=data=>createHash('sha256').update(data).digest('hex')
assert.equal(sha(fs.readFileSync(path.join(__dirname,'manifest.json'))),'c91428838f4f168ce0f7e65eaa622dae5e2676cbe16d847de3be4eea0e345c41')
assert.equal(sha(fs.readFileSync(path.join(__dirname,'prereg.json'))),'28ad3fc48c44dc7d3d0e028b8b45e7b6dca3a37aee29f0a4d5db132df7cbd60d')
const folder=path.join(root,name);fs.mkdirSync(folder)
const results={session:name,created:new Date().toISOString(),url:url.href,sha256:{},manifestHash:sha(fs.readFileSync(path.join(__dirname,'manifest.json'))),rubricHash:sha(fs.readFileSync(path.join(__dirname,'prereg.json'))),files:[],blocked:[],errors:[],assets:{}}
const save=()=>fs.writeFileSync(folder+'/result.json',JSON.stringify(results,null,2))
;(async()=>{
 const b=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
 try{
  results.chrome=b.version()
  const context=await b.newContext({serviceWorkers:'block',viewport:{width:1366,height:940}})
  const page=await context.newPage(); page.setDefaultTimeout(50000)
  let assetHash=[]
  page.on('pageerror',e=>results.errors.push(e.message.slice(0,250)))
  page.on('response',response=>{
    const u=new URL(response.url())
    if(u.origin===url.origin&&u.protocol==='http:'&&response.ok()&&!results.sha256[u.pathname]){
      assetHash.push(response.body().then(body=>results.sha256[u.pathname]=sha(body)).catch(()=>{}))
    }
  })
  await context.route(/https?:\/\//,r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==url.origin||req.method()!=='GET'||req.postData()||u.search||!(/^(\/|\/index\.html|\/favicon\.ico|\/vision\/(?:onnx\/)?[\w.-]+)$/.test(u.pathname))){
     results.blocked.push([req.method(),u.origin,u.pathname]);return r.abort()
    }
    results.assets[u.pathname]=(results.assets[u.pathname]||0)+1
    return r.continue()
  })
  await page.goto(url.href);await page.waitForSelector(auto?'#tryInsight':'#explore');await page.click('#clear')
  for(const row of manifest){
   const buffer=fs.readFileSync(path.join(clips,row.id+'.mp4'));assert.equal(sha(buffer),row.sha256)
   const run={id:row.id},started=Date.now(),errors=results.errors.length,blocks=results.blocked.length
   results.files.push(run)
   const read=q=>page.locator(q).textContent(),wait=q=>page.waitForSelector(q),click=q=>page.click(q)
   try{
    await page.setInputFiles('#file',{name:'sample.mp4',mimeType:'video/mp4',buffer})
    await wait('#tryInsight')
    run.elapsed=Date.now()-started
    if(auto){
      run.initial=await read('#visionTitle')
      run.secondPass=await page.isVisible('#deeper:text("Cancel")')
      if(run.secondPass){
        await click('#tryInsight');await wait('#challenge')
        await page.keyboard.press('Escape')
        await page.waitForSelector('#challenge',{state:'detached'})
      }
      await page.waitForFunction(()=>!document.getElementById('askHere').disabled,null,{timeout:245000})
      run.completedMs=Date.now()-started
    }
    run.detail=await read('#visionDetail');run.title=await read('#visionTitle');run.full=await page.innerText('#insight')
    run.primary=await read('#primary')
    const ref=rubric.scenarios[row.scene]
    const strip=page.locator('#sceneSwitch button'),selected=page.locator('#sceneSwitch button[aria-pressed="true"] span')
    run.momentCount=await strip.count()
    run.forecastAvailable=await page.isVisible('#forecast')
    const timeSource=await selected.count()===1 ? await selected.innerText() : run.detail
    const seconds=Array.from(timeSource.matchAll(/(\d+(?:\.\d+)?) s\b/g))
    if(seconds.length){run.time=+seconds.at(-1)[1];run.timeFits=run.time>=ref.t[0]&&run.time<=ref.t[1]}
    if(await page.isVisible('#study')){
      await click('#study');await wait('#challenge')
      run.study={title:await read('#challengeTitle'),question:await read('#challengeQuestion'),explanation:await read('.ch-lesson'),caption:await read('.ch-caption'),timing:await read('.ch-times')}
      await page.locator('#challenge').screenshot({path:folder+'/'+row.id+'-study.jpg',quality:82})
      assert.ok(await page.isVisible('.ch-lesson'))
      assert.equal(await page.locator('.ch-image').getAttribute('role'),'slider')
      await page.locator('.ch-image').press('ArrowRight')
      assert.equal(await page.locator('.ch-image').getAttribute('aria-valuenow'),'52')
      await page.keyboard.press('Escape');await page.waitForSelector('#challenge',{state:'detached'})
    }
    await click('#tryInsight');await wait('#challenge')
    run.question=await read('#challengeQuestion');run.explanation=await read('.ch-lesson');run.caption=await read('.ch-caption')
    run.accepted=/AI suggestion|AI challenge/i.test(run.detail)||/CLIP|Gemma|SmolVLM/.test(run.caption)||/CLIP|Gemma|SmolVLM/.test(run.study?.caption||'')
    assert.ok(run.question.length>5 && run.explanation.length>5)
    const area=page.locator('.ch-image');run.action=await area.getAttribute('data-mode')
    await page.locator('#challenge').screenshot({path:folder+'/'+row.id+'.jpg',quality:82})
    if(run.action==='locate'){
      const rect=await area.boundingBox();await page.mouse.click(rect.x+.24*rect.width,rect.y+.37*rect.height)
      run.result=await read('.ch-result')
      const coord=sel=>page.$eval(sel,m=>[parseFloat(m.style.left)/100,parseFloat(m.style.top)/100])
      run.pick=await coord('.ch-pick');run.target=await coord('.ch-peak')
      const [x,y]=run.target,[u,v]=run.pick,[l,t,r,b]=ref.region
      run.targetFits=x>=l&&x<=r&&y>=t&&y<=b
      const [w,h]=await page.$eval('.ch-image canvas',el=>[el.width,el.height])
      run.expected=Math.round(100*Math.hypot(w*(x-u),h*(y-v))/Math.hypot(w,h))
      assert.ok(Math.abs(u-.24)<.015&&Math.abs(v-.37)<.015)
      assert.equal(run.result,run.expected?run.expected+'% of a frame diagonal away':'Within 0.5% of the frame diagonal')
      run.overlay=await page.isVisible('#chHint')?await read('#chHint'):''
      await click('.ch-extra');assert.equal(await area.getAttribute('role'),'slider')
    }else if(run.action==='timing'){
      await click('.ch-act');await page.waitForFunction(()=>document.querySelector('.ch-act')?.textContent==='Stop')
      await click('.ch-act');run.result=await read('.ch-result')
      assert.match(run.result,/\d+ ms/)
      const times=await page.locator('.ch-times span').allTextContents()
      const [a,b]=times.map(t=>Number(t.match(/[0-9.]+/)?.[0]))
      if(a!==b&&Number.isFinite(a+b)){
       run.expected=Math.round(Math.abs(b-a)*1000)
       assert.ok(Math.abs(run.expected-parseInt(run.result))<=11)
      }else assert.match(run.result,/Same sample/)
    }else if(run.action==='compare'){
      await area.press('ArrowRight');assert.equal(await area.getAttribute('aria-valuenow'),'52')
      run.expected=await area.evaluate(el=>{
        const [a,b]=[...el.querySelectorAll('canvas')].map(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data)
        let count=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>=92)count++
        const v=count*400/a.length;return v>0&&v<.1?'<0.1':v.toFixed(1)
      })
      await click('.ch-act');run.result=await read('.ch-result')
      assert.equal(run.result,run.expected+'% of pixels changed')
      await click('.ch-act');assert.equal(await area.getAttribute('role'),'slider')
    }else throw Error('Unsupported challenge '+run.action)
    assert.ok(await page.isVisible('.ch-lesson')||/Brighter gold|strongest cluster/.test(run.overlay||''))
    await page.keyboard.press('Escape');await page.waitForSelector('#challenge',{state:'detached'})
    await click('#clear');await wait('#empty');assert.ok(await page.isHidden('#insight'))
    assert.equal(errors,results.errors.length);assert.equal(blocks,results.blocked.length)
    run.playable=true
   }catch(e){
     run.error=e.message.slice(0,500);run.playable=false
     await page.keyboard.press('Escape').catch(()=>{})
     if(await page.isVisible('#clear'))await page.click('#clear').catch(()=>{})
   }
   save();console.log(row.id,run.elapsed,run.title,run.accepted,run.action,run.playable,run.error||'')
  }
  await Promise.all(assetHash);save()
  assert.equal(results.blocked.length,0)
  assert.equal(results.errors.length,0)
  assert.ok(results.files.every(f=>f.playable),'At least one activity failed. Check result.json.')
  console.log('Passed',results.files.length,'interaction checks. Inspect the suggested questions separately.')
 }finally{await b.close()}
})().catch(e=>{console.error(e);save();process.exitCode=1})
