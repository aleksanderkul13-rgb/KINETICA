import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import assert from 'node:assert/strict';
import {V,Q,createWorld,addBody,dt} from '../src/physics.js';
import {createRobot} from '../src/robot.js';
import {supportImpulse} from './impact.mjs';
import {customModel} from '../src/sketch.js';

await R.init();
function setup(y=.025){
  const world=createWorld();
  const robot=createRobot({world,scene:new Scene(),position:new V(0,y,0)});
  function run(frames,observe){
    for(let i=0;i<frames;i++){
      robot.step(dt);
      world.step();
      robot.sync();
      observe?.(robot.balance,i);
    }
  }
  function close(){robot.dispose();world.free()}
  return {world,robot,run,close};
}

// Intermediate render frames must never feed an interpolated pose back
// into the solver or accumulate drift between identical render calls.
{
  const {robot,run,close}=setup(2);
  run(5);
  const before=robot.root.position.clone();
  run(1);
  const after=robot.root.position.clone(),snapshot=robot.poseSnapshot();
  assert(before.y>after.y);
  for(const alpha of [0,.5,.5,1]){
    robot.sync(alpha);
    assert(robot.root.position.distanceTo(before.clone().lerp(after,alpha))<1e-6);
    assert.deepEqual(robot.poseSnapshot(),snapshot);
  }
  close();
}

// A recoverable shove needs loaded steps and a wide counter-swing on
// both sides. Measure the palms relative to their moving shoulders.
for(const direction of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
  const {robot,run,close}=setup();
  run(90);
  const parts=robot.bodies;
  const arms=[3,8].map(i=>({i,lift:0,low:3,high:-3,out:0}));
  robot.push(new V(Math.sin(direction),.1,Math.cos(direction)).normalize(),4.3);
  run(240,(b,i)=>{
    assert(!robot.fallen);
    if(i>=44)return;
    for(const a of arms){
      const fore=parts[a.i+1];
      const palm=new V(0,-.485,0).applyQuaternion(fore.rotation())
        .add(fore.translation()).sub(parts[a.i].translation());
      a.lift=Math.max(a.lift,parts[a.i+4].translation().y);
      a.high=Math.max(a.high,palm.z);a.low=Math.min(a.low,palm.z);
      a.out=Math.max(a.out,Math.abs(palm.x));
    }
  });
  assert(arms.every(a=>a.lift>.3&&a.high-a.low>.6&&a.out>.54));
  assert(robot.balance.steps>=2&&robot.state==='Равновесие');
  close();
}

// Track the physical pelvis through the entire rise, including takeover
// by the standing controller. The previous oscillation exceeded 34 rad/s
// of velocity change on successive solver ticks.
for(const [force,angles] of [[5.2,[0,90,180,270]],[7.5,[0]]]){
  for(const degrees of angles){
    const {world,robot,run,close}=setup();
    run(90);
    const angle=degrees*Math.PI/180;
    robot.push(new V(Math.sin(angle),.1,Math.cos(angle)).normalize(),force);
    const parts=robot.bodies,spin=new V();
    let caught=false,loaded=0,inverted=0,rising=0,peak=0;
    run(420,b=>{
      if(b.phase==='Ловит баланс')caught=true;
      const up=new V(0,1,0).applyQuaternion(parts[1].rotation());
      if(up.y<-.4)inverted++;
      if([3,8].some(i=>supportImpulse(world,robot,parts[i])>0))loaded++;
      assert.equal(supportImpulse(world,robot,parts[2]),0);
      const next=parts[0].angvel();
      if(robot.state==='Подъём'){
        rising++;
        peak=Math.max(peak,spin.distanceTo(next));
      }
      spin.copy(next);
    });
    assert(caught&&rising>50&&peak<13,'failed recovery or excessive pelvic oscillation');
    assert.equal(robot.state,'Равновесие');
    if(force===7.5)assert(loaded>=2&&inverted>=10,'no loaded shoulder roll');
    else assert(inverted===0&&robot.balance.steps>0);
    close();
  }
}

