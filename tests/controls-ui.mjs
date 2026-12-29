import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
const p=await browser.newPage({viewport:{width:1366,height:768},hasTouch:true});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const key=k=>p.keyboard.press(k),state=()=>p.evaluate(()=>lab.report());
const idle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
const focus=()=>p.evaluate(()=>document.activeElement.dataset.item||document.activeElement.id||document.activeElement.tagName);
try{
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await p.waitForFunction(()=>window.lab?.ready);
  await key('Space');assert((await state()).paused);
  await key('Tab');const first=await focus();assert.notEqual(first,'BODY');
  await key('Tab');assert.notEqual(await focus(),first);await key('Shift+Tab');assert.equal(await focus(),first);
  await key('k');assert.equal(await focus(),'crate');
  await key('Space');assert.equal(await focus(),'view');assert((await state()).paused);
  await key('ArrowLeft');await key('PageUp');await key('Escape');
  assert.equal(await focus(),'crate');assert.equal((await state()).parts.length,7);
  await key('Enter');await key('ArrowLeft');await key('PageUp');await key('Enter');
  const start=await state();
  assert.equal(start.parts.length,8);assert.equal(start.parts[7].type,'crate');assert.equal(await focus(),'crate');
  assert(start.parts[7].pos[1]>.55);await key('Control+z');assert.equal((await state()).parts.length,7);

  // Имитация мыши и касания. Невидимый силуэт не сохраняет предыдущую позицию.
  await p.mouse.move(550,530);await key('1');await p.mouse.move(429,88);await p.mouse.click(429,88);
  assert.equal((await state()).parts.length,7);await key('Escape');
  for(const device of ['keyboard','mouse','touch']){
    await key('1');await p.mouse.move(550,530);await p.mouse.click(550,530);
    const slider=p.locator('#mass');await slider.scrollIntoViewIfNeeded();
    const box=await slider.boundingBox(),x=box.x+box.width*.64,y=box.y+box.height*.5;
    if(device==='keyboard'){await slider.focus();await key('ArrowRight');await key('ArrowRight')}
    else if(device==='mouse'){await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+18,y,{steps:5});await p.mouse.up()}
    else await p.touchscreen.tap(x,y);
    assert.notEqual((await state()).parts[7].mass,65,device);
    await key('Control+z');assert.equal((await state()).parts[7]?.mass,65,device);
    for(let i=0;i<3;i++)await key('r');
    await key('Control+z');assert.equal((await state()).parts.length,7,'отказ поворота не попадает в историю');
  }
  await p.click('#alive');await p.click('#pause');
  await p.waitForFunction(()=>document.querySelector('#thoughts b'),null,{timeout:15000});
  await p.click('#pause');
  await p.evaluate(()=>lab.look(-10,1,-10,4,.2,.3));
  await p.locator('#locateBot').click({timeout:5000});
  await p.waitForSelector('#thoughts',{state:'visible',timeout:5000});
  for(const [width,height] of [[1366,768],[1024,768],[820,590],[768,1024],[1920,1080]]){
    await p.setViewportSize({width,height});await idle();
    const issues=await p.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect();
      const tag=rect('thoughts'),inspect=rect('inspect'),issues=[];
      for(const id of ['brain','drive','power','alive']){
        const box=rect(id);
        if(!box.width||box.top<inspect.top||box.bottom>inspect.bottom)issues.push(id);
      }
      if(!tag.width||tag.x<0||tag.y<0||tag.right>innerWidth||tag.bottom>innerHeight)issues.push('thoughts');
      for(const id of ['inspect','toolbar','rack','radio']){
        const box=rect(id);
        if(Math.min(box.right,tag.right)>Math.max(box.left,tag.left)&&
           Math.min(box.bottom,tag.bottom)>Math.max(box.top,tag.top))issues.push('overlap '+id);
      }
      return issues;
    });
    assert.deepEqual(issues,[],width+'×'+height+' '+issues.join(', '));
  }
  // Удаление именно цели останавливает заказ. Игрок сам выбирает замену.
  await p.setViewportSize({width:1366,height:768});
  await p.click('#restart');await p.click('#pause');
  await p.evaluate(()=>{
    const d=lab.snapshot();d.parts=d.parts.slice(0,2);lab.restore(d);
    for(const x of [-2,2])lab.spawn('crate',x,.46,6);
    lab.spawn('beam',0,.14,7);
    lab.look(0,1,6,9,0,.8);
  });
  const pick=async (x,y,z,type)=>{
    await p.evaluate(()=>lab.look(0,1,6,9,0,.8));
    await idle();const xy=await p.evaluate(pos=>lab.project(...pos),[x,y,z]);
    await p.mouse.click(...xy);assert.equal(await p.evaluate(()=>lab.selected()?.type),type);
  };
  await pick(-2,.46,6,'crate');await p.click('#orderPart');await p.click('#do-paint');await p.click('#pause');
  await pick(-2,.46,6,'crate');await key('Delete');
  assert.equal(await p.evaluate(()=>lab.mind.retry?.action),'paint');
  await pick(0,.14,7,'beam');await p.click('#orderPart');
  assert.equal(await p.locator('#retryPart').count(),0);await p.click('#close');
  await pick(2,.46,6,'crate');await p.click('#orderPart');
  assert(!(await state()).parts.find(o=>o.type==='crate').paint);
  await p.click('#retryPart');await p.click('[data-rate="2"]');
  await p.waitForFunction(()=>lab.objects.some(o=>o.type==='crate'&&o.paint),null,{timeout:21000});
  assert.equal(await p.evaluate(()=>lab.mind.retry),null);
  assert.deepEqual(errors,[]);
  console.log('Controls OK: Tab, keyboard build, ghost, keyboard/mouse/touch undo, find K-01 and five viewports');
}finally{await browser.close()}
