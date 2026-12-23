import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {createWorld,addBody,V,Q,dt} from '../src/physics.js';
import {createRobot} from '../src/robot.js';
import {sampleMotion} from '../src/dynamics.js';
import {observeThrow} from '../src/guardTrial.js';

await R.init();
// All cases use loose crates and an unmodified controller. Only the incoming
// trajectory or the physical surroundings differ.
function run({s=1,yaw=0,wall=0,ledge=false,miss=false,fast=false,off=false,drop=false}={}){
  const world=createWorld();
  const base=new V(0,ledge?1.01:0,0);
  if(ledge)addBody(world,'panel',new V(.38*s,.93,0),new Q(),15,true);
  const position=base.clone().add(new V(0,.025,0));
  const robot=createRobot({world,scene:new Scene(),position});
  const q=new Q().setFromAxisAngle(new V(0,1,0),yaw),inv=q.clone().invert();
  const local=b=>new V().subVectors(b.translation(),base).applyQuaternion(inv);
  if(yaw)robot.reset(position,yaw);
  const pillar=()=>addBody(world,'pillar',new V((wall===1?-.95:-1.28)*s,.9,0),new Q(),15,true);
  if(wall===1)pillar();
  for(let i=0;i<90;i++){robot.step(dt);world.step();robot.sync()}
  const place=new V(s*(miss?1.5:.42),drop?8:1.72,drop?0:6.5);
  const box=addBody(world,'crate',place.applyQuaternion(q).add(base),q,10);
  const velocity=drop?new V(0,-3,0):new V(0,fast?1.75:3.55,fast?-16:-9);
  box.body.setLinvel(velocity.applyQuaternion(q),true);
  const record=observeThrow(world,robot,box);
  const {balance,bodies}=robot;
  const start=local(robot.body),head=local(bodies[2]);
  let pelvis=0,helmet=0,single=0,guard=false,dodged=false,braked=false,impulse=0;
  let previous=start;
  for(let i=1;i<=180;i++){
    if(wall>1&&i===wall)pillar();
    if(off&&i===8)robot.setPower(false);
    robot.step(dt);sampleMotion(box.body);world.step();robot.sync();record.sample(dt);
    if(off&&i>=8){assert(!balance.dodge&&!balance.guard);continue}
    const p=local(robot.body);
    const foot=local(bodies[s===1?7:12]);
    if(drop?local(box.body).y>1.7:local(box.body).z>0){
      pelvis=Math.max(pelvis,s*(start.x-p.x));
      helmet=Math.max(helmet,s*(head.x-local(bodies[2]).x));
      if(balance.contacts===1&&foot.y>.23)single++;
    }
    if(!wall&&!ledge&&!miss&&!fast&&!off){
      assert(p.distanceTo(previous)<.085,'discontinuous step');
      assert(balance.contacts>0,'both feet off floor');
      assert.equal(balance.grips,0);
    }
    previous=p;
    guard||=balance.guard==='Прикрывается';
    dodged||=balance.dodge==='Уклонение';
    braked||=balance.dodge==='Тормозит';
    for(const part of robot.mechanics.parts)world.contactPair(box.collider,part.collider,m=>{
      for(let j=0;j<m.numContacts();j++)impulse+=Math.max(0,m.contactImpulse(j));
    });
  }
  if(!off){
    assert.equal(robot.state,'Равновесие');
    assert.equal(balance.contacts,2);
    assert.equal(world.impulseJoints.len(),12);
    assert.equal(balance.dodge,'');
    if(miss){
      assert(!dodged&&!guard&&record.shift<.04);
    }else if(wall||ledge||fast){
      if(wall>1)assert(dodged&&braked);
      else assert(!dodged);
      assert(guard&&impulse>0);
      assert.equal(record.first,'Предплечье');
      if(!fast)assert(record.helmet<.01);
    }else{
      assert(dodged&&!guard&&single>=3&&balance.steps>=2);
      assert(pelvis>.45&&helmet>.55);
      assert.equal(impulse,0);
      assert.equal(record.first,'Нет контакта');
    }
  }
  robot.dispose();world.free();
}
for(const s of [-1,1]){
  run({s});run({s,yaw:1.04});run({s,wall:1});run({s,wall:9});run({s,ledge:true});
}
run({fast:true});run({miss:true});run({off:true});run({drop:true});
console.log('K-01 evasion OK: sidestep, rotated stance, blocked exit, interruption, ledge, fast throw, miss, power');
