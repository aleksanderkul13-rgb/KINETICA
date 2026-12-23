import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {V,Q,createWorld,addBody,makeLink,rebuildSuspension,dt} from '../src/physics.js';
import {customModel} from '../src/sketch.js';
import {createLab,archive} from '../src/invention.js';

await R.init();
let raw='[]';
let seed=11;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const storage={getItem:()=>raw,setItem:(key,value)=>raw=value};
for(const [dx,dy,dz,abort] of [[0,1.5,1,false],[2,1,-1,false],[0,1.5,1,true]]){
  const world=createWorld(),objects=[],links=[];
  const spawn=(type,at,rot,options={})=>{
    const model=options.data&&customModel(options.data);
    const o=addBody(world,type,at,rot,options.mass,options.fixed,model);
    o.size=model?.size;objects.push(o);return o;
  };
  const beam=spawn('beam',new V(3,3,1),new Q(),{fixed:true});
  const load=spawn('crate',new V(0,.45,0),new Q());
  const robot={body:beam.body};
  const lab=createLab({robot,objects,links,storage,kit:{flash(){}},spawn,random,
    attached:o=>links.filter(j=>j.a===o||j.b===o),remember(){},
    conditions:()=>({gravity:9.81,wind:0}),connect(...args){
      const j=makeLink(world,...args);links.push(j);return j;
    }});
  const count=lab.book.records.length;
  assert(lab.start('delivery',()=>{},false,{load,offset:new V(dx,dy,dz)}));
  for(let i=0;i<500&&lab.active;i++){
    if(i===110&&abort)objects.shift();
    lab.tick(dt);
    for(const j of links)rebuildSuspension(world,j,true);
    world.step();
  }
  assert(!lab.active);
  assert.equal(archive(storage).records.length,count+Number(!abort));
  if(!abort){
    const r=lab.book.records.at(-1);
    console.log(r.idea,r.drafts.length,links.length);
    assert(r.miss<r.baseline&&r.pass);
    assert(new Set(r.drafts.map(d=>d.design.edges.length)).size>=4);
    assert.equal(links.length,r.design.edges.length);
    assert(r.drafts.some(d=>d.design.edges.some(e=>e.reuse===0)));
  }else assert.equal(links.length,0);
  world.free();
}
