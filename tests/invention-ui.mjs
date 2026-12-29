import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {effects,lines} from '../src/soundList.js';

export default async function inventUI(page){
  const read=()=>page.evaluate(()=>window.lab.report());
  const press=id=>page.click('#'+id,{timeout:4000});
  const shot=id=>page.screenshot({path:'checks/experiment-'+id+'.jpg',quality:94});
  const menu=async()=>{await press('brain');await press('labMenu')};
  const until=fn=>page.waitForFunction(fn,null,{timeout:26000});
  await page.setViewportSize({width:1280,height:720});
  try{
    await page.waitForTimeout(500);
    await page.click('[data-rate="2"]');
    await menu();await press('brake');
    await until(()=>window.lab.report().lab.stage==='Испытание');
    await shot('test');
    await until(()=>window.lab.report().lab.total>=3&&!window.lab.report().lab.active);
    await shot('finished');
    const end=await read();
    assert(end.audio.plays.spring>0&&end.audio.plays.pulse>0);
    assert(end.links.some(o=>o.kind==='spring'||o.kind==='rope'));
    await menu();await shot('log');
    const file=page.waitForEvent('download');await press('exportLab');
    const download=await file;
    const records=JSON.parse(await readFile(await download.path(),'utf8')).records;
    assert.equal(records.length,3);assert.equal(new Set(records.map(r=>JSON.stringify(r.design))).size,3);
    assert([1,2].includes(records[2].parent));
    console.log('Brake trials',records.map(r=>[r.score,r.floor,r.travel,r.design.edges.length]));
    await page.reload();await until(()=>window.lab?.ready);
    assert.equal((await read()).lab.total,3);
    await page.waitForTimeout(600);await page.click('[data-rate="2"]');
    await menu();await press('swing');
    await until(()=>window.lab.report().lab.total===6&&!window.lab.report().lab.active);
    await menu();await shot('memory');
    await transferCheck(page,press);
    page.once('dialog',d=>d.accept());await press('clearLab');
    assert.equal((await read()).lab.total,0);
    await press('close');await press('restart');
    await menu();await shot('designer');await press('delivery');
    await until(()=>window.lab.report().lab.stage==='Доставка');
    await shot('delivery');
    await until(()=>window.lab.report().lab.total===1&&!window.lab.report().lab.active);
    const cargo=await read();
    console.log('Delivered',cargo.lab,cargo.parts[2].pos,cargo.mind.line);
    assert(cargo.links.some(l=>l.kind==='spring'));
    assert(cargo.parts[2].pos[1]>1.4);
    await shot('delivered');await menu();
    page.once('dialog',d=>d.accept());await press('clearLab');
    await press('close');await press('restart');
    await voiceCheck(page,press,shot);
    if(process.argv.includes('--auto-invent')){
      await press('smart');await page.click('[data-rate="2"]');
      await page.waitForFunction(()=>window.lab.report().lab.active,null,{timeout:26000});
      await until(()=>window.lab.report().lab.total>0);
      await shot('auto');
      await press('drive');
      await page.waitForTimeout(100);
      assert.equal((await read()).lab.active,false);
    }
    console.log('Lab UI OK: real impulse, six trials, reuse, archive, export, reset and voice');
  }catch(e){
    await shot('failed');const s=await read();
    console.log('Lab failure',s.lab,s.mind,s.state,s.feet,s.links.length);throw e;
  }
}

