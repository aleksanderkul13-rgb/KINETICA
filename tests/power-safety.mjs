import assert from 'node:assert/strict';

// Use the real pause/step buttons without waiting eight wall-clock minutes.
// Keep the default autonomous tasks enabled to catch a spurious restart.
export async function powerSafety(page){
  await page.click('#restart');await page.click('#pause');
  const start=await page.evaluate(()=>lab.snapshot());
  let checked=0;
  for(const floor of [false,true])for(const on of [false,true]){
    for(const react of [false,true])for(const reload of [false,true]){
      const plan=structuredClone(start);
      plan.robot.mind={...plan.robot.mind,on,react,regen:false};
      if(floor){plan.robot.feet=[-6,.025,5.6];delete plan.robot.pose}
      const label=JSON.stringify({floor,on,react,reload});
      await page.evaluate(d=>lab.restore(d),plan);
      await page.click('#power');
      assert.equal(await page.getAttribute('#power','aria-checked'),'false',label);
      for(const ticks of [360,1440]){
        if(ticks===1440&&reload){
          await page.click('#saves');await page.click('#save');
          await page.click('#restart');await page.click('#pause');
          await page.click('#saves');await page.click('#load');
        }
        const state=await page.evaluate(ticks=>{
          const advance=document.getElementById('advance'),r=lab.selected();
          let prev=r.body.translation(),max=0,live=false;
          for(let i=0;i<ticks;i++){
            advance.click();
            const p=r.body.translation();
            max=Math.max(max,Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z));
            prev=p;live||=r.powered;
          }
          const {robot,parts,paused,powered}=lab.report();
          return {max,live,paused,powered,n:parts.length,on:robot.mind.on,react:robot.mind.react};
        },ticks);
        assert(state.paused&&!state.live&&!state.powered&&state.max<1,label+' '+JSON.stringify(state));
        assert.equal(state.n,plan.parts.length,label);
        assert.equal(state.on,on,label);assert.equal(state.react,react,label);
        assert.equal(await page.getAttribute('#power','aria-checked'),'false',label);
      }
      checked++;
    }
  }
  await page.click('#restart');
  console.log('Power lock OK:',checked,'cases, 30 s each');
}