// Start 5 cm off the floor to isolate immediate airborne protection from
// the grounded stepping response. A torso motor alone
// must not pass the hand push-off test. Do not require a head impact.
for(const direction of [0,Math.PI/2,Math.PI,3*Math.PI/2]){
  const {world,robot,run,close}=setup(.05);
  const [,chest,head,,left,,,,,right]=robot.bodies;
  const angles=i=>new Q().copy(robot.bodies[i].rotation()).normalize();
  const knee=i=>angles(i).angleTo(angles(i+1));
  const point=(i,y=0)=>new V(0,y,0).applyQuaternion(angles(i)).add(robot.bodies[i].translation());
  const bearsWeight=i=>supportImpulse(world,robot,robot.bodies[i])>0;
  const palm=i=>supportImpulse(world,robot,robot.bodies[i],true)>0;
  const side=Math.round(Math.sin(direction));
  const back=Math.cos(direction)<-.9;
  const lower=side>0?9:4,upper=side>0?4:9;
  let preImpact=0,distinctPost=0;
  let curled=0,shielded=0,kneeling=0;
  const initialBend=knee(5)+knee(10);
  robot.push(new V(Math.sin(direction),.1,Math.cos(direction)).normalize(),5.2);
  let palmAt=Infinity,headAt=Infinity,tucked=false,guard=false,lift=0,pressure=0;
  run(360,(b,i)=>{
    assert.equal(b.grips,0,'flat floor is not a handle');
    assert.equal(world.impulseJoints.len(),12);
    // The hands start reaching before the leg motors have finished flexing.
    // Measure both until the first impact, independently of the HUD label.
    if(b.action==='Группировка')guard=true;
    if(i<palmAt&&knee(5)+knee(10)>initialBend+1)tucked=true;
    // Sample the solved pose in the first 350 ms. Bent legs alone do not
    // protect the head. Require simultaneous spine, neck and knee flexion.
    if(i<21&&i<palmAt){
      if(Math.min(knee(5),knee(10))>1.3&&angles(1).angleTo(angles(2))>.28&&
        angles(0).angleTo(angles(1))>.25)curled++;
      const helmet=point(2,.16);
      if([4,9].some(j=>point(j,-.485).distanceTo(helmet)<.5))shielded++;
      // Lower arm reaches, upper arm shields. Backward falls lead with
      // the feet. Forward falls carry both boots behind the pelvis.
      if(side){
        if(point(upper,-.485).y-point(lower,-.485).y>.7)preImpact++;
      }else if([7,12].every(j=>back?point(j).z>point(0).z+.4:point(j).z<point(0).z-.12)){
        preImpact++;
      }
    }
    if(robot.state==='Подъём'){
      const shoulderAxis=new V(1,0,0).applyQuaternion(angles(1));
      const spine=new V(0,1,0).applyQuaternion(angles(1));
      if(side){
        if(palm(lower)&&!palm(upper)&&side*shoulderAxis.y<-.18)distinctPost++;
      }else if(back){
        if(point(0).y<.26&&spine.y>.83&&point(7).z>point(0).z+.38&&
           point(12).z>point(0).z+.38&&(palm(4)||palm(9)))distinctPost++;
      }else if(palm(4)&&palm(9)&&point(0).y>.44&&spine.z>.8)distinctPost++;
      // One leg bears weight at the knee while the other posts a foot
      // ahead of it. A symmetric squat cannot pass this check.
      for(const [front,back] of [[7,12],[12,7]]){
        if(point(front).z-point(back).z>.4&&point(back-1).y<.22&&point(front-1).y>.36&&
          bearsWeight(front)&&(bearsWeight(back-1)||bearsWeight(back-2)))kneeling++;
      }
    }
    const impulse=supportImpulse(world,robot,left,true)+supportImpulse(world,robot,right,true);
    if(impulse>0)palmAt=Math.min(i,palmAt);
    if(supportImpulse(world,robot,head)>0)headAt=Math.min(i,headAt);
    if(b.action==='Отталкивание'){
      assert(b.hands>0&&b.press>0);
      pressure+=b.press;
      if(impulse>0&&chest.linvel().y>.1)lift++;
    }
  });
  assert(guard&&tucked&&palmAt<headAt);
  assert(curled>=5&&shielded>=3,'K-01 must curl and shield the helmet before impact');
  assert.equal(headAt,Infinity,'head struck the floor during a standard shove');
  assert(preImpact>=3,'missing directional guard before the first contact');
  assert(distinctPost>=5,'missing load-bearing recovery from '+direction);
  assert(kneeling>=10,'no sustained transfer from the rear knee to the leading foot');
  assert(lift>=3&&pressure>10,'hands must bear weight during the rise');
  assert.equal(robot.state,'Равновесие');
  close();
}

// The same initial shove can produce a different recovery. Roll the torso
// with a second impulse while the feet are off the floor.
{
  const {world,robot,run,close}=setup();
  run(90);
  robot.push(new V(0,.1,1),5.2);
  run(26);
  const torso=axis=>axis.applyQuaternion(robot.bodies[1].rotation()).y;
  assert(torso(new V(0,0,1))<-.7&&!robot.balance.contacts);
  robot.push(new V(1,0,0),7.8);
  let firstPost=false,bank=0;
  run(360,b=>{
    if(!firstPost)bank=Math.max(bank,Math.abs(torso(new V(1,0,0))));
    if(b.recovery&&!firstPost){
      assert(bank>.55,'torso did not tip onto a shoulder before recovery');
      assert.equal(b.recovery,'side');
      firstPost=true;
    }
    assert.equal(supportImpulse(world,robot,robot.bodies[2]),0);
  });
  assert(firstPost&&!robot.fallen);
  close();
}

