// Техника базы: энергия, фонарь, принтер, конвейер, телепорт, дрон. И закон: на занятое место ничего не ставится.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
const at=o=>v(o.body.translation()),flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const lab=(p=new V(-9,.025,-9))=>createSim({seed:1,stand:false,at:p}),run=(s,sec,each)=>{for(let i=0;i<sec*60;i++){s.step();each?.(i)}};
{ // Солнце заряжает, фонарь ночью тратит, пустая сеть светит вполсилы.
  const s=lab(),b=s.spawn('battery',new V(5,.46,0),new Q(),{charge:.2});s.spawn('solar',new V(3,.51,0));const l=s.spawn('lamp',new V(7,.96,0));
  run(s,20);assert(b.charge>.3,'солнце заряжает: '+b.charge);
  const before=b.charge;s.tech.clock.t=.8;run(s,20);assert(b.charge<before,'ночью заряд падает');assert(l.bright>.9);
  b.charge=0;run(s,4);assert(l.bright<.75&&l.bright>.3,'без заряда горит вполсилы '+l.bright);
  const p=s.objects.find(o=>o.type==='solar');s.tech.clock.t=.3;run(s,1);const open=p.output;s.spawn('crate',at(p).add(new V(.1,1.5,.75)),new Q(),{fixed:true});run(s,1);assert(p.output<open*.4,'тень гасит панель');s.free();
}
{ // Принтер выдаёт детали, пока на лотке есть место. Конвейер их увозит.
  const s=lab(),p=s.spawn('printer',new V(4,.66,-2));s.spawn('battery',new V(7,.46,-2),new Q(),{charge:1});run(s,.5);
  assert(s.tech.print(p,'crate'));run(s,5);assert(p.made&&!p.job,'напечатал ящик');assert(flat(at(p.made),new V(4,0,-.93))<.3);
  s.tech.print(p,'crate');run(s,6);assert(p.job&&p.full,'лоток занят, ждёт');
  s.drop(p.made);run(s,1);assert(!p.job,'место освободилось, выдал');s.drop(p.made);
  s.spawn('conveyor',new V(4,.24,.0),new Q().setFromAxisAngle(new V(0,1,0),-Math.PI/2),{rpm:60});run(s,1);
  s.tech.print(p,'crate');run(s,9);assert(at(p.made).z>1.2,'лента увезла ящик: '+at(p.made).z.toFixed(2));s.free();
}
{ // Телепорт: ящик оказывается на второй площадке и не прыгает обратно. Занятый выход не пускает.
  const s=lab(),a=s.spawn('teleport',new V(4,.07,0)),b=s.spawn('teleport',new V(-4,.07,3));run(s,.5);
  const k=s.spawn('crate',new V(4,.6,0));run(s,3);assert(flat(at(k),at(b))<.6,'ящик перенёсся');run(s,3);assert(flat(at(k),at(b))<.6,'и остался');
  const m=s.spawn('barrel',new V(4,.65,0));run(s,3);assert(flat(at(m),at(a))<.6&&a.busy,'выход занят, бочка ждёт');s.free();
}
{ // Робот проходит через телепорт стоя на ногах.
  const s=lab(new V(4,.09,0));s.spawn('teleport',new V(4,.07,0));const b=s.spawn('teleport',new V(-5,.07,3));run(s,4);
  assert(flat(at(s.robot),at(b))<.8,'робот перенёсся '+at(s.robot).toArray().map(n=>n.toFixed(1)));assert.equal(s.falls,0);assert(!s.robot.fallen);s.free();
}
{ // Дрон: облетает башню поверху, приносит деталь, ничего не роняя.
  const s=lab(),d=s.spawn('drone',new V(0,.3,0));for(let i=0;i<4;i++)s.spawn('crate',new V(3,.46+i*.905,0));
  const k=s.spawn('crate',new V(6.5,.46,0));run(s,3);assert(at(d).y>1.2,'взлетел');
  const t=s.tech.fetch(k,new V(-3,.46,2));assert(t);let top=0;run(s,20,()=>{top=Math.max(top,at(d).y)});
  assert(t.done,'донёс');assert(flat(at(k),new V(-3,0,2))<.4,'в точку '+at(k).toArray().map(n=>n.toFixed(2)));assert(top>4,'поверху');
  assert(s.objects.filter(o=>o.type==='crate'&&o!==k).every((o,i)=>Math.abs(at(o).y-.46-i*.905)<.05),'башня цела');
  d.active=false;run(s,4);assert(at(d).y<.6,'выключенный лежит');s.free();
}
console.log('Tech OK');
{ // К-01 переносится целиком. Удаление блокирующей опоры открывает выход один раз.
  const s=lab(new V(-5,.15,4)),fixed={fixed:true};
  const a=s.spawn('teleport',new V(-5,.061,4),new Q(),fixed);
  const b=s.spawn('teleport',new V(5,.061,4),new Q(),fixed);
  const bar=s.spawn('pillar',new V(5,1.022,4),new Q(),fixed);
  run(s,3);
  assert(a.busy&&!a.jumps&&flat(at(s.robot),at(a))<.5);
  s.drop(bar);run(s,3);
  assert.equal(a.jumps,1);assert(!b.jumps&&flat(at(s.robot),at(b))<.5);
  assert.equal(s.falls,0);s.free();
}
{ // Выключение автосоздания приостанавливает только заказ К-01.
  const s=lab(),p=s.spawn('printer',new V(4,.66,-2),new Q(),{fixed:true});
  assert(s.tech.print(p,'ball','robot'));run(s,.5);
  const progress=p.job.t;s.mind.configure({create:false});run(s,5);
  assert.equal(p.job.t,progress);assert(!p.made);s.mind.configure({create:true});run(s,5);
  assert(p.made);s.drop(p.made);
  s.mind.configure({create:false});assert(!s.tech.print(p,'crate','robot'));
  assert(s.tech.print(p,'crate'));run(s,6);assert(p.job.t>.85&&p.job.t<.9,'без сети работает на половинной скорости');
  run(s,1.1);assert(!p.job&&p.made.type==='crate');s.free();
}
