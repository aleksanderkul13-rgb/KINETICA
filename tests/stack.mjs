import {createSim} from './bench.mjs';
import {V} from '../src/physics.js';
import {stable} from '../src/cart.js';
import assert from 'node:assert/strict';
for(let n=0;n<10;n++){
  const s=createSim({seed:n,stand:false,at:new V(-5,.025,4)});
  const boxes=Array.from({length:4},(_,i)=>s.spawn('crate',new V(i*2,.46,s.rand()*4)));
  assert(!stable([boxes[0]],boxes[1],new V(3,1.35,0),9.81));
  s.mind.order('stack');
  for(let i=0;i<1800&&!s.mind.report().builds;i++)s.step();
  assert.equal(s.mind.report().builds,1);
  for(let i=0;i<600;i++)s.world.step();
  assert(Math.max(...boxes.map(o=>o.body.translation().y))>3);
  s.free();
}
console.log('10/10');
