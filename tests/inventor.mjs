// Полный цикл: цель, идея, проверка, стройка, испытание, исправление, повторное использование, память.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
// Виртуальные часы задают постоянный бюджет пересчёта независимо от загрузки ПК.
let base=0;
const think=()=>base+=.04;
const store=new Map(),storage={getItem:k=>store.get(k)??null,setItem:(k,x)=>store.set(k,x)};
function life(kind,seed,type='crate',mass=65){
  const s=createSim({seed,at:new V(2,.025,6),storage,think});
  const o=s.spawn(type,new V(-4,.5,6),new Q(),{mass});for(let i=0;i<60;i++)s.step();
  s.mind.order('invent:'+kind,o);const seen=new Set();let shots=0;
  let last='',since=0;
  for(let i=0;i<405*60;i++){
    base+=1000/60;s.step();const r=s.mind.report().invention;
    if(!r)break;
    const run=s.mind.inventor.run;
    const progress=[r.phase,run.step,run.tries,r.version,r.shots].join('/');
    if(progress!==last){last=progress;since=i}
    assert(i-since<35*60,kind+' #'+seed+' застрял на этапе '+last);
    seen.add(r.phase);shots=Math.max(shots,r.shots);
  }
  assert(!s.mind.inventor.active,kind+' #'+seed+' не завершил испытание');
  const {list}=s.mind.inventor.book;console.log(kind,[...seen].join('>'),'сработало',shots,'|',s.mind.log[0]);
  assert(s.objects.every(x=>x.fixed||x.body.isDynamic()),'детали не должны зависнуть в воздухе');
  s.free();return {shots,seen,list};
}
// Проверяем разные цели и массы, в том числе задачу без готовой башни.
const runs=[];
for(const [kind,seed,type,mass] of [['lift',4],['throw',5,'ball',8],['throw',7],['lift',7],['topple',4],['throw',12]]){
  runs.push(life(kind,seed,type,mass));
}
{ // Прервать стройку на любом шаге: ничего не висит в воздухе.
  const s=createSim({seed:4,at:new V(2,.025,6),storage,think});
  const o=s.spawn('crate',new V(-4,.5,6));for(let i=0;i<60;i++)s.step();s.mind.order('invent:lift',o);let hung=0;
  for(let i=0;i<90*60&&s.mind.inventor.run;i++){base+=1000/60;s.step();if(s.mind.inventor.run?.phase==='build'&&s.mind.inventor.run.step===2){hung=1;s.mind.order('praise');break}}
  assert(hung,'дошёл до стройки');
  assert(s.mind.inventor.active,'похвала не должна прерывать сборку');
  assert.equal(s.mind.inventor.run.step,2);
  s.mind.configure({on:false});
  assert(!s.mind.inventor.active,'выключение интеллекта останавливает сборку');
  assert(s.objects.every(x=>x.fixed||x.body.isDynamic()),'прерванная стройка зависла');s.free();
}
const good=runs.filter(x=>x.shots);
assert(good.length>=2,'удачных изобретений '+good.length+' из '+runs.length);
assert(good.every(x=>['plan','build','launch','judge'].every(p=>x.seen.has(p))));
assert(Math.max(...good.map(x=>x.shots))>=2,'машиной надо пользоваться, а не только построить');
const book=JSON.parse(store.get('kinetica_inventions_v1'));
assert(book.list.length>=2&&book.list.every(r=>r.name&&r.parts&&r.gene.nodes.length>1),'чертежи в блокноте');
console.log('Inventor OK:',book.list.map(r=>r.name).join(', '));
