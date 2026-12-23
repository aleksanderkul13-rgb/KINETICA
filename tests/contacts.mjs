import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {V,Q,createWorld,addBody,dt,bearing,applyGyro,defaultSettings} from '../src/physics.js';
import {createRobot} from '../src/robot.js';

await R.init();
function setup(y=.01){
  const world=createWorld(),scene=new Scene();
  const robot=createRobot({world,scene,position:new V(0,y,0)});
  function tick(move){
    robot.step(dt,move);
    world.step();
    robot.sync();
  }
  const close=()=>{robot.dispose();world.free()};
  return {world,robot,tick,close};
}

// Shift the leading edge relative to the gait. Both feet must pass the far edge.
for(const z of [.82,1,1.22,1.48,1.75,2.1,2.6]){
  const {world,robot,tick,close}=setup();
  addBody(world,'panel',new V(0,.08,z+.7),new Q(),15,true);
  let maxY=0;
  for(let i=0;i<360;i++){
    tick(new V(0,0,i>=60&&i<198?1:0));
    maxY=Math.max(maxY,robot.body.translation().y);
    assert(!robot.fallen,'stumbled at '+z);
  }
  assert(maxY>1.17&&robot.feet().z>z+1.4);
  assert.equal(robot.balance.contacts,2);
  close();
}

// Diagonal falls used to trigger repeated tucks and rebounds after standing up.
{
  const {robot,tick,close}=setup(.025);
  for(let i=0;i<90;i++)tick();
  const angle=5*Math.PI/4;
  robot.push(new V(Math.sin(angle),.1,Math.cos(angle)).normalize(),5.2);
  let down=false;
  for(let i=0;i<360;i++){
    tick();
    down||=robot.fallen;
    if(i>=330){
      assert.equal(robot.balance.contacts,2);
      assert(!robot.fallen&&Math.abs(robot.body.linvel().y)<.35);
    }
  }
  assert(down);
  close();
}

// In the opening scene a second shove can wedge K-01 between the deck and
// the crates. It must turn its shoulders and find room to get back up.
{
  const {world,robot,tick,close}=setup(.925),settings=defaultSettings();
  const yaw=a=>new Q().setFromAxisAngle(new V(0,1,0),a);
  const base=addBody(world,'base',new V(0,.36,0),new Q(),500,true);
  const deck=addBody(world,'deck',new V(0,.72,0));
  bearing(world,base,deck);
  robot.reset(new V(0,.925,0),.22);
  addBody(world,'crate',new V(-4.3,.46,-1.7),yaw(.15));
  addBody(world,'crate',new V(-5.4,.46,-1.62),yaw(-.04));
  addBody(world,'crate',new V(-5.31,1.38,-1.66),yaw(-.08));
  const push=new V(-.72,.1,-.69).normalize().applyQuaternion(yaw(.41));
  const run=n=>{for(let i=0;i<n;i++){applyGyro(deck.body,settings);tick()}};
  run(120);robot.push(push,2.6);
  run(90);robot.push(push,5.2);
  run(40);assert(robot.fallen);
  run(440);
  assert.equal(robot.state,'Равновесие');
  assert.equal(robot.balance.contacts,2);
  assert(robot.body.translation().y>1&&robot.balance.speed<.35);
  close();
}

// No support means no horizontal propulsion, even under a walk command.
{
  const {world,robot,tick,close}=setup(4);
  const centre=()=>robot.bodies.reduce((c,b)=>c.addScaledVector(b.worldCom(),b.mass()/robot.mass),new V());
  const before=centre();
  for(let i=0;i<30;i++)tick(new V(1,0,0));
  assert.equal(robot.balance.contacts,0);
  assert(!robot.jump());
  const after=centre();
  assert(Math.abs(after.x-before.x)<.001&&after.y<before.y-1);
  assert.equal(world.impulseJoints.len(),12);
  close();
}

// A local impulse must reach the arm before it reaches the opposite side.
{
  const {robot,tick,close}=setup();
  for(let i=0;i<90;i++)tick();
  const arm=robot.bodies[9],other=robot.bodies[4],p=arm.translation();
  const qa=new Q().copy(arm.rotation()),qb=new Q().copy(other.rotation());
  arm.applyImpulseAtPoint(new V(9,0,0),new V(p.x,p.y-.5,p.z),true);
  tick();
  assert(qa.angleTo(new Q().copy(arm.rotation()))>qb.angleTo(new Q().copy(other.rotation()))+.01);
  const saved=robot.poseSnapshot();
  robot.reset(new V(3,.01,0));robot.restorePose(saved);
  assert(robot.poseSnapshot().every((a,i)=>a.every((n,j)=>Math.abs(n-saved[i][j])<.0001)));
  close();
}
console.log('K-01 contacts OK: seven ledges, diagonal fall, narrow gap, free flight, local torque, pose round trip');
