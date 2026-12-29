// Робота запирают разными стенами. Он должен выбраться сам.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
import {ways,createBreakout} from '../src/breakout.js';
const turned=a=>new Q().setFromAxisAngle(new V(0,1,0),a);
const center=new V(6,0,-5);
function ring(s,type,n,r,y,o={},floors=1){
  for(let i=0;i<n;i++)for(let k=0;k<floors;k++){
    const a=i*2*Math.PI/n;
    s.spawn(type,new V(center.x+r*Math.sin(a),y+.9*k,center.z+r*Math.cos(a)),turned(a),o);
  }
}
const walls={
  'ящики':s=>ring(s,'crate',10,1.75,.46),
  'башни':s=>ring(s,'crate',10,1.75,.46,{},2),
  'опоры':s=>ring(s,'pillar',14,1.5,.91),
  'щели':s=>ring(s,'pillar',10,1.95,.91,{fixed:true}),
  'закреплено':s=>ring(s,'pillar',14,1.5,.91,{fixed:true})
};
function escape(name,way,seconds=32){
  const old=ways[way]?.base;if(way)ways[way].base=400;
  const s=createSim({seed:3,at:center.clone().setY(.025)}),used=new Set();
  walls[name](s);
  for(let i=0;i<60;i++)s.step();
  s.mind.configure({on:true});
  let out=0;
  for(let i=0;i<seconds*60&&!out;i++){
    s.step();const id=s.mind.report().escape;if(id)used.add(id);
    if(v(s.robot.body.translation()).setY(0).distanceTo(center)>2.7)out=i/60;
  }
  if(way)ways[way].base=old;
  assert(out,name+' '+(way||'')+': робот остался взаперти');
  assert(!s.links.some(l=>l.end),'взаперти не до пружин');
  s.free();return [name,[...used].join('+'),out.toFixed(1)+' с'].join(' ');
}
for(const name of Object.keys(walls))console.log(escape(name));
for(const way of ['gentle','shove','smash'])console.log(escape('ящики',way));
{ // Свободный робот не паникует, а настроение меняет выбор.
  const s=createSim({seed:4,at:center.clone().setY(.025)});
  const b=createBreakout({...s,attached:()=>[],reserved:()=>false,settings:{create:true},gravity:()=>9.81,eyes:s.mind.eyes});
  assert(!b.closed());
  walls['ящики'](s);for(let i=0;i<60;i++)s.step();
  assert(b.closed());
  const first=mood=>{const n={};for(let i=0;i<60;i++){const id=b.choices(mood)[0].id;n[id]=(n[id]||0)+1}return n};
  const calm=first({}),angry=first({anger:.9}),shy=first({fear:.9});
  console.log('спокоен',calm,'сердит',angry,'боится',shy);
  assert(calm.gentle>30&&!angry.gentle&&shy.gentle>50);
  assert(Object.keys(calm).length>1,'выбор не должен быть одинаковым');
  s.free();
}
console.log('Breakout OK');
