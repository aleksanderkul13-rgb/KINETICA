import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import assert from 'node:assert/strict';
import {createWorld,V,dt} from '../src/physics.js';
import {createRobot} from '../src/robot.js';
import {validDamage} from '../src/mechanics.js';

await R.init();
const world=createWorld(),scene=new Scene(),start=new V(0,.025,0);
const robot=createRobot({world,scene,position:start});
const {mechanics:m}=robot,links=m.parts,forward=new V(0,.1,1);
function run(n,move){
  for(let i=0;i<n;i++){
    robot.step(dt,move);
    world.step();robot.sync();
    for(const p of links)assert(Number.isFinite(p.body.translation().y));
  }
}
function reset(){
  robot.reset(start);
  run(90);
  assert.equal(world.impulseJoints.len(),12);
  assert.equal(world.bodies.len(),13);
  assert.equal(m.broken,0);
}
assert.equal(m.enabled,false);
assert.equal(links.filter(p=>p.ram).length,6);
reset();
robot.strike(2,forward,4000);
run(90);
assert(links.every(p=>!p.health.wear&&!p.health.strain&&!p.loose));
m.enabled=true;
for(const speed of [2.6,4.3,5.2,7.5,8]){
  reset();
  robot.push(forward,speed);
  run(410);
  assert.equal(m.broken,0);
  assert.equal(robot.state,'Равновесие');
  assert(links.every(p=>p.health.wear<1));
}
robot.reset(new V(0,5,0));
run(400);
assert(links.some(p=>p.health.wear>.1)&&!m.broken);
reset();
const ram=links[6].ram;
const stroke=ram.stroke;
run(15,new V(0,0,1));
assert(Math.abs(ram.stroke-stroke)>.002);
assert(Math.abs(ram.pressure)>0&&Math.abs(ram.spring)>0);
m.pump=0;
run(6);
assert.equal(Math.abs(ram.pressure),0);
assert(Math.abs(ram.torque)>.01);
assert(!robot.jump());
m.pump=20;

reset();
robot.strike(6,forward,1100);
run(4);
assert(links[6].health.leak>0&&m.oil<1&&links[6].drive<1&&links[6].joint);
m.enabled=false;
const snapshot=m.save();
run(20);
assert.deepEqual(m.save().links,snapshot.links);
assert.equal(m.oil,snapshot.oil);
m.enabled=true;
reset();
robot.strike(2,forward,3500);
assert(robot.fault&&!robot.jump());
run(150,new V(1,0,0));
assert.equal(m.broken,1);
assert(links[2].loose&&links[2].debris);
assert(robot.fallen&&!robot.jump()&&robot.body.translation().y<.85);
assert(links.every(p=>!p.ram||!p.ram.pressure));
const damage=m.save(),pose=robot.poseSnapshot();
assert(validDamage(damage));
assert(!validDamage({...damage,links:[]}));
assert(!validDamage({...damage,covers:[[90,0,0,0,0,0,0,1]]}));
reset();
m.load(damage);robot.restorePose(pose);
assert(robot.fault&&!robot.jump());
run(15);
assert(links[2].loose&&robot.fallen&&m.broken===1);
reset();
// Catastrophic local blows can eventually dismantle every connection.
// Fracturing one joint must not split the whole model.
for(const p of links.slice(1).reverse()){
  if(!p.joint)continue;
  for(let n=0;n<3&&p.joint;n++){
    robot.strike(p.index,forward,5000);run(7);
  }
  assert(!p.joint,p.label);
}
assert.equal(m.broken,12);
assert.equal(world.impulseJoints.len(),0);
reset();
assert(!robot.fault&&robot.state==='Равновесие'&&links.every(p=>!p.debris));
robot.dispose();
assert.equal(scene.children.length,0);
assert.equal(world.bodies.len(),0);
world.free();
console.log('Damage OK: durability, contact wear, cylinders, leaks, head interlock, persistence, progressive fracture, repair');