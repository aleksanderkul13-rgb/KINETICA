import R from '@dimforge/rapier3d-compat';
import {V,Q,createWorld,addBody,dt} from '../src/physics.js';
import {Scene} from 'three';
import {createRobot} from '../src/robot.js';
import {createMind} from '../src/intellect.js';
import {intercept} from '../src/perception.js';
import assert from 'node:assert/strict';

await R.init();
const world=createWorld(),scene=new Scene();
const robot=createRobot({world,scene,position:new V(0,.01,0)});
const objects=[],mind=createMind({robot,objects,links:[],attached:()=>[],kit:{fit(){},flash(){}},gravity:()=>9.81,remember(){}});
const add=(x,y,z,kind='crate')=>{
  const o=addBody(world,kind,new V(x,y,z),new Q(),15,kind==='pillar');
  objects.push(o);return o;
};
const step=(manual=false)=>{
  const move=mind.step(dt,manual,false);
  robot.step(dt,move,mind.yaw,mind.attention);
  world.step();robot.sync();
};
for(let i=0;i<60;i++)step();
const front=add(0,.45,4),rear=add(-1.6,3,-4.5);
for(let i=-6;i<=6;i++)add(i*.4,.9,-2,'pillar');
mind.configure({on:true});
step(true);
assert(mind.eyes.inView.has(front));
assert(!mind.eyes.memory.has(rear));
const old=mind.eyes.memory.get(front).center.clone();
front.body.setTranslation(new V(3,.45,-5),true);
for(let i=0;i<24;i++)step(true);
assert.deepEqual(mind.eyes.memory.get(front).center,old);
assert(!mind.eyes.heard);
let heard=false,turned=false;
for(let i=0;i<65;i++){
  step();
  if(mind.eyes.heard?.kind==='impact')heard=true;
  if(mind.report().status==='Прислушиваюсь'&&Math.abs(robot.yaw)>.2)turned=true;
}
console.log('Hearing',mind.report(),mind.log);
assert(heard&&turned);
mind.notice(front);
assert(!mind.log[0].includes('Груз'));
for(const x of [0,3]){
  const t=intercept(new V(0,1.1,0),new V(),new V(x,.45,7),new V(0,0,-5),[.9,.9,.9],9.81);
  if(!x)assert(t>1&&t<1.6);
  else assert.equal(t,null);
}
mind.reset();assert.equal(mind.eyes.memory.size,0);
robot.dispose();world.free();
