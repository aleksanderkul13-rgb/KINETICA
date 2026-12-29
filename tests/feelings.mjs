// Толчки, удары деталью и поломки меняют настроение, а настроение меняет поведение.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
function room(seed=1){
  const s=createSim({seed,at:new V(2,.025,6)});
  for(const [t,x,y,z] of [['crate',5,.46,6],['crate',6.5,.46,4],['crate',6.5,1.37,4],['pillar',0,.91,9],['barrel',-3,.5,7]])s.spawn(t,new V(x,y,z));
  s.mind.mood.traits.bold=.5;s.mind.configure({on:true});for(let i=0;i<5*60;i++)s.step();return s;
}
const shove=(s,k)=>{s.robot.push(new V(Math.sin(k*2),.1,Math.cos(k*2)).normalize(),2.6);s.mind.hurt('push',1)};
{ // Один толчок: раздражён, но не крушит.
  const s=room();shove(s,1);s.step();assert.equal(s.mind.mood.ruling,'anger');assert(!s.mind.mood.raging);
  for(let i=0;i<120;i++)s.step();assert(s.mind.log.some(l=>/толкайся|обижусь|такое|убери/.test(l)),'ответил вслух');s.free();
}
{ // Три толчка подряд: ярость, вещи летят, приказы не слушает, потом остывает.
  const s=room(2),was=s.objects.filter(o=>o.type!=='deck'&&o.type!=='base').map(o=>[o,v(o.body.translation())]);
  for(let k=0;k<3;k++){shove(s,k);for(let i=0;i<70;i++)s.step()}
  assert(s.mind.mood.raging,'должен быть в ярости');let rage=false,calm=0;
  s.mind.order('tidy');assert(/злюсь|толкаться|Сам делай/.test(s.mind.log[0]),'слушается в ярости');
  for(let i=0;i<70*60&&!calm;i++){s.step();if(s.mind.play.active==='rage')rage=true;if(rage&&!s.mind.mood.raging&&s.mind.play.active!=='rage')calm=i/60}
  const thrown=was.filter(([o,p])=>v(o.body.translation()).distanceTo(p)>1).length;
  console.log('ярость: разбросал',thrown,'успокоился через',calm.toFixed(0)+' с');
  assert(rage&&thrown>=3&&calm);s.free();
}
{ // Удар балкой замечает сам, без подсказки игры.
  const s=room(3),p=v(s.robot.body.translation()),b=s.spawn('beam',p.clone().add(new V(2.2,.5,0)),new Q());b.body.setLinvel(new V(-6,1,0),true);
  for(let i=0;i<90;i++)s.step();assert(s.mind.mood.diary.some(d=>/деталью/.test(d.text)),'удар не замечен');assert(s.mind.mood.mood.anger>.2);s.free();
}
{ // Радостный работает быстрее, скучающий медленнее. Похвала лечит злость.
  const s=room(4),m=s.mind.mood;Object.assign(m.mood,{joy:.9,anger:0,bored:0,fear:0,proud:0,curious:0});const fast=m.look.haste;
  Object.assign(m.mood,{joy:0,bored:.9});const slow=m.look.haste;assert(fast>1.2&&slow<.8);
  Object.assign(m.mood,{bored:0,anger:.5});m.feel('praise');assert(m.mood.anger<.2);s.free();
}
console.log('Feelings OK');
