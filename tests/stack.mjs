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

// Во время стабилизации последнего ящика игрок меняет стопку.
// Монтаж засчитывается только после повторной проверки настоящих опор.
for(const mode of ['top','middle','missing']){
  const s=createSim({seed:11,stand:false,at:new V(-5,.025,4)}),m=s.mind;
  try{
    for(let i=0;i<3;i++)s.spawn('crate',new V(i*2+.45,.46,6));
    for(let i=0;i<60;i++)s.step();
    m.configure({on:true,goal:false,create:false,invent:false});
    m.order('stackTopple');
    let disturbed=false;
    for(let i=0;i<1800&&!m.report().waitingParts;i++){
      s.step();
      const col=[...s.objects].sort((a,b)=>a.body.translation().y-b.body.translation().y);
      if(!disturbed&&col[2].body.isDynamic()&&col[2].body.translation().y>2.16){
        disturbed=true;
        if(mode==='missing'){s.drop(col[1]);s.spawn('crate',new V(7.5,.46,4))}
        else col[mode==='top'?2:1].body.setTranslation(new V(-3,.46,5.2),true);
      }
      if(m.report().builds)assert.equal(m.inventor.towers().length,1,mode);
    }
    assert(disturbed);assert.equal(m.report().builds,1);
    assert.equal(m.report().waitingParts,'плита и привод');
    assert.equal(s.objects.length,3);
  }finally{s.free()}
}
