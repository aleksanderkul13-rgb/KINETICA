// Любой предмет на дороге робот обходит без остановок. Раньше он мог застрять у мяча.
import assert from 'node:assert/strict';
import {V,Q,v,catalog,support} from '../src/physics.js';
import {createSim} from './bench.mjs';
const slow=[];
for(const [n,type] of catalog.entries())for(const lying of [false,true]){
  const s=createSim({seed:n+3,stand:false,at:new V(-3.6,.025,2)}),turn=new Q().setFromAxisAngle(lying?new V(1,0,0):new V(0,1,0),lying?Math.PI/2:n*.7);
  s.spawn(type,new V(lying?-2.4:0,support(type,turn,new V(0,1,0))+.01,2),turn,{active:type==='drone'?false:undefined});
  const goal=s.spawn('crate',new V(4,.46,2));for(let i=0;i<40;i++)s.step();s.mind.order('paint',goal);
  let t=0,idle=0,most=0,p=v(s.robot.body.translation());
  for(;t<1500&&!goal.paint;t++){s.step();const c=v(s.robot.body.translation());if(c.distanceTo(p)>.25){p=c;idle=0}else most=Math.max(most,++idle/60)}
  assert(goal.paint,'не обошёл: '+type);assert(most<(type==='gate'?4.5:2.2), // ворота сначала открывает
    type+' остановил на '+most.toFixed(1)+' с');slow.push([t/60,type]);s.free();
}
slow.sort((a,b)=>b[0]-a[0]);console.log('предметов',catalog.length,'медленнее всего',slow.slice(0,3).map(([t,k])=>k+' '+t.toFixed(1)+' с').join(', '));
console.log('Around OK');