// Only grip a real object. Dropping, removing, or unpowering the gripper
// must never leave a stale connection to an old Rapier body.
for(const mode of ['hold','remove','power','release']){
  const {world,robot,run,close}=setup();
  const bar=addBody(world,'beam',new V(0,1.05,1.5),new Q(),24,true);
  run(90);
  robot.push(new V(0,.1,1),5.2);
  let sought=false,held=0,touched=false,both=0,one=0,pulling=false,feetAtRelease=false;
  run(120,b=>{
    if(b.action==='Тянется к опоре')sought=true;
    if(!held&&bar.body.isValid()){
      for(const arm of [robot.bodies[4],robot.bodies[9]]){
        world.contactPair(arm.collider(0),bar.collider,m=>{
          for(let k=0;k<m.numContacts();k++)if(m.contactImpulse(k)>0)touched=true;
        });
      }
    }
    if(!b.grips){
      if(held&&mode==='hold'&&!feetAtRelease)feetAtRelease=b.contacts>0;
      return;
    }
    if(b.grips===2)both++;
    if(b.grips===1&&both)one++;
    if(b.phase==='Подтягивание')pulling=true;
    assert(sought&&touched);
    if(held++>0)return;
    if(mode==='power')robot.setPower(false);
    if(mode==='remove')world.removeRigidBody(bar.body);
    if(mode==='release')bar.body.setBodyType(R.RigidBodyType.Dynamic,true);
  });
  assert(held>0&&robot.balance.grips===0);
  if(mode==='hold'){
    assert(held>40&&both>20&&one>0&&pulling&&feetAtRelease);
    assert.equal(world.impulseJoints.len(),12);
  }
  if(mode==='power')assert(!robot.powered&&robot.fallen&&robot.balance.action);
  if(mode==='remove'||mode==='power')assert.equal(held,1);
  if(mode==='release')assert(Math.abs(bar.body.translation().z-1.5)>.02);
  close();
}

// Hang above open space for longer than the old forced release. Check both
// physical anchors, repeat the impact, and verify that reset detaches them.
{
  const {world,robot,run,close}=setup(3.025);
  const bar=addBody(world,'beam',new V(0,4.05,1.5),new Q(),24,true);
  const point=(p,b)=>new V().copy(p).applyQuaternion(b.rotation()).add(b.translation());
  robot.push(new V(0,.1,1),5.2);
  run(360,(b,i)=>{
    if(i===150)robot.push(new V(0,-1,0),8);
    if(i<22)return;
    assert.equal(b.grips,2);
    assert.equal(world.impulseJoints.len(),14);
    assert(robot.body.translation().y>2&&b.contacts===0);
    world.impulseJoints.forEach(j=>{
      if(j.body2()!==bar.body)return;
      const gap=point(j.anchor1(),j.body1()).distanceTo(point(j.anchor2(),bar.body));
      assert(gap<.05,'a constrained hand slipped away from the beam');
    });
  });
  robot.reset(new V(0,.025,0));
  assert.equal(world.impulseJoints.len(),12);
  assert.equal(robot.balance.grips,0);
  close();
}

// An early catch on a narrow rail should leave K-01 above the floor.
// Relative position and pressure, rather than a timer, control release.
{
  const {world,robot,run,close}=setup();
  const model=customModel({points:[[-1.3,-.05],[1.3,-.05],[1.3,.05],[-1.3,.05]],depth:.1});
  addBody(world,'custom',new V(0,1.1,1.5),new Q(),24,true,model);
  run(90);
  robot.push(new V(0,.1,Math.hypot(.72,.69)),5.2);
  let low=Infinity,held=0,transferred=false;
  run(240,b=>{
    low=Math.min(low,robot.bodies[2].translation().y);
    if(b.grips)held++;
    if(b.phase==='Перенос веса'&&b.contacts===2&&b.grips)transferred=true;
  });
  assert(low>1&&held>30&&transferred&&!robot.fallen);
  assert.equal(world.impulseJoints.len(),12);
  model.root.children[0].geometry.dispose();
  close();
}

// A long fall must trigger a tuck before the last instant, with no external
// foothold or thrust. Opening the arms should precede contact.
{
  const {world,robot,run,close}=setup(4);
  let tuck=0,opened=false;
  const centre=()=>robot.bodies.reduce((c,b)=>c.addScaledVector(b.worldCom(),b.mass()/robot.mass),new V());
  const start=centre();
  run(53,b=>{
    if(b.action==='Группировка')tuck++;
    if(tuck&&b.action==='Защита')opened=true;
    assert(!b.hands&&!b.press&&!b.grips);
  });
  const d=centre().sub(start);
  assert(tuck>15&&opened&&d.y< -3.4&&Math.hypot(d.x,d.z)<.002);
  let grounded=false,compressed=false;
  run(300,b=>{
    if(b.contacts)grounded=true;
    if(grounded&&b.contacts===2&&robot.body.translation().y<.6&&robot.bodies[2].translation().y>.9)compressed=true;
    assert.equal(supportImpulse(world,robot,robot.bodies[2]),0);
  });
  assert(compressed,'a feet-first drop must flex both legs on impact');
  assert(!robot.fallen);
  close();
}
console.log('K-01 hands OK: directional guard, changed landing, palm load, grip, release, removal, reserve reflex, suspension, rail, high drop');
