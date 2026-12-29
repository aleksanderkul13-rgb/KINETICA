// База: дом с тяжёлым фундаментом, порядок глав, починка, сохранение, новый вид.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim,worst} from './bench.mjs';
import {validTown} from '../src/dream.js';
let base=0,mark=0;
const off=b=>Math.max(...b.slots.filter(x=>x.o&&!x.free&&!x.landed).map(x=>v(x.o.body.translation()).distanceTo(x.p.clone().applyQuaternion(b.turn).add(b.at))));
const s=createSim({seed:2,at:new V(2,.025,6),think:()=>base+performance.now()-mark}),d=s.mind.dream,step=()=>{base+=16.67;mark=performance.now();s.step()};
const until=(sec,test)=>{for(let i=0;i<sec*60;i++){step();if(test())return i/60}return null};
for(let i=0;i<40;i++)step();s.mind.order('dream:rocket');step();
assert.equal(d.goal.id,'home','до ракеты сначала нужен дом');
const t=until(260,()=>d.has('home'));assert(t,'дом не построен '+JSON.stringify(s.mind.report().dream));
const home=d.find('home');for(let i=0;i<60;i++)s.world.step();
console.log(home.name,'за',t.toFixed(0)+' с, сдвиг',off(home).toFixed(2));assert(off(home)<.32);assert(worst(s.objects.filter(o=>!o.inventing))<.02);
assert(until(30,()=>s.mind.log.some(l=>/Дом, милый|Тепло|Никто не толкается/.test(l))),'зашёл внутрь');assert(s.tech.clock.run,'с домом пошло время');
{ // Сохранить и загрузить: робот помнит, где его постройка.
  const town=JSON.parse(JSON.stringify(d.save(s.objects)));assert(validTown(town,s.objects.length));
  assert(!validTown({list:[{...town.list[0],slots:[{...town.list[0].slots[0],o:9999}]}]},s.objects.length));assert(!validTown({list:[{id:'castle'}]},9));
  s.mind.reset();s.mind.configure({on:true});d.load(town,s.objects);assert(d.has('home'));d.inspect();assert(d.has('home'),'после загрузки всё на месте');assert.equal(d.find('home').name,home.name);
}
{ // Игрок сломал: робот заметил, расстроился, починил.
  until(12,()=>!d.active);const roof=d.find('home').slots.find(x=>x.stage==='Крыша'&&x.data);s.drop(roof.o);s.mind.hurt('push',.5);d.inspect();assert(!d.has('home'),'поломку заметил');
  assert(s.mind.mood.diary.some(x=>/сломали/.test(x.text)));s.mind.mood.feel('praise');s.mind.mood.mood.anger=0;s.mind.order('dream');
  assert(until(60,()=>d.has('home')),'починил');assert(d.log.some(l=>/Починил/.test(l.text)));
}
{ // Перестройка меняет проект только с разрешённым созданием деталей.
  const old=d.find('home').slots.map(x=>x.type+x.p.toArray().map(n=>n.toFixed(1))).join(),left=s.objects.length;
  s.mind.configure({create:false});
  assert.equal(s.mind.order('rebuild:home'),false);assert.equal(s.objects.length,left);assert(d.has('home'));
  s.mind.configure({create:true});
  s.mind.order('rebuild:home');assert(s.objects.length<left-10,'старый разобран');assert(until(240,()=>d.has('home')),'перестроил');
  assert.notEqual(d.find('home').slots.map(x=>x.type+x.p.toArray().map(n=>n.toFixed(1))).join(),old);
}
{ // Выбор существующей постройки означает визит, без закладки новой.
  const count=d.town.length;
  s.mind.order('dream:home');
  assert.equal(d.run.phase,'enjoy');assert.equal(d.town.length,count);
}
s.free();
{
  const sim=createSim({seed:11}),{mind,objects}=sim,base=mind.dream;
  mind.order('praise');assert(!mind.settings.on);
  mind.order('dream:home');
  const home=base.goal,working=base.run;
  assert(working);
  mind.order('dream:rocket');mind.order('praise');
  assert.equal(base.goal,home);assert.equal(base.run,working);
  assert.deepEqual(base.report().route,['home','power','workshop','beacon','rocket']);
  const draft=JSON.parse(JSON.stringify(base.save(objects)));
  assert(validTown(draft,objects.length));assert(draft.list[0].planning);
  assert(!validTown({...draft,choice:'constructor'},objects.length));
  assert(!validTown({...draft,list:[...draft.list,...draft.list]},objects.length));
  mind.configure({create:false});assert(!base.active);
  assert(!base.begin(0));assert.equal(mind.order('dream:rocket'),false);
  mind.reset();assert.equal(base.choice,'auto');
  base.load(draft,objects);
  assert.equal(base.choice,'rocket');assert.equal(base.goal.id,'home');
  assert.deepEqual(base.goal.at.toArray(),draft.list[0].at);
  mind.configure({on:true,create:true});assert(base.begin(0));
  for(let i=0;i<200&&!base.goal.slots;i++)base.tick(1/60);
  assert(base.goal.slots?.length>0,'возвращённый набросок стал проектом');
  sim.free();
}
console.log('Dream OK');