// Реальный журнал подвесок. Проверяем предпросмотр, замену без дублей и возврат старого.
async function transferCheck(page,press){
  const download=async()=>{
    const event=page.waitForEvent('download');await press('exportMemory');
    return JSON.parse(await readFile(await (await event).path(),'utf8'));
  };
  const upload=data=>page.locator('#memoryFile').setInputFiles({
    name:'memory.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  const first=await download();assert.equal(first.version,2);assert.equal(first.records.length,6);
  await upload({...first,version:99});
  await page.waitForFunction(()=>document.getElementById('archiveError')?.textContent.includes('формат'));
  assert.deepEqual(await download(),first);
  // Real journal tails must survive a read-only profile. Reload so an
  // intact in-memory array cannot disguise a failed rollback on disk.
  await upload({...first,records:[]});
  await page.waitForSelector('#applyImport');
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Storage full','QuotaExceededError')}});
  await press('applyImport');
  await page.waitForFunction(()=>document.getElementById('archiveError')?.textContent.includes('Прежний опыт сохранён'));
  await page.reload();await page.waitForFunction(()=>window.lab?.ready);
  await page.click('[data-rate="2"]');await press('brain');await press('labMenu');
  assert.deepEqual(await download(),first,'Read-only import must preserve the entire profile after F5');
  await upload({version:1,records:first.records.slice(0,2)});
  await page.waitForSelector('#applyImport');
  assert.equal(await page.evaluate(()=>lab.report().lab.total),6);
  await press('applyImport');assert.equal((await download()).records.length,2);
  await press('undoMemory');await press('applyImport');
  assert.deepEqual(await download(),first);
  await upload({...first,records:[]});await press('applyImport');
  assert.equal((await download()).records.length,0);
  for(let i=0;i<2;i++){
    await upload(first);await press('applyImport');assert.deepEqual(await download(),first);
  }
  await press('undoMemory');await press('applyImport');
  assert.equal((await download()).records.length,0);
  await upload(first);await press('applyImport');assert.deepEqual(await download(),first);
}

// Check the shipped audio directly. No requests to a speech provider.
async function voiceCheck(page,press,shot){
  const ids=[...Object.keys(effects),...Object.keys(lines).map(id=>'speech-'+id)];
  const clips=await Promise.all(ids.map(id=>readFile('audio/'+id+'.mp3','base64')));
  const missing=await page.evaluate(async clips=>{
    const source=[...document.scripts].map(script=>script.textContent).join('');
    const ctx=new OfflineAudioContext(1,1,44100);
    const bad=[];
    for(const [index,clip] of clips.entries()){
      const buffer=await ctx.decodeAudioData(Uint8Array.from(atob(clip),c=>c.charCodeAt(0)).buffer);
      if(!source.includes(clip)||!buffer.getChannelData(0).some(v=>Math.abs(v)>.01))bad.push(index);
    }
    return bad;
  },clips);
  assert.deepEqual(missing.map(i=>ids[i]),[],'Missing or silent embedded audio');
  await press('brain');await shot('workshop');
  assert.equal(await page.locator('#voiceMenu,#voiceKey,input[type=password]').count(),0);
  await press('close');
  await press('options');
  await shot('sound');
  await page.locator('#effectsVolume').press('Home');
  await page.locator('#voiceVolume').press('End');
  await press('sound');assert((await page.evaluate(()=>window.lab.report())).audio.muted);
  assert.equal(await page.inputValue('#effectsVolume'),'0');
  assert.equal(await page.inputValue('#voiceVolume'),'100');
  await page.locator('#effectsVolume').press('End');
  await press('sound');await press('close');
  await press('smart');await page.evaluate(()=>window.lab.mind.configure({goal:false,invent:false})); // без базы робот начинает с осмотра
  await page.waitForFunction(()=>window.lab.report().audio.plays['speech-ready']>0);
  await page.waitForFunction(()=>window.lab.report().audio.plays.scan>0,null,{timeout:10000});
  const audio=await page.evaluate(()=>window.lab.report().audio);
  assert(audio.plays.boot>0&&audio.plays.step>0);
  assert(!await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.startsWith('http'))));
  // Серво-приводы работают, hazard вытесняет обычную реплику ещё при декодировании.
  await page.evaluate(()=>{
    lab.mind.say('Нашёл свободную плиту.',3,'arrival');
    lab.mind.say('Ухожу с траектории!',3,'collision');
    lab.mind.say('Стоит оглядеться.',3,'study');
  });
  await page.waitForFunction(()=>lab.report().audio.plays['speech-dodge']>0);
  assert.notEqual((await page.evaluate(()=>lab.report().mind.line)),'Стоит оглядеться.');
  await press('brain');await page.selectOption('#verbosity','brief');
  assert.equal(await page.evaluate(()=>lab.mind.settings.verbosity),'brief');
  await page.selectOption('#verbosity','normal');await press('close');
  console.log('Offline sound',audio);
  await press('restart');
}
