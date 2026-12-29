// Игра с двумя принтерами в одном месте общей очереди и файл старой версии.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readFileSync as read} from 'node:fs';
import {cap} from '../src/physics.js';

const b=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
const p=await b.newPage({viewport:{width:1600,height:900}});
p.setDefaultTimeout(10000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const click=id=>p.locator('#'+id).click(),key=k=>p.keyboard.press(k);
const wait=fn=>p.waitForFunction(fn,null,{timeout:16000});
const snap=()=>p.evaluate(()=>lab.snapshot());
const look=async()=>{
  await p.evaluate(()=>lab.look(0,1,6.6,8,0,.86));
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
};
const pick=async (pos,type)=>{
  const pt=await p.evaluate(pos=>lab.project(...pos),pos);
  await p.mouse.move(...pt);await p.mouse.click(...pt);
  assert.equal(await p.evaluate(()=>lab.selected()?.type),type);
};
const open=async data=>{
  await click('saves');
  await p.locator('#upload').setInputFiles({name:'scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
};
const save=async()=>{
  const ready=p.waitForEvent('download');await click('saves');await click('export');
  return JSON.parse(read(await (await ready).path(),'utf8'));
};
const part=(type,pos,fixed=true)=>({type,pos,rot:[0,0,0,1],mass:type==='printer'?50:8,fixed,active:true,rpm:45,gain:100,surface:'standard'});
const queue=d=>d.parts.filter(o=>o.job).map(o=>o.job);
try{
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await wait(()=>window.lab?.ready);
  await click('pause');
  const d=await snap();d.parts=d.parts.slice(0,2);d.links=[];
  for(let i=0;i<cap.parts-5;i++)d.parts.push(part('ball',[-12+(i%11)*.75,.355,-11.2+Math.floor(i/11)*.8]));
  for(const x of [-2,2])d.parts.push(part('printer',[x,.8,6]));
  await p.evaluate(d=>lab.restore(d),d);await look();
  for(const x of [-2,2]){
    await pick([x,.8,6],'printer');await p.selectOption('#printWhat','ball');await click('printGo');
  }
  assert.equal(queue(await snap()).length,2);
  await p.click('[data-rate="2"]');
  await wait(()=>lab.objects.some(o=>o.noRoom&&o.job?.t===1));
  await click('pause');
  const atLimit=await save();
  assert.equal(atLimit.parts.length,cap.parts);
  assert.deepEqual(queue(atLimit),[{type:'ball',t:1,owner:'player'}]);
  await click('restart');await click('pause');
  await open(atLimit);await wait(()=>lab.objects.length===232);
  assert.deepEqual(queue(await snap()),queue(atLimit));
  await look();await pick([2,.8,6],'printer');await click('cancelPrint');
  assert.equal(queue(await snap()).length,0);
  await key('Control+z');assert.deepEqual(queue(await snap()),queue(atLimit));

  // Реальный старый файл можно передать как аргумент. По умолчанию строим такой же из снимка.
  const legacy=process.argv[2]?JSON.parse(read(process.argv[2],'utf8')):structuredClone(d);
  if(!process.argv[2])for(const x of [-2,2])legacy.parts.push(part('ball',[x,.485,6.97],false));
  const bad=structuredClone(legacy);bad.parts.at(-1).fixed=true;
  const before=await snap();
  await open(bad);await wait(()=>document.getElementById('toast').textContent.includes('Не удалось прочитать'));
  assert.deepEqual(await snap(),before);
  await open(legacy);await click('rescuePrint');
  const rescued=await snap();
  assert.equal(rescued.parts.length,cap.parts);assert.deepEqual(queue(rescued),queue(atLimit));
  await look();await pick(rescued.parts.at(-1).pos,'ball');await key('Delete');
  assert.equal((await snap()).parts.length,cap.parts-1);
  await click('pause');await wait(()=>lab.objects.length===232&&!lab.objects.some(o=>o.job));
  await click('pause');
  const full=await save();assert(full.parts.at(-1).pos[0]>1);
  await key('Control+z');assert.deepEqual(queue(await snap()),queue(atLimit));
  assert.equal((await snap()).parts.length,cap.parts);
  // Серия нагрузок на стандартную площадку, в том числе старый формат без локальных привязок.
  await click('restart');await click('pause');
  await p.evaluate(()=>lab.look(3,1,4,7,.55,.57));
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await p.click('[data-page="gadgets"]');await p.click('[data-item="piston"]');
  await p.mouse.click(...await p.evaluate(()=>lab.project(3,.012,4)));
  await click('fix');await click('platform');await click('power');
  const advance=async()=>{
    const start=await p.evaluate(()=>lab.world.tick);await p.click('[data-rate="2"]');
    await p.waitForFunction(t=>lab.world.tick-t>120,start);
    await click('pause');
  };
  const stroke=d=>{
    const j=d.links.find(l=>l.kind==='slide');
    return d.parts[j.b].pos[1]-d.parts[j.a].pos[1];
  };
  await advance();
  const extended=await snap(),legacyLift=structuredClone(extended);
  assert(Math.abs(stroke(extended)-1.229)<.02);
  for(const j of legacyLift.links){delete j.slideA;delete j.slideB;delete j.reach}
  await open(legacyLift);await wait(()=>!document.getElementById('modal').open);
  for(let i=0;i<4;i++){
    await advance();assert(Math.abs(stroke(await snap())-stroke(extended))<.015);
    assert.equal((await p.evaluate(()=>document.getElementById('toast').textContent)).includes('Не удалось'),false);
    await click('saves');await click('save');await click('saves');await click('load');
  }
  // Защита снятого двигателя переживает загрузку. Только игрок сознательно
  // возвращает питание. Связь с кнопкой проверяется в devices.mjs.
  await click('restart');await click('pause');
  const trip=await snap(),pos=[0,.6,6];
  trip.parts.push({...part('fan',pos),active:false,rpm:240,cutout:true});
  await open(trip);await wait(()=>!document.getElementById('modal').open);
  await look();await pick(pos,'fan');
  assert.match(await p.innerText('#deviceInfo'),/включи вручную/);
  const exported=await save();
  assert(exported.parts.at(-1).cutout&&!exported.parts.at(-1).active);
  if(await p.isVisible('#close'))await click('close');
  await click('power');const running=(await snap()).parts.at(-1);
  assert(!running.cutout&&running.active);
  await key('Control+z');assert((await snap()).parts.at(-1).cutout);
  assert.deepEqual(errors,[]);
  console.log('Printer OK: two orders, one slot, export, cancel, undo, legacy copy, refusal exact reissue, old piston and four round trips');
}finally{await b.close()}
