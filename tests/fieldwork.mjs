import assert from 'node:assert/strict';
import {V,Q} from '../src/physics.js';
import {createSim} from './bench.mjs';
import {safeDrop,across} from '../src/fieldwork.js';
import {buildRover} from '../src/rover.js';
const start=()=>createSim({seed:6,stand:false,at:new V(0,.025,0)});
for(const action of ['move','magnet']){
  const s=start(),cargo=s.spawn('crate',new V(0,.46,2));
  for(let i=0;i<60;i++)s.step();
  s.mind.order(action,cargo);
  let impact=false;
  for(let i=0;i<145;i++){
    s.step();
    for(const body of s.robot.bodies)for(let k=0;k<body.numColliders();k++){
      s.world.contactPair(body.collider(k),cargo.collider,()=>{impact=true});
    }
  }
  console.log(action,impact,s.falls,cargo.body.translation());
  assert(!impact&&!s.falls);
  assert(action==='move'?Math.abs(cargo.body.translation().x)>1:cargo.body.translation().z<1.95);
  s.free();
}
{
  const s=start(),crate=s.spawn('crate',new V(-1.6,.46,0));
  const from=new V(-1.6,1,0),to=new V(.1,1,0);
  const target=safeDrop(s.robot,crate,from,to,s.objects);
  assert(target&&across(from,target,new V())>1.3);
  const other=s.spawn('wheel',new V(6,.53,-4));
  s.mind.order('paint',crate);
  for(let i=0;i<80;i++)s.step(crate);
  assert(!crate.paint);
  for(let i=0;i<180&&!crate.paint;i++)s.step(other);
  assert(crate.paint,'Unrelated player drag stalled work');
  s.mind.configure({create:false});s.mind.order('cart');
  for(let i=0;i<180;i++)s.step();
  assert.equal(s.objects.length,2);
  s.mind.configure({create:true});
  for(let i=0;i<120&&s.objects.length===2;i++)s.step();
  assert(s.objects.some(o=>o.type==='panel'));
  s.mind.configure({create:false});
  const count=s.objects.length;
  for(let i=0;i<300;i++)s.step();
  assert.equal(s.objects.length,count);
  s.free();
}
{
  const s=start(),target=s.spawn('crate',new V(0,.46,6));
  for(let i=-32;i<=32;i++)if(Math.abs(i)>3)s.spawn('pillar',new V(i*.4,.9,3),new Q(),{fixed:true});
  const obstacle=s.spawn('crate',new V(0,.46,3));
  s.mind.order('paint',target);
  for(let i=0;i<1100&&!target.paint;i++)s.step();
  console.log('clear',obstacle.body.translation(),s.mind.log.slice(0,4));
  assert(target.paint&&Math.abs(obstacle.body.translation().x)>1);
  s.free();
}
for(const speed of [1.5,3]){
  const s=start(),wheel=s.spawn('wheel',new V(3,.52,3));
  wheel.body.setLinvel(new V(0,0,speed),true);
  wheel.body.setAngvel(new V(speed/.52,0,0),true);
  s.mind.configure({on:true});
  for(let i=0;i<100;i++)s.step();
  const chock=s.objects.find(o=>o.type==='custom');
  assert(chock&&chock.fixed&&wheel.body.translation().z<chock.body.translation().z);
  assert(Math.abs(wheel.body.linvel().z)<.5);
  console.log('stop',speed,chock.data.points[0]);
  s.free();
}
for(const auto of [false,true]){
  const s=start();
  if(auto)s.mind.configure({on:true,goal:false}); // без большой цели робот сам решает прокатиться
  else{buildRover(s.spawn,s.connect,new V(5,0,0));s.mind.order('rideTest')}
  const phases=new Set();
  for(let i=0;i<6500;i++){
    s.step();const r=s.mind.report();
    if(r.ride)phases.add(r.ride);
    if(!r.ride&&phases.size)break;
  }
  console.log('drive',auto,s.mind.report().rideDistance,[...phases]);
  assert(phases.has('remote')&&phases.has('ride')&&s.mind.report().rideDistance>.8);
  assert(s.objects.filter(o=>o.type==='motor').every(o=>!o.rpm));
  assert(!s.objects.some(o=>o.type==='crate'&&o.paint));
  s.free();
}
