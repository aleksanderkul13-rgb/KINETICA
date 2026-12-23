import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {createWorld,addBody,V,Q,dt} from '../src/physics.js';
import {createRobot} from '../src/robot.js';
import {sampleMotion} from '../src/dynamics.js';
import {observeThrow} from '../src/guardTrial.js';

await R.init();
function lab(){
  const world=createWorld(),robot=createRobot({world,scene:new Scene(),position:new V(0,.025,0)});
  const palm=i=>new V(0,-.485,0).applyQuaternion(robot.bodies[i].rotation()).add(robot.bodies[i].translation());
  function tick(item){
    robot.step(dt);
    if(item)sampleMotion(item.body);
    world.step();robot.sync();
  }
  for(let i=0;i<90;i++)tick();
  return {world,robot,palm,tick,close(){robot.dispose();world.free()}};
}

// No trial flag, launch message or damage mode. Measure actual impulses
// and palm locations before the first nonzero contact manifold.
for(const s of [-1,1])for(const side of [false,true]){
  const {world,robot,palm,tick,close}=lab();
  const box=addBody(world,'crate',side?new V(3.8*s,2.4,.15):new V(.42*s,1.72,4),new Q(),side?15:10);
  box.body.setLinvel(side?new V(-9*s,0,0):new V(0,2,-9),true);
  const near=s<0?4:9,far=s<0?9:4,start=palm(near).y;
  const phases=new Set(),record=observeThrow(world,robot,box);
  let frame=0,helmet=0;
  for(let i=1;i<=180;i++){
    const lead=palm(near).y,other=palm(far).y;
    tick(box);record.sample(dt);
    phases.add(robot.balance.guard);
    if(!frame)assert.equal(robot.balance.grips,0);
    for(const p of robot.mechanics.parts)world.contactPair(p.collider,box.collider,m=>{
      let j=0;
      for(let k=0;k<m.numContacts();k++)j+=m.contactImpulse(k);
      if(p.index===2)helmet+=j;
      if(j<.01||frame)return;
      frame=i;
      assert.equal(p.index,near);
      assert(lead-start>(side?.25:.45)&&lead>other+.15);
    });
  }
  assert(frame>0&&frame<26&&helmet<(side?.05:14));
  assert.equal(record.first,'Предплечье');
  assert(phases.has('Прикрывается')&&phases.has('Смягчает удар'));
  assert.equal(robot.balance.guard,'');assert.equal(robot.fallen,false);
  close();
}

for(const [x,y,z,dx,dy,dz,blocked] of [[1.5,1.72,4,0,2,-9],[3.8,2.4,2.2,-9,0,0],
  [.42,1.72,4,0,2,9],[0,1.72,-4,0,2,9],[0,1.72,4,0,2,-9,true]]){
  const {world,robot,palm,tick,close}=lab();
  if(blocked)addBody(world,'panel',new V(0,1.85,2),new Q().setFromAxisAngle(new V(1,0,0),Math.PI/2),24,true);
  const box=addBody(world,'crate',new V(x,y,z),new Q(),10);
  box.body.setLinvel(new V(dx,dy,dz),true);
  for(let i=0;i<20;i++){
    tick(box);
    assert.equal(robot.balance.guard,'');
    assert(Math.max(palm(4).y,palm(9).y)<1);
  }
  close();
}
{
  const {world,robot,palm,tick,close}=lab();
  const box=addBody(world,'crate',new V(0,5,0),new Q(),10);
  box.body.setLinvel(new V(0,-6,0),true);
  for(let i=0;i<16;i++)tick(box);
  assert(Math.min(palm(4).y,palm(9).y)>1.75);
  robot.setPower(false);tick(box);assert.equal(robot.balance.guard,'');
  close();
}
for(const s of [-1,1]){
  const {robot,palm,tick,close}=lab();
  robot.push(new V(0,.1,1),4.3);
  for(let i=0;i<20;i++)tick();
  const before=robot.balance.steps;
  robot.push(new V(s,.1,0),3);
  let reach=0,swing=0,replan=0;
  for(let i=0;i<320;i++){
    tick();
    if(i<6)assert(!robot.fallen);
    if(!robot.fallen&&i<15){
      const ankle=robot.bodies[s>0?12:7].translation();
      reach=Math.max(reach,s*(ankle.x-robot.body.translation().x));
      swing=Math.max(swing,s*(palm(4).y-palm(9).y));
      if(robot.balance.phase==='Меняет опору')replan++;
    }
  }
  assert(replan>=6&&reach>.34&&swing>.5&&robot.balance.steps>before);
  assert.equal(robot.state,'Равновесие');
  close();
}
console.log('K-01 reflexes OK: mirrored forearm contacts, helmet, overhead, near misses, cover, power, second step');