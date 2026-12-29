import assert from 'node:assert/strict';
import {V} from '../src/physics.js';
import {cross,express,mutate} from '../src/evolve.js';
import {createSim} from './bench.mjs';

// Один заказ — один физический груз, даже если скрещиваются макеты с двумя посадочными местами.
const g=u=>({nodes:[{t:'panel',p:-1,m:42},{t:'ball',p:0,k:0,f:2,u,w:0,r:0,j:'rest',load:true}]});
const both=cross(g(-.8),g(.8),()=>0);
assert.equal(both.nodes.filter(n=>n.load).length,1);
assert.equal(express({...both,nodes:[...both.nodes,g(.8).nodes[1]]}).filter(i=>i.n.load).length,1);
const piston={nodes:[...g(-.8).nodes,{t:'piston',p:0,k:0,f:2,u:1,w:0,r:0,j:'weld'},{t:'panel',p:2,k:0,f:2,u:0,w:0,r:0,j:'slide'}]};
assert.equal(cross(g(-.8),piston,()=>.93).nodes.at(-1).j,'weld');
assert.doesNotThrow(()=>mutate(g(.4),()=>.01,{allowed:()=>false}));

for(const kind of ['lift','throw','topple','haul']){
  const s=createSim({seed:11,at:new V(2,.025,6)});
  const run=n=>{for(let i=0;i<n;i++)s.step()};
  try{
    const o=s.spawn('crate',new V(-4,.455,6));
    if(kind==='topple'){s.spawn('crate',new V(-4,1.365,6));s.spawn('crate',new V(-4,2.275,6))}
    run(80);s.mind.configure({on:true,create:false,goal:true});s.mind.order('invent:'+kind,o);
    const count=s.objects.length;
    run(185);
    assert.equal(s.objects.length,count);assert(!s.mind.inventor.active);
    assert.equal(s.mind.report().waitingParts,kind==='haul'?'привод':'плита и привод');
    if(kind==='throw'){
      s.mind.order('cancelTower');run(3);
      assert(!s.mind.report().waitingParts);assert(!s.mind.inventor.active);
      s.mind.order('invent:throw',o);
    }
    if(kind==='lift')s.mind.configure({create:true});
    else{
      if(kind!=='haul'){
        s.spawn('panel',new V(3,.09,7));run(48);
        assert.equal(s.mind.report().waitingParts,'привод');
      }
      const m=s.spawn('piston',new V(4,.4,4));m.active=false;
    }
    run(65);
    assert.equal(s.mind.report().waitingParts,'');
    assert.equal(s.mind.report().invention?.kind,kind,'ожидаем автоматическое продолжение '+kind);
    assert.equal(s.mind.settings.create,kind==='lift');
  }finally{s.free()}
}
console.log('Stock OK: one payload, valid support, no stock, cancellation, resupply and auto-resume');
