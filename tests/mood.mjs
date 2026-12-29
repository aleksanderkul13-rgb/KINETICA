// Разная обстановка вызывает разные реакции. Без падений и повторов подряд.
import assert from 'node:assert/strict';
import {V} from '../src/physics.js';
import {createSim} from './bench.mjs';
import {createMood} from '../src/mood.js';
// F5 before the first event used to reroll the character. Two events
// within five seconds could also leave yesterday's profile on disk.
{
  const kept=new Map();
  let writes=0;
  const storage={getItem:k=>kept.get(k)??null,setItem:(k,v)=>{kept.set(k,v);writes++}};
  const open=random=>createMood({eyes:{},storage,random});
  const first=open(()=>.1);
  const next=open(()=>.9);
  assert.deepEqual(next.traits,first.traits);
  assert.equal(writes,1);
  next.update(.1,false);
  next.grow('inventive');next.feel('push');
  const again=open(()=>.99);
  assert.deepEqual(again.traits,next.traits);
  assert.equal(again.bond,next.bond);
  const size=writes;
  for(let i=0;i<600;i++)again.update(1/60,false);
  assert.equal(writes,size,'Запись без изменений');
  assert.doesNotThrow(()=>createMood({storage:{getItem:()=>null,setItem(){throw Error()}}}).grow('neat'));
  let touched=false;
  createMood({storage:{getItem(){throw Error()},setItem(){touched=true}}});
  assert.equal(touched,false,'Нельзя заменять нечитаемый профиль при запуске');
}
const scenes={
  wind:(s,c)=>{c.wind=6},heavy:(s,c)=>{c.g=20},floaty:(s,c)=>{c.g=4},empty:()=>{},
  tower:s=>{for(let k=0;k<4;k++)s.spawn('crate',new V(6,.46+.9*k,-1.5))},
  crowd:s=>{for(let i=0;i<7;i++)s.spawn('crate',new V(6+2*Math.sin(i*.75-2.2),.46,-5+2*Math.cos(i*.75-2.2)))},
  sulk:(s,c,m)=>{m.mood.anger=.8},scared:(s,c,m)=>{m.mood.fear=.8},dance:(s,c,m)=>{m.feel('done');m.feel('done')},
  hello:(s,c)=>{s.spawn('crate',new V(6,.46,-1));c.eye=new V(8,1.7,-3)},
  ponder:(s,c,m)=>{s.spawn('crate',new V(6,.46,-1));m.mood.bored=.6}
};
for(const [want,setup] of Object.entries(scenes)){
  const s=createSim({seed:2,at:new V(6,.025,-5)}),c={g:9.81,wind:0,eye:new V(6,6,4)},seen=[];
  const {eyes}=s.mind,m=createMood({...s,eyes,gravity:()=>c.g,wind:()=>c.wind,viewer:()=>c.eye});
  setup(s,c,m);s.world.gravity={x:0,y:-c.g,z:0};let last;
  for(let i=0;i<22*60;i++){
    eyes.update(1/60);m.update(1/60,false);if(!m.active)m.choose();
    if(m.active&&m.active!==last)seen.push(m.active);last=m.active;
    const r=m.active&&m.tick(1/60);
    s.robot.step(1/60,r?.move||new V(),r?.turn,r?.attention);s.world.step();s.robot.sync();
    assert(!s.robot.fallen||c.g!==9.81,want+': упал во время реакции');
  }
  console.log(want,seen.join(', '));
  assert(seen.includes(want),want);
  assert(seen.every((x,i)=>x!==seen[i-1]),'повтор подряд');
  s.free();
}
console.log('Mood OK');
