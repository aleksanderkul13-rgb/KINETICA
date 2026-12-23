import assert from 'node:assert/strict';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {V,Q,createWorld,addBody,dt,makeLink} from '../src/physics.js';
import {makeModel} from '../src/models.js';
import {createRobot} from '../src/robot.js';
import {createMind,validMind} from '../src/intellect.js';
import {equipment,paint,clearPaint} from '../src/equipment.js';

await R.init();
const world=createWorld(),scene=new T.Scene();
const robot=createRobot({world,scene,position:new V(0,.01,0)});
const kit=equipment(scene,robot),objects=[],links=[];
const mind=createMind({robot,kit,objects,links,paint,remember(){},gravity:()=>9.81,ground:()=>new V(0,.02,0),
  attached:o=>links.filter(l=>l.a===o||l.b===o),
  split(){throw Error('Unexpected demolition')},
  connect:(...args)=>links.push(makeLink(world,...args))});
function add(x,z){
  const o=addBody(world,'crate',new V(x,.45,z),new Q());
  o.root=makeModel('crate');objects.push(o);return o;
}
const a=add(.3,2),b=add(-1,2.4);
function run(n,manual=false){
  for(let i=0;i<n;i++){
    const move=mind.step(dt,manual,false);
    robot.step(dt,move,mind.yaw,mind.attention);
    world.step();robot.sync();kit.draw(dt);
  }
}
run(60);
assert(validMind(mind.settings)&&validMind(undefined));
assert(!validMind({...mind.settings,style:'__proto__'}));
assert(!validMind({...mind.settings,tool:17}));
const map=o=>{const ids=[];o.root.traverse(n=>{if(n.isMesh)ids.push(n.geometry.uuid)});return ids};
assert.deepEqual(map(a),map(b));
paint(a,'cobalt');assert.notDeepEqual(map(a),map(b));
clearPaint(a);assert.deepEqual(map(a),map(b));
mind.order('axle');run(830);
assert.equal(mind.report().request,'axle','retain order even when other recipes are available');
assert.equal(mind.report().needed,'motor');
assert.equal(links.length,0);
mind.configure({on:true});
mind.order('move',a);run(150);
assert(a.body.translation().x>1.3,'transport');
mind.order('throw',a);
for(let i=0;i<200&&mind.report().action;i++)run(1);
const away=new V().copy(a.body.translation()).sub(robot.body.translation()).setY(0).normalize();
assert(away.dot(a.body.linvel())>6,'release with outward momentum');
mind.configure({on:false,tool:'pulse'});
mind.fire(b);
assert(b.body.linvel().z>4,'pulse');
run(40,true);
mind.configure({tool:'magnet'});
mind.fire(b);
assert(b.body.linvel().z<0,'magnet');
mind.configure({on:true});
mind.order('paint',b);run(60,true);
assert(!b.paint,'manual override');
mind.configure({on:false,regen:true});
robot.mechanics.enabled=true;
robot.strike(2,new V(1,0,0),5000);
robot.strike(2,new V(1,0,0),5000);
run(25);assert(robot.fault);
robot.mechanics.enabled=false;
run(220);assert(robot.fault,'disabled damage freezes repair');
robot.mechanics.enabled=true;
run(300);
assert.equal(robot.fault,'');
assert.equal(robot.mechanics.broken,0);
assert.equal(world.impulseJoints.len(),12);
assert(robot.mechanics.parts.every(p=>!p.debris&&p.health.wear===0));
console.log('Mind OK: configuration, independent finish, move, throw, pulse, magnet, override, repair after head loss');
robot.dispose();world.free();
