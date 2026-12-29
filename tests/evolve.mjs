// Поиск механизмов с нуля: в коде нет чертежей, только детали и правила. Повторяемая случайность.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {V,Q} from '../src/physics.js';
import {search,express,live} from '../src/evolve.js';
await R.init();
const rng=seed=>{let s=seed*7919;return ()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}};
const base={at:new V(-8,0,-6),turn:new Q().setFromAxisAngle(new V(0,1,0),.4),gravity:9.81,scene:[]},ahead=d=>new V(0,0,d).applyQuaternion(base.turn).add(base.at);
const jobs={
  haul:{...base,kind:'haul',root:{t:'crate',m:65},rest:.455,goal:ahead(5.5),seconds:8},
  throw:{...base,kind:'throw',root:{t:'panel',m:42},rest:.085,load:{t:'crate',m:65},loadRest:.45,goal:ahead(6),radius:1.25,far:2.6,seconds:4},
  lift:{...base,kind:'lift',root:{t:'panel',m:42},rest:.085,load:{t:'crate',m:65},height:1,seconds:5},
  topple:{...base,kind:'topple',anyway:true,root:{t:'panel',m:42},rest:.085,goal:ahead(4.5),seconds:6,scene:[0,1,2,3].map(i=>({type:'crate',pos:ahead(4.5).setY(.455+.905*i),rot:base.turn.clone(),mass:65,tower:true}))}};
const shapes=new Set();
for(const [kind,job] of Object.entries(jobs)){
  let won=0;
  for(const seed of [1,2,3]){
    const s=search({job,rand:rng(seed)});
    while(s.tried<900&&!s.best?.result.done)s.step(()=>false);
    if(!s.best.result.done)continue;
    won++;const items=express(s.best.gene);
    assert(items.some(i=>live.has(i.n.t)),'механизм без привода');
    for(const i of items.slice(1)){ // каждая деталь касается своей опоры
      const h=i.parent;assert(['x','y','z'].every(k=>Math.abs(i.mid[k]-h.mid[k])<i.box[k]+h.box[k]+.031),'сварка по воздуху');
    }
    shapes.add(items.slice(1).map(i=>i.n.t+i.n.j).join());console.log(kind,seed,s.tried+' идей:',items.slice(1).map(i=>i.n.t).join(' '));
  }
  assert(won>=1,kind+': ни одного решения');
}
assert(shapes.size>=6,'решения слишком похожи: '+shapes.size);
console.log('Evolve OK, разных конструкций',shapes.size);
