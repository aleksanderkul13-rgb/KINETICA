// Поздние главы базы: ракета летает и садится, стадион даёт ворота, машины не таранят постройки, день сменяется ночью.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
let base=0,mark=0;
function world(seed,ready){
  const s=createSim({seed,at:new V(2,.025,6),think:()=>base+performance.now()-mark});s.mind.configure({on:true,invent:false});
  s.mind.dream.load({list:ready.map((id,i)=>({id,name:id,at:[(i%2?1:-1)*9.2,0,i<2?-9.2:0],yaw:0,radius:1,finished:true,opened:true,slots:[],level:2}))},s.objects);
  return {s,d:s.mind.dream,until(sec,test){for(let i=0;i<sec*60;i++){base+=16.67;mark=performance.now();s.step();if(test(i))return i/60}return null}};
}
for(const seed of [3,5]){
  const {s,d,until}=world(seed,['home','power','workshop','beacon']);s.mind.order('dream:rocket');assert(until(110,()=>d.find('rocket')?.flights),'не полетела');
  const b=d.find('rocket'),c=b.slots.find(x=>x.clamp).o.body.translation();console.log(b.name,'высота',b.best.toFixed(1),'снос',Math.hypot(c.x-b.at.x,c.z-b.at.z).toFixed(2));
  assert(b.best>3.5&&!b.flight.crash&&Math.hypot(c.x-b.at.x,c.z-b.at.z)<.6);s.free();
}
{
  const {s,d,until}=world(4,['home']);s.mind.order('dream:stadium');assert(until(110,()=>d.has('stadium')),'стадион');assert(d.net);console.log(d.find('stadium').name);
  until(30,()=>!d.active);assert(d.near(d.find('stadium').at)&&!d.near(new V(0,0,0)),'машинам сюда нельзя');s.free();
}
{ // Телепорт строится парой, и робот проверяет его на себе.
  const {s,d,until}=world(6,['home','power','workshop']);s.mind.order('dream:pads');assert(until(120,()=>d.has('pads')));assert.equal(d.find('pads').slots.filter(x=>x.type==='teleport'&&x.o).length,2);
  assert(until(40,()=>s.objects.some(o=>o.jumps>0)),'прыгнул');s.free();
}
console.log('Base OK');
