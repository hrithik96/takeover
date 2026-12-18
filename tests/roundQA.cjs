'use strict';
// node roundQA.cjs [path/to/Play.html]
// Only the browser's in-memory copy receives the read-only state probe below.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {chromium}=require('playwright');
const input=process.argv[2]||path.resolve(__dirname,'../dist/index.html');
const html = fs.readFileSync(input, 'utf8');
const marker = /\nload\(null,'pool'\);\s*\}\)\(\);\s*<\/script>/g;
assert.equal(html.match(marker)?.length, 1, 'Cannot locate the packaged player entry point');
const instrumented = html.replace(marker, suffix => `
window.__roundQA = () => {
  const a = activity;
  const points = t => sim.sample(t).map(p => [p.x, p.y]);
  return structuredClone({
    mode, round: a?.round, order: a?.order, layout: a?.layout, turn,
    pull: pull && {id:pull.id, drag:pull.drag},
    playing: run?.playing, t: run?.t, length: run?.length, lead: run?.lead,
    split: run?.split, clipPaused: clip.paused,
    first: sim && points(0), last: sim && points(sim.duration),
    path: sim && [.15,.4,.8].map(f=>points(sim.duration*f)),
    events: sim?.events, duration: sim?.duration,
  });
};
` + suffix);

const near = (a,b) => Math.abs(a-b) < 1e-8;
function layoutEqual(actual, expected, why) {
  assert.equal(actual?.length, 3, why);
  actual.forEach(([x,y],i) => assert.ok(near(x,expected[i][0]) && near(y,expected[i][1]), why+' ball '+i));
}
const issues = [];
async function check(page, id) {
  const click = s => page.locator('#'+s).click();
  const shown = s => page.locator('#'+s).isVisible();
  const snap = () => page.evaluate(()=>window.__roundQA());
  const wait = f => page.waitForFunction(f);
  const soft = (ok, why) => { if (!ok) issues.push(id+' / '+why); };
  const canvas = page.locator('#overlay');
  const spin=async side=>{if(!await page.locator('#english').evaluate(e=>e.open))await page.click('#english summary');await page.locator('[data-spin="'+side+'"]').click()};
  async function gesture(x,y,amount) {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x-amount,y,{steps:8});
    assert.ok(await shown('powerRead'), 'No power meter on drag');
    const s = await snap();
    assert.equal(s.pull?.drag,true);
    assert.match(await page.innerText('#powerRead'), new RegExp(s.turn.power.toFixed(2).replace('.','\\.')+' m/s'));
    return s;
  }
  async function finish() {
    await page.locator('#scrub').evaluate(s => {
      s.value=s.max;
      s.dispatchEvent(new Event('input', {bubbles:true}));
    });
    await wait(()=>!document.querySelector('#clip').seeking && !document.querySelector('#nextShot').hidden);
    const s = await snap();
    assert.ok(Math.abs(s.t-s.length) <= .001 && !s.playing);
    assert.equal(await page.innerText('#toggle'),'Replay');
    return s;
  }
  async function assertSecondReplay(expected) {
    await wait(()=>{const s=window.__roundQA();return s.mode==='sim' && s.playing && s.t>s.lead+.05});
    const r = await snap();
    assert.equal(r.round,2);
    assert.equal(r.split,false);
    assert.ok(r.clipPaused && !(await shown('clip')), 'Second shot must replay without the source video');
    assert.ok(!(await shown('compare')), 'Compare offered after the original layout changed');
    for (const key of ['turn','layout','first','last','path','events','duration','order'])
      assert.deepEqual(r[key],expected[key],'Replay changed '+key);
  }

  if (id!=='pool') {
    await click('quickLibrary');
    await click(id);
  }
  await wait(()=>!document.querySelector('#primary').hidden ||
    /Watch the clip|Try a different clip/.test(document.querySelector('#title').textContent));
  assert.ok(await shown('primary'), await page.innerText('#tip'));
  assert.match(await page.innerText('#primary'),/shot/i);
  await click('primary');
  const start = await snap();
  assert.equal(start.round,1);
  assert.equal(start.mode,'aim');
  const box = await canvas.boundingBox();
  const x = Math.round(box.x+box.width*.62), y = Math.round(box.y+box.height*.55);
  const firstClick = [Math.round(box.x+box.width*.32),Math.round(box.y+box.height*.44)];
  await page.mouse.click(...firstClick);
  const aimed = await snap();
  assert.equal(aimed.mode,'aim');
  assert.ok(aimed.turn.locked && !near(aimed.turn.angle,start.turn.angle),'Click did not change and lock aim');
  await page.mouse.move(x,y);
  assert.deepEqual((await snap()).turn,aimed.turn,'Hover changed locked aim');
  for (const side of ['-.60','0','.60']) {
    await spin(side);
    const control = page.locator('[data-spin="'+side+'"]');
    assert.equal(await control.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('[data-spin][aria-pressed=true]').count(),1);
    assert.equal((await snap()).turn.side,Number(side));
  }

  const locked = (await snap()).turn;
  for (const cause of ['Escape','pointercancel']) {
    const pulling = await gesture(x,y,84);
    if(cause==='Escape') await page.keyboard.press('Escape');
    else await canvas.evaluate((n,pointerId)=>n.dispatchEvent(new PointerEvent('pointercancel',{pointerId,bubbles:true})),pulling.pull.id);
    await page.mouse.up();
    const cancelled = await snap();
    assert.equal(cancelled.mode,'aim',cause+' fired a shot');
    assert.deepEqual(cancelled.turn,locked,cause+' failed to restore aim, power and spin');
    assert.ok(!cancelled.pull && !(await shown('powerRead')));
  }
  const shot = await gesture(x,y,150);
  assert.ok(near(shot.turn.power,3.54),'Unexpected pull-to-power mapping');
  await page.mouse.up();
  await wait(()=>window.__roundQA().mode==='sim');
  const first = await snap();
  assert.equal(first.turn.side,.6);
  assert.ok(near(first.turn.angle,locked.angle) && near(first.turn.power,shot.turn.power));
  layoutEqual(first.first,start.layout,'First shot did not start at filmed layout');
  assert.ok(await shown('compare'));
  assert.ok(!(await shown('nextShot')));
  const spun = await finish();
  // Replay the same power and angle with no side spin. A highlighted button
  // by itself does not demonstrate that a spin choice reached the solver.
  await click('primary');
  await spin('0');
  await click('primary');
  const straight = await finish();
  layoutEqual(straight.first,spun.first,'Spin test changed layout');
  assert.ok(near(straight.turn.power,spun.turn.power) && near(straight.turn.angle,spun.turn.angle));
  assert.equal(straight.turn.side,0);
  assert.ok(straight.last.some(([x,y],i)=>Math.hypot(x-spun.last[i][0],y-spun.last[i][1])>.001),
    'Spin had no measurable effect on the final positions');
  await click('primary');
  await spin('.60');
  await click('primary');
  const firstEnd = await finish();
  layoutEqual(firstEnd.last,spun.last,'Restoring spin did not recover first shot');
  assert.notDeepEqual(firstEnd.last,start.layout);
  assert.equal(await page.innerText('#nextShot'),'Play from here');
  await click('nextShot');
  const round2 = await snap();
  assert.equal(round2.round,2);
  assert.equal(round2.mode,'aim');
  assert.deepEqual(round2.order,start.order,'Striker identity changed');
  layoutEqual(round2.layout,firstEnd.last,'Round 2 did not start at rest positions');
  assert.ok(!(await shown('compare')) && !(await shown('nextShot')));
  await page.mouse.click(x,y);
  await spin('-.60');
  await click('primary');
  await wait(()=>window.__roundQA().mode==='sim');
  const second = await snap();
  assert.equal(second.turn.side,-.6);
  layoutEqual(second.first,firstEnd.last,'Second solver input lost the first end positions');
  assert.notDeepEqual(second.last,firstEnd.last);
  await assertSecondReplay(second);
  await finish();
  await click('toggle');
  await assertSecondReplay(second);
  await finish();
  await click('back');
  assert.equal((await snap()).mode,'watch');
  assert.equal(await page.innerText('#back'),'Your shot');
  await click('back');
  await assertSecondReplay(second);
  await finish();
  await click('primary');
  layoutEqual((await snap()).layout,firstEnd.last,'Retry reverted to the filmed layout');
  await click('primary');
  await assertSecondReplay(second);
  await finish();
  console.log(id+' PASS click, lock, Escape, pointer cancellation, spin, drag, rest positions, second shot, replay, return, retry');

  // A resized window must leave a finished shot playable. Check both stale
  // button handlers as well as normal UI visibility, without bypassing CSS for user flows.
  await page.setViewportSize({width:1000,height:840});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  soft(await shown('nextShot'),'Play from here disappears on resize at rest');
  await page.locator('#compare').evaluate(e=>e.click());
  soft(!(await snap()).split && !(await shown('clip')),'Hidden Compare handler allows a second-round comparison');
  await click('back');
  await click('primary');
  const reset = await snap();
  assert.equal(reset.round,1);
  layoutEqual(reset.layout,start.layout,'Fresh takeover did not restore source layout');
  await click('primary');
  const active = await snap();
  assert.ok(active.playing && active.t<active.length-.001);
  await page.locator('#nextShot').evaluate(e=>e.click());
  soft((await snap()).round===1,'Hidden Play from here handler advances a moving shot');
  await click('clear');
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try {
    console.log('Chrome',browser.version(),'Play.html SHA256',createHash('sha256').update(html).digest('hex'));
    for(const id of ['pool','second']){
      const context=await browser.newContext({viewport:{width:1240,height:935},offline:true,hasTouch:true});
      const page=await context.newPage();
      page.setDefaultTimeout(12000);
      page.on('pageerror',e=>issues.push(id+' / '+e.message));
      page.on('request',r=>{ if(!/^(blob:|data:|file:)/.test(r.url())) issues.push(id+' / external request'); });
      try{
        await page.setContent(require('../tools/integrity.cjs')(instrumented));
        await check(page,id);
      }catch(e){
        issues.push(id+' / '+e.stack);
      }finally{await context.close()}
    }
  }finally{await browser.close()}
  if(issues.length)throw Error(issues.join('\n'));
  console.log('PASS both clips, resize, hidden-action guards and no external requests');
})().catch(err=>{console.error(err);process.exitCode=1});
