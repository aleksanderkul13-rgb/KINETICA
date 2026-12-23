import R from '@dimforge/rapier3d-compat';
import assert from 'node:assert/strict';
import {V,Q,createWorld,addBody,makeLink,removeLink,driveBearing,shaftSpeed,rebuildSuspension,configureWorld,
  defaultSettings,v,dt} from '../src/physics.js';
import {pullAtPoint,sampleMotion,renderPose,incomingVelocity,kineticEnergy,windLoad,setSurface} from '../src/dynamics.js';
import {mountedPoint} from '../src/suspension.js';

await R.init();
const point=(body,p)=>v(p).applyQuaternion(body.rotation()).add(body.translation());
function pull(mass,x,gravity=0,n=6){
  const world=createWorld();
  world.gravity=new V(0,-gravity,0);
  const {body}=addBody(world,'beam',new V(0,4,0),new Q(),mass);
  const anchor=new V(x,0,0),goal=new V(x,5,0);
  for(let i=0;i<n;i++){
    pullAtPoint(body,point(body,anchor),goal,dt);
    world.step();
  }
  const speed=body.linvel().y,spin=body.angvel().z,height=body.translation().y;
  assert(kineticEnergy(body)>0);
  for(let i=0;i<6;i++)world.step();
  const free=body.angvel().z;
  world.free();
  return {speed,spin,height,free};
}
const light=pull(1,0),heavy=pull(500,0),left=pull(24,-1.2),right=pull(24,1.2);
assert(heavy.speed>0&&light.speed>heavy.speed&&Math.abs(light.spin)<1e-4);
assert(left.spin< -1&&right.spin>1&&Math.abs(left.spin+right.spin)<.001);
assert(right.free>right.spin*.9&&pull(500,0,9.81,100).height>4.8);

function surface(key){
  const world=createWorld(),obj=addBody(world,'crate',new V(0,3.45,0));
  const b=obj.body;
  setSurface(obj,key);
  let impact=false,bounce=0;
  for(let i=0;i<150;i++){
    world.step();
    if(b.translation().y<.51)impact=true;
    if(impact)bounce=Math.max(bounce,b.linvel().y);
  }
  b.setTranslation(new V(0,.451,0),true);
  b.setRotation(new Q(),true);b.setAngvel(new V(),true);b.setLinvel(new V(4,0,0),true);
  for(let i=0;i<120;i++)world.step();
  const distance=b.translation().x;
  world.free();
  return {bounce,distance};
}
const plain=surface('standard'),rubber=surface('rubber'),ice=surface('ice');
assert(ice.distance>4*plain.distance&&rubber.bounce>plain.bounce+3);

let worst=0;
for(const axis of ['x','y','z']){
  const world=createWorld(),a=addBody(world,'beam',new V(0,8,0),new Q(),1,true);
  const b=addBody(world,'crate',new V(2,8,0),new Q().setFromAxisAngle(new V(0,1,1).normalize(),.7),500);
  const link=makeLink(world,a,b,'hinge',new V(1.3,8,0),axis);
  for(let i=0;i<300;i++){
    world.step();
    for(const j of link.joints){
      worst=Math.max(worst,point(j.body1(),j.anchor1()).distanceTo(point(j.body2(),j.anchor2())));
    }
  }
  assert(worst<.01);
  removeLink(world,link);
  assert.equal(world.bodies.len(),2);
  assert.equal(world.impulseJoints.len(),0);
  world.free();
}
{
  const w=createWorld(),a=addBody(w,'motor',new V(0,5,0),new Q(),15,true);
  const b=addBody(w,'wheel',new V(1,5,0),new Q().setFromAxisAngle(new V(0,1,0),.55));
  const l=makeLink(w,a,b,'hinge',new V(1,5,0));
  for(let i=0;i<100;i++){driveBearing(l);w.step()}
  assert(shaftSpeed(l)>4&&shaftSpeed(l)<5);
  w.free();
}

for(const [kind,mass,length,k,d] of [['rope',50,2,2000,0],['spring',50,2,1500,250],
  ['spring',1,40,15000,0],['spring',500,40,15000,0]]){
  const world=createWorld(),a=addBody(world,'beam',new V(0,7,0),new Q(),1,true);
  const b=addBody(world,'crate',new V(0,5,0),new Q(),mass);
  const l=makeLink(world,a,b,kind,new V(0,6.875,0),'x',{end:new V(0,5.45,0),length,stiffness:k,damping:d});
  for(let i=0;i<300;i++){
    rebuildSuspension(world,l,true);world.step();
    assert(b.body.translation().y>.44&&v(b.body.linvel()).length()<25);
  }
  const gap=mountedPoint(a,l.anchor).distanceTo(mountedPoint(b,l.end));
  if(length===2)assert(Math.abs(gap-length-(kind==='spring'?mass*9.81/k:0))<.003);
  removeLink(world,l);
  assert.equal(b.body.softCcdPrediction(),0);
  world.free();
}

// Shortening an existing cable must wind in without teleporting the weight.
// The temporary CCD override belongs to the last remaining flexible link.
for(const precision of [false,true]){
  const w=createWorld();
  configureWorld(w,{...defaultSettings(),precision});
  const a=addBody(w,'beam',new V(0,9,0),new Q(),15,true);
  const b=addBody(w,'crate',new V(0,1,0),new Q(),500);
  const c=addBody(w,'crate',new V(3,1,0),new Q(),50,true);
  b.body.setSoftCcdPrediction(.03);
  const cable=makeLink(w,a,b,'rope',new V(0,8.875,0),'x',{end:new V(0,1.45,0)});
  const spring=makeLink(w,c,b,'spring',new V(3,1,0),'x',{end:new V(0,1,0)});
  removeLink(w,spring);
  assert(b.body.softCcdPrediction()>.11);
  cable.length=1.75;
  for(let i=0;i<120;i++){
    const y=b.body.translation().y;
    rebuildSuspension(w,cable,true);w.step();
    assert(Math.abs(b.body.translation().y-y)<.23);
  }
  assert(Math.abs(b.body.translation().y-6.675)<.003);
  removeLink(w,cable);
  assert(Math.abs(b.body.softCcdPrediction()-.03)<1e-6);
  w.free();
}

{
  const w=createWorld();
  configureWorld(w,{...defaultSettings(),precision:true,gravity:0});
  assert.equal(w.numSolverIterations,16);assert.equal(w.maxCcdSubsteps,6);
  const body=addBody(w,'crate',new V(0,4,0)).body;
  const from=v(body.translation());
  windLoad(body,[1,1,1],24,dt);sampleMotion(body);
  const speed=body.linvel().x;
  assert(speed>0);
  w.step();
  const end=v(body.translation());
  for(const alpha of [0,.25,.5,.75,1]){
    const node={position:new V(),quaternion:new Q()};
    renderPose(node,body,alpha);
    assert(node.position.distanceTo(from.clone().lerp(end,alpha))<1e-6);
  }
  body.setLinvel(new V(),true);
  assert.equal(incomingVelocity(body,from).x,speed);
  w.free();
}
console.log('Dynamics OK: grip inertia, coverings, hinge gap (mm)',worst*1000,'motor, spring, overload, cable, wind, interpolation');
