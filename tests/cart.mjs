import assert from 'node:assert/strict';
import {createSim} from './bench.mjs';
import {V,v,updateDrive,removeLink} from '../src/physics.js';
for(const x of [6,-6,2]){
  const s=createSim({seed:4,stand:false,at:new V(-3,.025,4)});
  const frame=s.spawn('panel',new V(x,.15,0));
  for(let i=0;i<4;i++){
    s.spawn('motor',new V(i*2-3,.6,-5));
    s.spawn('wheel',new V(i*2-3,.6,-7));
  }
  s.mind.order('cart');
  let removed=false,support=false;
  for(let i=0;i<5400;i++){
    s.step();
    support||=s.objects.some(o=>o.type==='custom');
    if(!removed&&s.links.length===6){
      const l=s.links.find(l=>l.kind==='hinge');
      removeLink(s.world,l);s.links.splice(s.links.indexOf(l),1);removed=true;
      if(x===-6){s.mind.cancelCart();s.mind.order('cart')}
    }
    if(s.links.length===8&&frame.body.isDynamic()&&s.objects.length===9){s.step();break}
  }
  console.log(x,s.links.length,support,removed);
  assert(removed&&s.links.length===8&&support===(x!==2));
  for(let i=0;i<100;i++)s.world.step();
  const start=v(frame.body.translation());
  for(const l of s.links)if(l.drive){l.drive.rpm=60;updateDrive(l)}
  for(let i=0;i<120;i++)s.world.step();
  const travel=Math.abs(start.z-frame.body.translation().z);
  console.log('travel',travel);
  assert(travel>1);
  s.free();
}
// Если под плитой уже есть груз, мотор нельзя вварить в него даже на один кадр.
for(const side of [-1,1])for(const fixed of [true,false]){
  const s=createSim({seed:11,at:new V(5,.025,-6)});
  const center=new V(-.13,1.5,-4.73);
  const old=center.clone().add(new V(side*.78,-1.045,.56));
  const box=s.spawn('crate',old,undefined,{fixed});
  s.spawn('panel',center.clone());s.mind.order('cart');
  for(let i=0;i<60*56&&s.links.length<8;i++){
    s.step();
    for(const o of s.objects)if(o.type==='motor'||o.type==='wheel'){
      assert(!box.collider.contactCollider(o.collider,0),'привод проходит сквозь груз');
    }
  }
  assert.equal(s.links.length,8);
  assert(old.distanceTo(v(box.body.translation()))<.02,'сборка сдвинула соседнюю деталь');
  s.free();
}
