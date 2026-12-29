import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(9000);
  const errors=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'checks/'+name+'.jpg'});
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await p.waitForFunction(()=>window.lab?.ready);
  // Let an autonomous survey finish before starting manual missions.
  await p.keyboard.press('i');
  await click('aiming');await click('inventing');await click('close');
  await click('smart');
  await p.waitForSelector('#thoughts b');
  await shot('thoughts');
  await p.waitForFunction(()=>window.lab.report().mind.scans>0,null,{timeout:20000});
  await p.waitForFunction(()=>localStorage.getItem('kinetica_memory_v1'),null,{timeout:15000});
  console.log(await p.innerText('#thoughts'));
  await p.keyboard.press('v');
  await p.waitForSelector('#thoughts',{state:'hidden'});
  await p.keyboard.press('v');
  await click('restart');
  await p.keyboard.press('i');
  await p.waitForSelector('#cart');await p.waitForSelector('#stack');
  await click('close');
  const key=k=>p.keyboard.press(k),run=()=>p.click('[data-rate="2"]');
  const report=()=>p.evaluate(()=>lab.report());
  const project=(...pos)=>p.evaluate(x=>lab.project(...x),pos);
  const aim=async high=>{
    const xy=await project(.5,.01,-6.6);
    await key('1');await p.mouse.move(...xy);
    if(high)for(let i=0;i<14;i++)await p.mouse.wheel(0,-120);
    await p.mouse.click(...xy);
  };
  const start=async id=>{
    await click('saves');await click(id);
    await key('Space');
    await p.waitForFunction(()=>lab.report().paused&&!!lab.report().mission);
    assert.equal((await report()).mission.used,0);
  };
  const resetUndo=async()=>{
    const old=(await report()).mission;
    await click('restart');assert.equal((await report()).mission,undefined);
    await key('Control+z');
    const current=(await report()).mission;
    assert.equal(current?.title,old.title);assert.equal(current.used,old.used);
    assert(current.time>=old.time&&current.time<old.time+.9);
    if(!(await report()).paused)await key('Space');
  };
  const noWin=async()=>{
    const until=(await report()).mission.time+2.55;
    await run();
    await p.waitForFunction(t=>{const m=lab.report().mission;return !m||m.time>=t},until,{timeout:15000});
    const m=(await report()).mission;
    assert(m,'Ложная победа');assert.equal(m.held,0);
    assert(!(await p.isVisible('#modal')));console.log('Не засчитано',m.title,m.used);
  };
  const win=async(id,used,stars)=>{
    await p.locator('#modal[open] #retry').waitFor({timeout:35000});
    assert.equal(await p.innerText('#modalTitle'),'Миссия пройдена');
    const text=await p.innerText('#modalBody');
    assert(text.includes('Новых деталей: '+used+'.'),text);
    assert(text.includes('★'.repeat(stars)+'☆'.repeat(3-stars)),text);
    await shot(id+'-win');console.log(text);
  };

  // Высоко закреплённый груз не засчитывается. Удаление прежних
  // деталей не оплачивает новые, даже после сброса и отмены.
  await start('mission-circle');
  await p.waitForFunction(()=>lab.camera().zoom===11);
  await aim(true);await key('p');
  const high=(await report()).parts.at(-1);
  assert(high.fixed&&high.pos[1]>2);
  await noWin();await start('repeatTrial');
  const scene=await report();
  for(const i of [4,2,3]){
    await p.mouse.click(...await project(...scene.parts[i].pos));
    assert.equal((await report()).selected,'Груз');await key('Delete');
  }
  assert.equal((await report()).parts.length,4);
  await aim();await resetUndo();await run();await win('circle',1,2);
  await click('retry');assert.equal((await report()).mission.used,0);

  await start('mission-drive');
  await key('8');assert.equal((await report()).mission.used,9);
  await noWin();await start('repeatTrial');await resetUndo();await run();
  for(const [k,x,y] of [['6',750,452],['5',575,442]]){
    await key(k);await p.mouse.move(x,y);await p.mouse.click(x,y);
  }
  assert.equal((await report()).mission.used,2);
  await click('toRobot');await click('smart');
  await win('drive',2,3);await click('close');

  await start('mission-aim');await aim();
  assert.equal((await report()).mission.used,1);
  await noWin();await start('repeatTrial');await resetUndo();await run();
  await win('aim',0,3);
  await p.waitForFunction(()=>localStorage.getItem('kinetica_memory_v1'),null,{timeout:15000});
  const memory=()=>p.evaluate(()=>localStorage.getItem('kinetica_memory_v1'));
  const saved=await memory();
  await p.reload();await p.waitForFunction(()=>window.lab?.ready);
  assert.equal(await memory(),saved);console.log('memory',saved);
  assert.deepEqual(errors,[]);
}finally{setTimeout(()=>process.exit(process.exitCode||0),1500);await browser.close()}
