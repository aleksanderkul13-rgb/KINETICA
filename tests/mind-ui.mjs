import assert from 'node:assert/strict';

export default async function mindUI(page){
  const read=()=>page.evaluate(()=>window.lab.report());
  const shot=id=>page.screenshot({path:'checks/ai-'+id+'.jpg',quality:94});
  const press=id=>page.click('#'+id,{timeout:4000});
  const until=fn=>page.waitForFunction(fn,null,{timeout:11000});
  const order=async id=>{await press('orderPart');await press('do-'+id)};
  const place=async (num,x,y)=>{
    await page.keyboard.press('Digit'+num);
    await page.mouse.move(x,y);
    await page.mouse.click(x,y);
  };
  await page.setViewportSize({width:1280,height:720});
  try{
    await page.waitForTimeout(500);
    assert.equal((await read()).robot.mind.on,false);
    await press('saves');await press('hearingTrial');
    await until(()=>window.lab.report().mind.status==='Прислушиваюсь');
    assert((await read()).mind.senses.muffled);
    await shot('heard');
    await until(()=>window.lab.report().mind.status==='Ищу источник звука');
    await shot('listening');
    await until(()=>window.lab.report().mind.scans>0);
    console.log('After noise',(await read()).mind);
    assert((await read()).mind.lastScan.includes('Груз'));
    await press('restart');
    await press('saves');await press('routeTrial');
    await until(()=>window.lab.report().mind.status.includes('Обход'));
    await shot('route');
    await until(()=>Math.abs(window.lab.report().feet[0]+6)>2);
    assert(!(await read()).parts.at(-1).paint);
    await shot('corner');
    await until(()=>window.lab.report().parts.at(-1).paint==='ocean');
    await shot('painted');
    await press('restart');
    await press('smart');await page.evaluate(()=>window.lab.mind.configure({goal:false,invent:false})); // здесь проверяются поручения, а не база
    await page.click('[data-rate="2"]');
    await until(()=>window.lab.report().mind.scans>0);
    await shot('scan');
    await press('drive');
    assert((await read()).driver);
    await page.keyboard.press('v');
    await press('restart');
    await press('brain');await shot('workshop');
    await press('tower');
    await until(()=>window.lab.report().mind.builds>0);
    await shot('tower');
    assert((await read()).links.some(l=>l.kind==='weld'));
    await press('restart');
    await press('brain');
    // Проверяем запрос деталей у игрока. При автосоздании робот сразу изготовит их сам.
    if(await page.getAttribute('#fabricate','aria-checked')==='true')await press('fabricate');
    assert.equal(await page.getAttribute('#fabricate','aria-checked'),'false');
    await press('axle');
    await until(()=>window.lab.report().mind.request==='axle');
    await shot('request');
    await place(6,705,424);
    await place(5,539,414);
    await until(()=>window.lab.report().links.some(l=>l.kind==='hinge'));
    await shot('axle');
    await press('restart');
    await press('brain');await press('stabilizerJob');
    await page.waitForSelector('[data-item="panel"].wanted',{timeout:3000});
    // Сохраняем именно выданные детали, независимо от порядка их создания и сварки.
    await page.evaluate(()=>{window.gyroProbe={initial:new Set(lab.objects),start:lab.world.tick,events:[]}});
    for(const [type,button,x,y] of [['panel',3,768,423],['gyro',7,536,414]]){
      await place(button,x,y);
      assert(await page.evaluate(type=>{
        const p=window.gyroProbe,o=lab.selected();
        if(o?.type!==type||p.initial.has(o))return false;
        p[type]=o;return true;
      },type),'Не удалось поставить '+type);
    }
    try{
      await page.waitForFunction(()=>{
        const p=window.gyroProbe,{panel,gyro}=p,t=(lab.world.tick-p.start)/60;
        const {action,status,reason,request,blocked}=lab.mind.report();
        const contact=!!panel.collider.contactCollider(gyro.collider,.03);
        const joined=lab.links.some(l=>l.kind==='weld'&&
          (l.a===panel&&l.b===gyro||l.b===panel&&l.a===gyro));
        const key=JSON.stringify({action,status,reason,request,blocked,contact,joined});
        if(key!==p.last){p.events.push([+t.toFixed(2),JSON.parse(key)]);p.last=key}
        if(t>36)throw Error('Не удалось проверить платформу за 36 игровых секунд');
        if(!joined)return false;
        if(!p.kick){
          panel.body.applyTorqueImpulse({x:12,y:0,z:0},true);
          p.kick=lab.world.tick;return false;
        }
        const {x,z}=panel.body.rotation(),w=panel.body.angvel();
        p.tilt=Math.acos(Math.max(-1,1-2*(x*x+z*z)))*180/Math.PI;
        p.speed=Math.hypot(w.x,w.z);
        return lab.world.tick-p.kick>=90&&gyro.active&&p.tilt<8&&p.speed<.5;
      },null,{timeout:35000});
    }finally{
      console.log('Гироплатформа',await page.evaluate(()=>{
        const {events,tilt,speed}=window.gyroProbe;delete window.gyroProbe;
        return JSON.stringify({events,tilt,speed});
      }));
    }
    await shot('stabilized');
    await page.keyboard.press('i');await press('fabricate');await press('close');
    await press('restart');
    await press('smart');await page.evaluate(()=>window.lab.mind.configure({goal:false,invent:false})); // здесь проверяются поручения, а не база
    await place(1,733,415);
    await until(()=>window.lab.report().mind.scans>0);
    await press('paintPart');await page.click('[data-hue="red"]');
    assert.equal((await read()).parts.at(-1).paint,'red');
    await order('break');
    await until(()=>window.lab.report().parts.some(p=>p.fragment));
    await shot('cut');
    await press('undo');
    assert.equal((await read()).parts.at(-1).paint,'red');
    await press('restart');
    await press('brain');
    await page.selectOption('#module','pulse');
    await page.click('[data-hue="cobalt"]');
    await press('regen');await press('close');
    await shot('kit');
    await press('diagnose');await page.selectOption('#unit','2');
    await page.locator('#hammer').evaluate(el=>{el.value=5000;el.dispatchEvent(new Event('input'))});
    await press('strike');await press('strike');
    await until(()=>window.lab.report().mind.regen>0);
    await shot('regen');
    await until(()=>window.lab.report().mind.regen===0);
    const s=await read();
    assert(s.robot.damage.enabled&&s.robot.damage.links.every(([w,h,t,b])=>!w&&!h&&!b));
    await press('saves');await press('save');await press('restart');
    await press('saves');await press('load');
    assert.deepEqual((await read()).robot.mind,s.robot.mind);
    await press('restart');
    await press('brain');await page.selectOption('#module','pulse');await press('close');
    await page.click('[data-rate="1"]');
    const xy=await page.evaluate(()=>window.lab.project(1.35,.93,1.66));
    await place(1,...xy);
    await press('toRobot');await press('drive');
    await page.waitForTimeout(300);
    const before=(await read()).parts.at(-1).pos;
    const pixel=await page.evaluate(p=>window.lab.project(...p),before);
    await page.mouse.click(...pixel);
    await page.waitForTimeout(90);await shot('pulse');
    const after=(await read()).parts.at(-1).pos;
    assert(Math.hypot(...after.map((n,i)=>n-before[i]))>.25,'manual pulse impulse');
    await page.keyboard.press('v');
    if(process.argv.includes('--patrol')){
      await press('restart');await press('smart');await press('focus');
      await page.click('[data-rate="2"]');
      for(let i=0;i<14;i++){
        await page.waitForTimeout(2200);
        const info=await read();
        console.log(info.mind.style,info.mind.status,info.mind.line,info.feet.map(x=>+x.toFixed(2)),info.state);
      }
      await shot('patrol');
    }
    const audio=(await read()).audio.plays;
    for(const id of ['step','impact','weld','latch','pulse','magnet','cutter','boot','repair','scan','motor','crack','speech-ready']){
      assert(audio[id]>0,'Missing playback: '+id);
    }
    console.log('Mind UI OK: exploration, drive, assembly, request, interest, paint, cut, undo, module, repair, save',audio);
  }catch(e){
    await shot('failed');const s=await read();
    console.log('Mind failure',s.mind,s.state,s.feet,s.selected);
    console.log(s.parts.slice(2).map(o=>[o.type,...o.pos.map(x=>+x.toFixed(2))]));
    throw e;
  }
}
