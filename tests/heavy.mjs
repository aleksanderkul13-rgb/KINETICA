// Мотор и колесо по полтонны на полных оборотах. Робот подходит, глушит, двигает, толкает, притягивает.
import assert from 'node:assert/strict';
import {V,Q,v,updateDrive} from '../src/physics.js';
import {createSim} from './bench.mjs';
function beast(seed,mass=500){
  const s=createSim({seed,at:new V(6,.025,-5)});
  const m=s.spawn('motor',new V(8,.9,3),new Q(),{mass}),w=s.spawn('wheel',new V(8.48,.9,3),new Q(),{mass});
  m.rpm=240;updateDrive(s.connect(m,w,'hinge',v(w.body.translation()),'x'));
  for(let i=0;i<60;i++)s.step();
  return {s,m,w};
}
for(const [act,need] of [['move',1.8],['throw',1.2],['pulse',.9],['magnet',.8]]){
  const {s,m,w}=beast(1);s.mind.order(act,m);let from,near=99;
  for(let i=0;i<30*60&&(i<60||s.mind.heavy.active);i++){
    s.step();if(s.mind.heavy.run?.phase==='charge')from??=v(m.body.translation());
    near=Math.min(near,v(s.robot.body.translation()).distanceTo(v(m.body.translation())));
  }
  const gone=from?v(m.body.translation()).distanceTo(from):0;
  console.log(act,'сдвиг',gone.toFixed(1)+' м',s.mind.log[0]);
  assert(!m.active,'сначала заглушить');assert(near<5,'подойти');assert(gone>need,act+': не сдвинул');
  assert(s.links.length===1,'не разбирать без просьбы');assert(!s.falls);s.free();
}
{ // Без приказа: увидел дикую машину и успокоил её.
  const {s,m}=beast(2);s.mind.configure({on:true});for(let i=0;i<25*60&&m.active;i++)s.step();
  assert(!m.active,'дикая машина всё ещё носится');s.free();
}
{ // Одиночный груз в полтонны тоже поддаётся.
  const s=createSim({seed:3,at:new V(6,.025,-5)}),o=s.spawn('crate',new V(8,.46,-1),new Q(),{mass:500}),p=v(o.body.translation());
  s.mind.order('move',o);for(let i=0;i<20*60&&(i<60||s.mind.heavy.active);i++)s.step();
  assert(v(o.body.translation()).distanceTo(p)>1.5);s.free();
}
console.log('Heavy OK');
