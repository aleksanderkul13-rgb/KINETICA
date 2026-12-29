// Одно место - одна деталь. Кучи из любых предметов, на паузе и на ходу: никто ни в ком не застревает.
import assert from 'node:assert/strict';
import {V,Q,v,catalog,parts} from '../src/physics.js';
import {createSim,worst} from './bench.mjs';
import {fitting,settle,untangle,overlap,pose} from '../src/placement.js';
const up=new V(0,1,0);
let n=0,refused=0,most=0,far=0,ms=0;
for(let seed=1;seed<=14;seed++){
  const s=createSim({seed,at:new V(-9,.025,-9)}),list=[];
  for(let k=0;k<28;k++){ // игрок кликает по верху случайной детали или по полу рядом, время стоит
    const on=list.length&&s.rand()<.75?list[Math.floor(s.rand()*list.length)]:null,type=seed<4?'crate':catalog[Math.floor(s.rand()*catalog.length)];
    const turn=seed%3?new Q():new Q().setFromAxisAngle(up,s.rand()*6),h=on?parts[on.type][1][1]/2+parts[type][1][1]/2:0;
    const p=on?v(on.body.translation()).add(new V((s.rand()-.5)*.8,h+.012,(s.rand()-.5)*.8)):new V(7+(s.rand()-.5)*2.4,parts[type][1][1]/2+.02,(s.rand()-.5)*2.4);
    const t=performance.now(),r=settle(s.world,[{f:fitting(type),p,q:turn}]);ms+=performance.now()-t;n++;
    if(!r.ok){refused++;continue}far=Math.max(far,r.shift.length());list.push(s.spawn(type,p.add(r.shift),turn));
  }
  most=Math.max(most,worst(list));for(let i=0;i<120;i++)s.world.step();most=Math.max(most,worst(list)-.012);s.free();
}
console.log('установок',n,'отказов',refused,'заход до',(most*1000).toFixed(1)+' мм','сдвиг до',far.toFixed(2)+' м','в среднем',(ms/n).toFixed(1)+' мс');
assert(most<.012,'детали зашли друг в друга: '+most);assert(refused<n*.02);assert(ms/n<6);
{ // Старая сцена, где ящики уже один в другом: при загрузке расходятся без взрыва.
  const s=createSim({seed:2,at:new V(-9,.025,-9)}),a=s.spawn('crate',new V(6,.46,0)),b=s.spawn('crate',new V(6.1,.5,.05));
  assert(overlap(s.world,[pose(b)],x=>x===b.body)>.5);assert(untangle(s.world,[b]).ok);s.world.propagateModifiedBodyPositionsToColliders();assert(worst([a,b])<.005);
  let fast=0;for(let i=0;i<90;i++){s.world.step();fast=Math.max(fast,v(a.body.linvel()).length())}assert(fast<.6,'без разлёта '+fast);s.free();
}
{ // Ящик на голову роботу: сдвигается, а не оказывается внутри.
  const s=createSim({seed:3,stand:false,at:new V(5,.025,5)});for(let i=0;i<30;i++)s.step();
  const r=settle(s.world,[{f:fitting('crate'),p:new V(5,.9,5),q:new Q()}]);assert(r.moved&&r.ok&&Math.hypot(r.shift.x,r.shift.z)+Math.abs(r.shift.y)>.4);s.free();
}
console.log('Placement OK');
