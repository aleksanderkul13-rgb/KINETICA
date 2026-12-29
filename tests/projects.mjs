// Затеи: уборка, кегли, укрытие. И никаких пружин в свободной жизни.
import assert from 'node:assert/strict';
import {V} from '../src/physics.js';
import {createSim,workshop} from './bench.mjs';
function play(id,parts,danger){
  const s=createSim({seed:7,at:new V(4,.025,-4)});
  for(const [t,x,y,z] of parts)s.spawn(t,new V(x,y,z));
  for(let i=0;i<60;i++)s.step();
  s.mind.configure({on:true});s.step();
  assert(s.mind.projects.begin(id,0,danger),id+' не началась');
  const {run}=s.mind.projects;let n=0;
  while(s.mind.projects.active&&n++<130*60)s.step();
  console.log(id,Math.round(n/60)+' с',s.mind.log[0]);
  return {s,run};
}
{
  const {s,run}=play('tidy',[['crate',5,.46,-7],['motor',7,.6,-2],['gyro',4,.4,4],['wheel',8,.6,3],['pillar',-5,.95,5]]);
  assert(run.moved>=2);
  assert(s.objects.filter(o=>Math.abs(o.body.translation().x)>11).length>=2,'детали у стены');s.free();
}
{
  const {s,run}=play('pins',[['pillar',6,.91,-1],['pillar',9,.91,-4],['motor',2,.6,-8],['crate',6,.46,-8]]);
  assert(run.thrown,'бросок состоялся');s.free();
}
{
  const danger=new V(10,1,-4),{s,run}=play('shelter',[['crate',7,.46,-4],['crate',4,.46,-8],['crate',8,.46,-7]],danger);
  assert(run.moved>=2&&!s.falls);s.free();
}
{
  const s=workshop(5),seen=new Set();s.mind.configure({goal:false,on:true}); // без большой цели, одни затеи
  for(let i=0;i<150*60;i++){s.step();const r=s.mind.report();for(const x of [r.project,r.play,r.ride&&'ride',r.invention&&'invent'])if(x)seen.add(x)}
  console.log('Свободная жизнь',[...seen],'реплик',new Set(s.mind.log).size);
  assert(seen.size>=2);assert(!s.links.some(l=>l.end),'лишняя подвеска');
  s.free();
}
console.log('Projects OK');
