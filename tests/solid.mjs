// Сваренное - одно тело: дом не растягивается и не дрожит, как его ни дёргай, а робот возвращает его на место.
import assert from 'node:assert/strict';
import {V,Q,v,q,dt,fix} from '../src/physics.js';
import {real} from '../src/rigid.js';
import {pullAtPoint} from '../src/dynamics.js';
import {createSim,worst} from './bench.mjs';
const at=o=>v(o.body.translation()),up=new V(0,1,0);
const tower=(s,x=6,z=0)=>{ // четыре стойки, балки и крыша: сварки замкнуты в кольцо
  const l=[];for(const [i,k] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const a=s.spawn('crate',new V(x+i*1.3,.455,z+k)),b=s.spawn('pillar',new V(x+i*1.3,1.81,z+k));s.connect(a,b,'weld',new V(x+i*1.3,.91,z+k),'x');l.push(a,b)}
  for(const k of [-1,1]){const b=s.spawn('beam',new V(x,2.84,z+k));for(const i of [0,1])s.connect(l[(k<0?0:4)+i*2+1],b,'weld',new V(x+(i*2-1)*1.3,2.71,z+k),'x');l.push(b)}
  for(const k of [-1,1]){const p=s.spawn('panel',new V(x,3.05,z+k*.71));s.connect(l[k<0?8:9],p,'weld',new V(x,2.97,z+k),'x');l.push(p)}
  s.connect(l[10],l[11],'weld',new V(x,3.05,z),'x');return l;
};
const shape=l=>l.flatMap((a,i)=>l.slice(i+1).map(b=>at(a).distanceTo(at(b))));
{ // Рывки мышью за каждую деталь: форма не меняется вовсе, чужое не ломается, стенд на месте.
  const s=createSim({seed:1,at:new V(-9,.025,-9)}),l=tower(s),r0=shape(l);let fast=0;
  assert(l.every(o=>o.body.whole===l[0].body.whole),'одно тело');
  for(const [n,o] of l.entries()){const p=at(o);for(let i=0;i<70;i++){const t=i/60;pullAtPoint(o.body,at(o),p.clone().add(new V(Math.sin(t*4+n)*5,2,Math.cos(t*3)*5-5)),dt);s.world.step();fast=Math.max(fast,v(o.body.linvel()).length())}}
  for(let i=0;i<240;i++)s.world.step();
  const bend=Math.max(...shape(l).map((d,i)=>Math.abs(d-r0[i])));console.log('растяжение',bend.toFixed(4),'скорость до',fast.toFixed(1));assert(bend<.002);assert(fast<13);
  const p=l.map(at);let shake=0;for(let i=0;i<120;i++){s.world.step();shake=Math.max(shake,...l.map((o,i)=>at(o).distanceTo(p[i])))}assert(shake<.02,'дрожит '+shake);
  // Отрезать стойку: остальное по-прежнему целое, отрезанное живёт само.
  const cut=l[1];for(const k of s.links.filter(k=>k.a===cut||k.b===cut))s.detach(k);assert(!cut.body.whole&&l[2].body.whole);
  cut.body.applyImpulse(new V(200,60,0),true);const far=at(l[4]);for(let i=0;i<30;i++)s.world.step();assert(at(cut).distanceTo(p[1])>.3&&at(l[4]).distanceTo(far)<.4);
  s.drop(cut);s.step();s.free();
}
{ // Трос и шарнир держатся за дом, не разваливая его на части.
  const s=createSim({seed:2,at:new V(-9,.025,-9)}),l=tower(s),c=s.spawn('crate',new V(9.5,.46,0)),w=s.spawn('panel',new V(6,1.4,2.2));s.connect(l[3],c,'rope',at(l[3]),'x',{end:at(c)});s.connect(l[5],w,'hinge',new V(4.9,1.4,2.2),'y');
  assert(l.every(o=>o.body.whole));const r0=shape(l);for(let i=0;i<240;i++){pullAtPoint(c.body,at(c),new V(12,3,Math.sin(i/20)*6),dt);s.step()}
  const bend=Math.max(...shape(l).map((d,i)=>Math.abs(d-r0[i])));assert(bend<.002,'трос растянул '+bend);assert(s.links.every(k=>k.kind==='weld'||k.joints.every(j=>j.isValid())));s.free();
}
{ // Бочка вплотную к стене и в проёме стоит спокойно и дом не двигает.
  const s=createSim({seed:3,at:new V(-9,.025,-9)}),l=tower(s);for(const [x,z] of [[6,1.4],[6,0],[7.3,1.95],[5,2]]){
    const b=s.spawn('barrel',new V(x,.5,z)),h=at(l[0]);for(let i=0;i<120;i++)s.step();const p=at(b);let shake=0;for(let i=0;i<120;i++){s.step();shake=Math.max(shake,at(b).distanceTo(p))}
    assert(shake<.01&&at(l[0]).distanceTo(h)<.01,'бочка дрожит '+shake.toFixed(3)+' или толкает дом');s.drop(b)}s.free();
}
{ // Стенд нельзя опрокинуть, даже если в него врезается тонна.
  const s=createSim({seed:4,at:new V(-9,.025,-9)}),deck=s.objects[1];let tilt=0;
  for(let k=0;k<4;k++){const c=s.spawn('crate',new V(2.4,5,k-1.5),new Q(),{mass:500});c.body.setLinvel(new V(-4,-18,0),true)}
  for(let i=0;i<300;i++){s.step();tilt=Math.max(tilt,up.clone().applyQuaternion(deck.body.rotation()).angleTo(up)*57.3)}
  console.log('стенд наклонился до',tilt.toFixed(0)+'°');assert(tilt<26&&at(deck).distanceTo(new V(0,.72,0))<.15);s.free();
}
{ // Дом опрокинули и передвинули: робот поднимает целиком, а новое место запоминает.
  let base=0,mark=0;const s=createSim({seed:2,at:new V(2,.025,6),think:()=>base+performance.now()-mark}),d=s.mind.dream,run=(sec,t)=>{for(let i=0;i<sec*60;i++){base+=16.67;mark=performance.now();s.step();if(t?.())return i/60}return null};
  s.mind.order('dream:stadium');s.mind.order('dream:home');assert(run(200,()=>d.has('home')));run(15,()=>!d.active);const h=d.find('home'),o=h.slots.find(x=>x.o?.body.whole).o,w=real(o.body);
  assert(h.slots.filter(x=>x.o&&!x.free&&!x.loose).every(x=>x.o.body.whole===o.body.whole),'весь дом - одно тело');
  // Иногда дом перекатывается и сам встаёт на место: тогда роняем снова.
  for(let k=0;k<5&&!h.tipped;k++){const b=real(o.body),p=v(b.translation());b.setTranslation(p.setY(p.y+3),true);b.setRotation(new Q().setFromAxisAngle(new V(1,0,k*.4).normalize(),1.6).multiply(q(b.rotation())),true);s.world.tick++;run(12,()=>h.tipped)}
  assert(h.tipped,'заметил');assert(run(80,()=>h.finished&&!h.tipped),'поднял');console.log('дом поднят');assert(worst(s.objects.filter(x=>!x.inventing),s.links)<.02);
  run(6);const from=h.at.clone(),b=real(o.body);b.setTranslation(v(b.translation()).add(new V(-1.5*Math.sign(from.x),.05,0)),true);s.world.tick++;run(5);
  assert(Math.abs(h.at.distanceTo(from)-1.5)<.3,'переезд запомнил '+h.at.distanceTo(from));assert(h.finished||d.active);s.free();
}
console.log('Solid OK');
