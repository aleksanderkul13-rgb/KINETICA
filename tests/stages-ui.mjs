import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  p.setDefaultTimeout(9000);
  const errors=[];
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  const click=id=>p.click('#'+id),shot=name=>p.screenshot({path:'checks/'+name+'.jpg'});
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await p.waitForFunction(()=>window.lab?.ready);
  await click('smart');
  await p.waitForSelector('#thoughts b');
  await shot('thoughts');
  console.log(await p.innerText('#thoughts'));
  await p.keyboard.press('v');
  await p.waitForSelector('#thoughts',{state:'hidden'});
  await p.keyboard.press('v');
  await click('restart');
  await p.keyboard.press('i');
  await p.waitForSelector('#cart');await p.waitForSelector('#stack');
  await click('close');
  if(await p.evaluate(()=>!!document.querySelector('#saves'))){
    await click('saves');
    if(await p.locator('#mission-circle').count()){
      await click('mission-circle');
      await shot('circle');
      const xy=await p.evaluate(()=>window.lab.project(.5,0,-6.6));
      console.log('circle',xy);
      await p.keyboard.press('1');await p.mouse.move(...xy);await p.waitForTimeout(100);
      await p.mouse.click(...xy);
      await p.waitForTimeout(2600);await shot('placed');
      console.log(await p.innerText('#modalTitle'));
      assert((await p.innerText('#modalTitle')).includes('Миссия пройдена'));
      if(await p.isVisible('#close'))await click('close');
      await click('restart');
      await click('saves');await click('mission-drive');
      await p.click('[data-rate="2"]');
      for(const [key,x,y] of [['6',750,452],['5',575,442]]){
        await p.keyboard.press(key);await p.mouse.move(x,y);await p.mouse.click(x,y);
      }
      await click('toRobot');await click('smart');
      await p.getByText('Миссия пройдена',{exact:false}).first().waitFor({timeout:22000});
      await shot('drive-win');console.log(await p.innerText('#modalBody'));
      await click('close');await click('saves');
      if(await p.locator('#mission-aim').count()){
        await click('mission-aim');
        await p.click('[data-rate="2"]');
        await p.getByText('Миссия пройдена',{exact:false}).first().waitFor({timeout:35000}).catch(async e=>{
          console.log(await p.evaluate(()=>window.lab.report().objects?.slice(2,3)));throw e
        });
        await shot('aim-win');console.log(await p.innerText('#modalBody'));
      }
    }
  }
  await p.waitForFunction(()=>localStorage.getItem('kinetica_memory_v1'),null,{timeout:15000});
  const memory=()=>p.evaluate(()=>localStorage.getItem('kinetica_memory_v1'));
  const saved=await memory();
  await p.reload();await p.waitForFunction(()=>window.lab?.ready);
  assert.equal(await memory(),saved);console.log('memory',saved);
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
