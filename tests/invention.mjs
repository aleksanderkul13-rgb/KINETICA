import R from '@dimforge/rapier3d-compat';
import {createWorld,addBody,makeLink,rebuildSuspension,dt,V} from '../src/physics.js';
import {customModel} from '../src/sketch.js';
import {propose,measure,fabricate,archive} from '../src/invention.js';
import assert from 'node:assert/strict';
await R.init();
function run(d,goal){
 const w=createWorld();
 const api={spawn:(type,at,q,opt)=>addBody(w,type,at,q,opt.mass,opt.fixed,opt.data&&customModel(opt.data)),connect:(...args)=>makeLink(w,...args)};
 const {load,joints}=fabricate(api,new V(),d,[]);
 function step(){for(const j of joints)rebuildSuspension(w,j,true);w.step()}
 for(let i=0;i<66;i++)step();
 const meter=measure(load,goal);
 load.body.applyImpulse(new V(0,0,load.body.mass()*2.9),true);
 for(let i=0;i<162;i++){step();meter.sample(i*dt)}
 const r=meter.result();
 w.free();return r;
}
let seed=829;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
let raw='[]';
const storage={getItem:()=>raw,setItem:(key,value)=>raw=value,removeItem:()=>raw='[]'};
const book=archive(storage);
for(const goal of ['brake','swing']){
 const history=book.records;
 for(let i=0;i<15;i++){
   const {design,parent}=propose(history,goal,9.81,0,random);
   if(i===0)assert.equal(parent,null);
   else{
     const score=Math.max(...history.filter(r=>r.goal===goal).map(r=>r.score));
     assert.equal(history[parent-1].score,score);
   }
   assert(history.every(r=>JSON.stringify(r.design)!==JSON.stringify(design)));
   const result=run(design,goal);
   assert(Number.isFinite(result.score));
   book.add({goal,parent,design,...result,gravity:9.81,wind:0});
 }
 const series=history.filter(r=>r.goal===goal);
 console.log(goal,series.map(r=>r.score));
 if(goal==='brake'){
   assert(!series[0].pass&&series[1].pass);
   assert(series[1].design.edges.some(e=>e.column));
   assert(series[1].tail<series[0].tail);
 }
 assert(new Set(series.map(r=>r.design.count)).size>1);
}
assert.deepEqual(archive(storage).records,book.records);
assert.equal(propose(book.records,'brake',4,0).parent,null);
assert.equal(propose(book.records,'swing',9.81,15).parent,null);
assert(book.clear());assert.equal(archive(storage).records.length,0);
