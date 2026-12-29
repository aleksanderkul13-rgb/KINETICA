// Мяч, домино, пирамида, ворота, ветер, злость.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
const calm=(s,n=60)=>{for(let i=0;i<n;i++)s.step()};
const until=(s,test,seconds)=>{for(let i=0;i<seconds*60;i++){s.step();if(test())return i/60}};
{
  const s=createSim({seed:1,at:new V(2,.025,6)});s.spawn('ball',new V(5,.4,5));calm(s);s.mind.order('football');
  let kicks=0;until(s,()=>{kicks=Math.max(kicks,s.mind.play.run?.kicks||0);return kicks>=2},60);assert(kicks>=2,'ударил по мячу');s.free();
}
{
  const s=createSim({seed:1,at:new V(2,.025,6)}),row=Array.from({length:5},(_,i)=>s.spawn('pillar',new V(-3+i*1.7,.92,8.5+i%2)));
  calm(s);s.mind.order('domino');until(s,()=>!s.mind.projects.active,120);
  assert(row.filter(o=>o.body.translation().y<.6).length>=4,'домино упало');assert(!s.falls);s.free();
}
{
  const s=createSim({seed:2,at:new V(2,.025,6)}),box=Array.from({length:6},(_,i)=>s.spawn('crate',new V(-4+i*1.7,.46,8.5+(i%2)*1.2)));
  calm(s);s.mind.order('pyramid');until(s,()=>!s.mind.projects.active,150);calm(s,120);
  assert(Math.max(...box.map(o=>o.body.translation().y))>2,'пирамида из трёх рядов');s.free();
}
{ // Заперт в комнате с воротами: открывает их, а не ломает стену.
  const s=createSim({seed:1}),wall=(x,z)=>s.spawn('pillar',new V(x,.91,z),new Q(),{fixed:true});
  for(let i=0;i<9;i++)if(i!==4)wall(6+(i-4)*.42+(i<4?-.75:.75),3);
  for(const x of [3,9])for(let i=0;i<9;i++)wall(x,3+i*.42);
  for(let i=1;i<15;i++)wall(3+i*.42,6.4);
  const g=s.spawn('gate',new V(6,1.11,3),new Q(),{fixed:true});
  s.robot.reset(new V(6,.025,4.8));calm(s,30);s.mind.configure({on:true,invent:false});
  assert(until(s,()=>v(s.robot.body.translation()).z<2.3,25),'вышел через ворота');assert(g.active);s.free();
}
{
  const s=createSim({seed:1,at:new V(2,.025,6)}),f=s.spawn('fan',new V(2,.56,9),new Q().setFromAxisAngle(new V(0,1,0),Math.PI),{active:true,rpm:200,fixed:true});
  calm(s);s.mind.configure({on:true,invent:false});assert(until(s,()=>!f.active,20),'выключил ветер');s.free();
}
{ // Мяч у стены, в углу и среди ящиков: ни разу не застрять надолго.
  for(const [x,z,boxes] of [[11.8,3,0],[11.6,11.6,0],[-6,-11.8,1],[2,11,0]]){
    const s=createSim({seed:3,at:new V(-2,.025,5.2)}),b=s.spawn('ball',new V(x,.4,z));
    if(boxes)for(let i=0;i<4;i++)s.spawn('crate',new V(Math.max(-12.4,Math.min(12.4,x+1.3*Math.cos(i*1.3))),.46,Math.max(-12.4,z+1.3*Math.sin(i*1.3))));
    calm(s,40);s.mind.order('football');let kicks=0,still=0,worst=0,last=v(s.robot.body.translation());
    for(let i=0;i<60*60;i++){
      s.step();const r=s.mind.play.run;if(!r)break;kicks=r.kicks;const p=v(s.robot.body.translation());
      if(p.distanceTo(last)>.25||r.phase==='watch'||r.pull){last=p;still=0}else worst=Math.max(worst,still+=1/60);
      assert(b.body.translation().y>.2,'мяч провалился');
    }
    assert(kicks>=2,'ударов '+kicks+' у '+x+','+z);assert(worst<5,'стоял '+worst.toFixed(1)+' с');s.free();
  }
}
console.log('Games OK');
