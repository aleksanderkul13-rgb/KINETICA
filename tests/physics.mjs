import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import {V,Q,createWorld,addBody,bearing,applyGyro,defaultSettings,tilt,makeLink,removeLink,fix} from '../src/physics.js';
await R.init();
function load(gyro){
  const world=createWorld(),s=defaultSettings();
  const base=addBody(world,'base',new V(0,.36,0),new Q(),500,true);
  const deck=addBody(world,'deck',new V(0,.72,0));bearing(world,base,deck);
  const box=addBody(world,'crate',new V(2,1.36,0));
  for(let i=0;i<240;i++){if(gyro)applyGyro(deck.body,s);world.step()}
  console.log(gyro?'Gyro':'Free',tilt(deck),box.body.translation().y);
  assert(gyro?tilt(deck)<7:tilt(deck)>10);
  world.free();
}
load(true);load(false);
const world=createWorld();
const motor=addBody(world,'motor',new V(0,2,0));fix(motor,true);
const wheel=addBody(world,'wheel',new V(.48,2,0));
let shaft=makeLink(world,motor,wheel,'hinge',new V(.30,2,0));
for(let i=0;i<120;i++)world.step();
console.log('rpm',wheel.body.angvel().x*30/Math.PI);
assert(wheel.body.angvel().x>3);
removeLink(world,shaft);
const weld=makeLink(world,motor,wheel,'weld',new V(.30,2,0));
for(let i=0;i<120;i++)world.step();
assert(Math.abs(wheel.body.angvel().x)<.05 && wheel.body.translation().y>1.96);
removeLink(world,weld);
for(let i=0;i<120;i++)world.step();
assert(wheel.body.translation().y<.56);
const gyro=addBody(world,'gyro',new V(3,5,0),new Q().setFromAxisAngle(new V(1,0,0),.7));
for(let i=0;i<240;i++){
  applyGyro(gyro.body,defaultSettings(),gyro.mass/180);world.step();
}
assert(tilt(gyro)<.5&&Math.abs(gyro.body.angvel().x)<.02);
assert(Math.abs(gyro.body.translation().z)<.1);
world.free();
console.log('OK');
