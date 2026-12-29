// Extended browser run. Only the terrain and stand are provided.
// K-01 must plan, assemble and test the actual base before and after reload.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';

mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
const p=await browser.newPage({viewport:{width:1366,height:768}});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const ready=()=>p.waitForFunction(()=>window.lab?.ready,null,{timeout:20000});
const observe=()=>p.evaluate(()=>{
  const {world,mind,objects,links}=window.lab,d=mind.dream.report(),b=mind.dream.find('rocket');
  const body=b?.slots?.find(s=>s.clamp)?.o;
  return {t:Math.floor(world.tick/60),n:objects.length,links:links.length,
    invalid:links.some(l=>!objects.includes(l.a)||!objects.includes(l.b))||
      objects.some(o=>{const c=o.body.translation();return !Number.isFinite(c.x+c.y+c.z)}),
    ready:d.town.filter(o=>o.finished&&o.total>0).map(o=>o.id),choice:d.choice,
    stage:mind.report().status,progress:[d.id,d.done,d.total],flights:b?.flights||0,best:b?.best||0,
    on:b?.slots?.filter(s=>s.type==='fan'&&s.o?.active).length||0,airborne:!!b?.flying,
    height:body?.body.translation().y,last:mind.log[0]};
});
async function watch(target,budget){
  const first=await observe(),deadline=Date.now()+budget*1500;
  let prev='',heights=0;
  while(Date.now()<deadline){
    const r=await observe(),phase=[...r.progress,r.flights,r.airborne].join('/');
    if(phase!==prev){console.log(JSON.stringify(r));prev=phase}
    assert.deepEqual(errors,[]);assert(!r.invalid);assert(r.n<=232&&r.links<=460);
    if(r.airborne&&r.height>2)heights++;
    if(r.flights>=target&&!r.airborne&&r.ready.includes('rocket')){
      assert(heights>0,'не наблюдали отрыв от стола');assert(r.best>2);assert.equal(r.on,0);return r;
    }
    if(r.t-first.t>budget)break;
    await p.waitForTimeout(r.airborne||r.progress[0]==='rocket'?230:1500);
  }
  throw Error('Нет завершённого полёта № '+target);
}
try{
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);await ready();
  await p.evaluate(()=>{const d=lab.snapshot();d.parts=d.parts.slice(0,2);lab.restore(d)});
  assert.equal((await observe()).n,2);
  await p.click('[data-rate="2"]');await p.selectOption('#dreamPick','rocket');
  const first=await watch(1,1800);
  for(const id of ['home','power','workshop','beacon','rocket'])assert(first.ready.includes(id),id);
  await p.keyboard.press('Space');await p.reload();await ready();
  const after=await observe();console.log('After reload',after);
  assert.equal(after.flights,first.flights);assert.equal(after.choice,'rocket');
  assert(after.ready.includes('rocket'));assert.equal(after.on,0);
  await p.click('#chronicle');await p.click('#visit-rocket');await p.click('[data-rate="2"]');
  await p.waitForFunction(()=>{
    const b=lab.mind.dream.find('rocket');
    return b?.flying&&b.slots.find(s=>s.clamp)?.o?.body.translation().y>2.2;
  },null,{timeout:85000});
  await p.keyboard.press('Space');
  const launch=await observe();
  assert(launch.airborne&&launch.on>0);
  await p.click('#saves');await p.click('#save');
  const pilot=await p.evaluate(()=>JSON.parse(localStorage.getItem('kinetica_v1')).town.list.find(b=>b.id==='rocket').pilot);
  assert(pilot&&pilot.top>1&&pilot.speed.every(Number.isFinite));
  await p.click('#saves');await p.click('#load');
  const reload=await observe();
  assert(reload.airborne&&reload.on===launch.on&&Math.abs(reload.height-launch.height)<.015);
  // Повторная загрузка при наборе высоты не должна терять или удваивать запись полёта.
  await p.keyboard.press('Control+z');
  assert((await observe()).airborne);
  await p.reload();await ready();
  const automatic=await observe();
  assert(automatic.airborne&&automatic.flights===first.flights&&automatic.on>0);
  await p.click('[data-rate="2"]');
  const second=await watch(first.flights+1,180);assert.equal(second.flights,first.flights+1);
  console.log('Autopilot OK',launch.height,reload.height,automatic.height,second.height);
  assert.deepEqual(errors,[]);console.log('Settlement OK',first.t,after.n,second.flights);
}catch(e){
  await p.screenshot({path:'checks/settlement-failed.jpg'});
  console.error('Final scene',await observe(),errors);throw e;
}finally{await browser.close()}
