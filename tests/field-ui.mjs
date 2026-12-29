import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
try{
  const p=await browser.newPage({viewport:{width:1366,height:768}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await p.waitForFunction(()=>window.lab?.ready);
  await p.click('[data-rate="2"]');
  await p.keyboard.press('i');
  await p.click('#fabricate');
  assert.equal(await p.getAttribute('#fabricate','aria-checked'),'false');
  await p.reload();await p.waitForFunction(()=>window.lab?.ready);
  await p.click('[data-rate="2"]');await p.keyboard.press('i');
  assert.equal(await p.getAttribute('#fabricate','aria-checked'),'false');
  await p.click('#fabricate');await p.click('#rideTest');
  const report=()=>p.evaluate(()=>window.lab.report().mind);
  try{
    await p.waitForFunction(()=>window.lab.report().mind.rideDistance>.3,null,{timeout:110000});
    await p.screenshot({path:'checks/ride.jpg'});
    await p.waitForFunction(()=>!window.lab.report().mind.ride,null,{timeout:25000});
  }finally{const r=await report();console.log(r.status,r.rideDistance,r.line,errors)}
  assert.deepEqual(errors,[]);
}finally{setTimeout(()=>process.exit(process.exitCode||0),1500);await browser.close()}
