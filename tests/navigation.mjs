import assert from 'node:assert/strict';
import {Scene} from 'three';
import R from '@dimforge/rapier3d-compat';
import {V,Q,createWorld,addBody,dt} from '../src/physics.js';
import {createRobot} from '../src/robot.js';
import {createMind} from '../src/intellect.js';
import {visible,sensor} from '../src/navigation.js';

await R.init();
for(const trial of ['near','far','gate','turn','choice']){
  const world=createWorld(),scene=new Scene(),objects=[];
  const robot=createRobot({world,scene,position:new V(0,.01,0)});
  let painted=false;
  const mind=createMind({robot,objects,links:[],attached:()=>[],kit:{fit(){},flash(){}},
    gravity:()=>9.81,remember(){},paint(o){
      assert(visible(objects,sensor(robot),o),'paint through wall');
      painted=true;
    }});
  function add(type,x,z){
    const fixed=type==='pillar',o=addBody(world,type,new V(x,fixed?.9:.45,z),new Q(),fixed?20:65,fixed);
    objects.push(o);return o;
  }
  const near=trial==='near'||trial==='choice';
  const goal=add('crate',0,near?2:6),wall=[];
  const n=trial==='gate'?32:4;
  for(let i=-n;i<=n;i++)wall.push(add('pillar',i*.4,near?1:3));
  const other=trial==='choice'?add('crate',3.2,0):null;
  const tick=()=>{
    const intent=mind.step(dt,false,false);
    robot.step(dt,intent,mind.yaw,mind.attention);
    world.step();robot.sync();
  };
  for(let i=0;i<60;i++)tick();
  if(other)mind.configure({on:true,style:'test'});
  else mind.order('paint',goal);
  let lateral=0,steps=0,changed=false;
  for(;steps<1000&&!painted;steps++){
    if(trial==='gate'&&steps===320){
      assert(mind.report().blocked&&mind.report().action==='paint');
      for(const o of wall.slice(29,36)){
        mind.forget(o);objects.splice(objects.indexOf(o),1);world.removeRigidBody(o.body);
      }
    }
    if(trial==='turn'&&steps===18){
      const side=Math.sign(mind.path[0].x);
      for(let i=5;i<=14;i++)mind.notice(add('pillar',side*i*.4,3));
    }
    tick();
    const p=robot.body.translation();
    if(other){
      if(steps===20)assert(mind.report().reason);
      if(other.body.linvel().x>5)break;
    }
    if(trial==='turn'&&mind.report().plans>=2)changed=true;
    lateral=Math.max(lateral,Math.abs(p.x));
    if(!near&&trial!=='gate'&&Math.abs(p.z-3)<.1)assert(Math.abs(p.x)>1.8);
  }
  console.log(trial,steps,'ticks',lateral.toFixed(2),'m',mind.report().status,mind.log.slice(0,2));
  if(other)assert(other.body.linvel().x>5&&Math.abs(goal.body.linvel().z)<.1);
  else assert(painted);
  if(trial==='turn')assert(changed);
  if(trial==='gate')assert(steps>320);
  if(trial==='near'||trial==='far')assert(lateral>1.8);
  robot.dispose();world.free();
}
