// Запускать отдельно от других браузерных серий. Время кадра зависит от GPU
// и частоты экрана. Проверяем нагрузку и корректность мира без порога FPS.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true});
const p=await browser.newPage({viewport:{width:1920,height:1080}});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
const shape=(type,pos,fixed,mass)=>({type,pos,rot:[0,0,0,1],fixed,mass,active:true,rpm:180,gain:100,surface:'standard'});

function scene(blank,kind,count){
  const d=structuredClone(blank);
  for(let ix=-5;ix<=5;ix++)for(let iz=-6;iz<=6;iz++){
    const x=ix*2.15,z=iz*1.94;
    if(Math.hypot(x,z)<4.25||d.links.length>=count)continue;
    const a=d.parts.length;
    if(kind==='hinge'){
      d.parts.push(shape('motor',[x,1.05,z],true,15),shape('wheel',[x+.48,1.05,z],false,12));
      d.links.push({kind,a,b:a+1,pos:[x+.48,1.05,z],axis:'x'});
    }else{
      d.parts.push(shape('crate',[x,3.55,z],true,65),shape('ball',[x,1.25,z],false,8));
      d.links.push({kind,a,b:a+1,pos:[x,3.10,z],end:[x,1.60,z],axis:'x',length:1.04,stiffness:480,damping:3});
    }
  }
  assert.equal(d.links.length,count);
  return d;
}

try{
  await p.goto(new URL('../KINETICA.html?check=1',import.meta.url).href);
  await p.waitForFunction(()=>window.lab?.ready);
  await p.keyboard.press('Space');
  const blank=await p.evaluate(()=>lab.snapshot());
  blank.parts=blank.parts.slice(0,2);blank.links=[];
  const series=[['hinge',115],['spring',60],['spring',115]];
  for(const speed of [1,2])for(const rep of [0,1]){
    for(const [kind,count] of rep?[...series].reverse():series){
      await p.evaluate(d=>{lab.restore(d);lab.look(0,1.25,0,24,.55,.92)},scene(blank,kind,count));
      await p.click('[data-rate="'+speed+'"]');await p.waitForTimeout(900);
      const data=await p.evaluate(kind=>new Promise(resolve=>{
        const target=kind==='spring'?'ball':'wheel',bodies=lab.objects.filter(o=>o.type===target).map(o=>o.body);
        const start=performance.now(),tick=lab.world.tick,frames=[];
        let last=start,kick=-Infinity,active=0;
        function frame(t){
          if(t<=last){requestAnimationFrame(frame);return}
          frames.push(t-last);last=t;
          // Поддерживаем колебания. Перед импульсом проверяем, что тела
          // действительно двигались под действием физики.
          if(lab.world.tick-kick>45){
            kick=lab.world.tick;
            let moving=0;
            for(const body of bodies){
              const v=kind==='spring'?body.linvel():body.angvel();
              if(Math.hypot(v.x,v.y,v.z)>.02)moving++;
              if(kind==='spring')body.setLinvel({x:0,y:v.y>0?1.8:-1.8,z:0},true);
            }
            active=Math.max(active,moving);
          }
          if(t-start<6100){requestAnimationFrame(frame);return}
          const r=lab.report();
          frames.sort((a,b)=>a-b);
          const quantile=q=>+frames[Math.floor(q*frames.length)].toFixed(1);
          resolve({n:r.parts.length,links:r.links.length,rate:r.rate,ms:Math.round(t-start),steps:lab.world.tick-tick,
            hz:+(frames.length*1000/(t-start)).toFixed(1),p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),active,
            valid:r.parts.every(o=>o.pos.every(Number.isFinite)&&o.rot.every(Number.isFinite))});
        }
        requestAnimationFrame(frame);
      }),kind);
      await p.keyboard.press('Space');
      console.log(JSON.stringify({kind,rep,speed,...data}));
      assert.equal(data.n,2+2*count);assert.equal(data.links,count);
      assert.equal(data.rate,speed);assert.equal(data.active,count);
      assert(data.valid&&data.steps>0&&data.hz>0);
    }
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
