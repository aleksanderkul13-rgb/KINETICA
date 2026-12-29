// Прогресс базы проверяется в том же файле, который открывает игрок.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';

mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
const errors=[];
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  p.setDefaultTimeout(15000);
  const click=id=>p.click('#'+id),key=k=>p.keyboard.press(k);
  const ready=()=>p.waitForFunction(()=>window.lab?.ready);
  const read=()=>p.evaluate(()=>window.lab.mind.dream.report());
  const saved=()=>p.evaluate(()=>localStorage.getItem('kinetica_base_v1'));
  const check=async original=>{
    const d=await read(),b=d.town.find(x=>x.id==='home');
    assert.equal(d.choice,'rocket');assert(b,'дом пропал');
    for(const k of ['name','x','z','total'])assert.equal(b[k],original[k],k);
    assert(b.done>=original.done,'потеряны детали '+b.done+' из '+original.done);
  };
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);await ready();
  await click('alive');await p.click('[data-rate="2"]');
  await p.selectOption('#dreamPick','home');
  await p.waitForFunction(()=>window.lab.mind.dream.report().done>=2,null,{timeout:100000});
  await key('Space');
  const home=(await read()).town[0];
  assert(await p.evaluate(()=>window.lab.report().paused));
  await p.selectOption('#dreamPick','rocket');
  await p.waitForFunction(()=>document.querySelector('#goalHint').textContent.includes('Сначала дом'));
  await check(home);
  assert.match(await p.innerText('#quick'),/V.*Управлять/);
  await key('Space');
  await click('chronicle');assert.equal(await p.locator('#basePlan li').count(),5);
  await click('show-home');await check(home);
  await p.waitForFunction(({x,z})=>{
    const [u,v]=window.lab.project(x,1.3,z);
    return Math.hypot(u-innerWidth/2,v-innerHeight/2)<2;
  },home);
  await p.screenshot({path:'checks/base-goal.jpg'});
  await click('chronicle');await click('likeBase');
  assert(await p.evaluate(()=>window.lab.report().paused),'похвала сняла паузу');
  await click('chronicle');await click('again-home');await key('Control+z');
  await check(home);
  await p.reload();await ready();await check(home);
  await click('saves');assert.equal(await p.locator('#backBase').count(),0);
  await click('floorTrial');
  const base=await saved();assert(base);
  await click('restart');await key('Control+z');
  assert.equal(await saved(),base);assert(await p.isVisible('#returnHome'));
  await click('saves');await click('springTrial');
  assert(await p.evaluate(()=>window.lab.report().paused));
  await click('saves');await click('backBase');await check(home);
  assert(!await p.evaluate(()=>window.lab.report().paused),'возврат оставил паузу опыта');
  await click('saves');await click('mission-circle');
  await click('restart');await key('Control+z');await click('returnHome');await check(home);
  assert(!await p.isVisible('#returnHome'));
  await p.reload();await ready();await check(home);
  await key('v');assert(await p.evaluate(()=>window.lab.report().driver));
  await key('i');await click('praise');
  assert(await p.evaluate(()=>window.lab.report().driver),'похвала отобрала управление');
  await key('v');await check(home);
  // При запрете записи в браузер в текущей вкладке всё равно можно вернуться.
  await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new Error('No storage')}});
  await click('saves');await click('floorTrial');await click('returnHome');await check(home);
  assert.deepEqual(errors,[]);
  console.log('Base UI OK',home.name,home.done+'/'+home.total,'→',(await read()).done);
}finally{await browser.close()}
