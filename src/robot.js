import {Vector3 as V, Quaternion as Q, Euler, MathUtils} from 'three';
import R from '@dimforge/rapier3d-compat';
import {buildModel} from './robotModel.js';
import {createSkeleton} from './skeleton.js';
import {createMechanics} from './mechanics.js';
import {createHands} from './hands.js';
import {createReflexes} from './reflexes.js';
import {createEvasion} from './evasion.js';
import {recoveryPlan} from './recovery.js';

const {damp,clamp,smoothstep}=MathUtils;
const UP=new V(0,1,0), DOWN=new V(0,-1,0), ZERO=new V(), PI=Math.PI;
const vertical=a=>new Q().setFromAxisAngle(UP,a);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const flat=v=>v.setY(0);
const euler=new Euler();
const turn=(p,x,y=0,z=0)=>p.local.setFromEuler(euler.set(x,y,z,'YXZ'));
const HIP=1.071, SOLE=.165, SPEED=2.6;

export function createRobot({world,scene,position}){
  const model=buildModel(), sk=createSkeleton(world,model);
  const mechanics=createMechanics(world,sk,model);
  const {root,eye}=model,{parts,main,mass,bodies,byNode,com,velocity}=sk;
  scene.add(root);
  const body=main.body, chest=byNode.get(model.chest), head=byNode.get(model.head);
  const legs=model.sides.map(({s,upper,fore,thigh,shin,foot,fingers})=>({
    s,fingers,upper:byNode.get(upper),fore:byNode.get(fore),thigh:byNode.get(thigh),
    shin:byNode.get(shin),foot:byNode.get(foot),support:null
  }));
  const balance={contacts:0,speed:0,margin:0,steps:0};
  let powered=true, state, yaw, phase, effort, reflex, air, landing, jumpTime;
  let mode, timer, quiet, cooldown, pushLean, rescue, stepDelay, ankleReset;
  let stage, supportTime, liftTime, planted, leading, belly, fromSide, highCatch, intercept;
  const normal=UP.clone(), surfaceV=new V(), moveLocal=new V(),lean=new V(),hit=new V();
  const impact=new V(),lastVelocity=new V();
  const relativeV=new V(), center=new V(),estimate=new V(),footprint=new V();
  const supportPoints=[],up=new V(),scratch=new V();
  const external=c=>!c.isSensor()&&c.collisionGroups()!==0&&!bodies.includes(c.parent());
  const groundRay=(origin,distance)=>world.castRayAndGetNormal(new R.Ray(origin,DOWN),distance,true,
    undefined,undefined,undefined,undefined,external);
  const guardReflex=createReflexes({world,sk,legs,chest,head,balance});
  const evade=createEvasion({world,main,legs,chest,head,groundRay,external,balance,surfaceV,relativeV});
  // За свой груз не хватается: магнит поднимет его вместе с роботом.
  let own=null;
  const hands=createHands({world,legs,chest,head,external,groundRay,balance,canGrip:c=>guardReflex.canGrip(c)&&!own?.(c.parent())});
  const plan=recoveryPlan({legs,main,chest,head});
  const fallDir=new V();
  let stagger=null,roll=null;
  // Signed local direction and the first loaded shoulder survive the slide
  // after impact. A sideways landing can finish almost flat on the back.
  const fall={side:0,back:0,lower:0,vertical:false,ledge:false,opened:0};

  function contact(part){
    if(part.loose)return null;
    let best=null;
    world.contactPairsWith(part.collider,other=>{
      if(!external(other))return;
      world.contactPair(part.collider,other,(manifold,flipped)=>{
        const n=new V().copy(manifold.normal()).multiplyScalar(flipped?1:-1);
        if(n.y<.5)return;
        for(let i=0;i<manifold.numSolverContacts();i++){
          const point=new V().copy(manifold.solverContactPoint(i));
          const gap=manifold.solverContactDist(i);
          if(gap>.008||point.y>part.point.y+.02)continue;
          if(!best||gap<best.gap)best={point,n,gap,body:other.parent()};
        }
      });
    });
    return best;
  }
  function sense(dt){
    const slope=new V();supportPoints.length=0;surfaceV.setScalar(0);center.setScalar(0);
    for(const l of legs){
      l.support=contact(l.foot);
      // A step counts only when the lifted sole actually touches down.
      if(!l.support)l.swingTime+=dt;
      else{
        if(l.swingTime>=.033&&l.swingTime<.43&&mode==='active'&&jumpTime<=0&&l.stepping)balance.steps++;
        l.swingTime=0;
      }
      if(!l.support)continue;
      supportPoints.push(l.support);
      const {point,n,body:floor}=l.support;
      slope.add(n);center.add(l.foot.point);
      if(floor)surfaceV.add(floor.velocityAtPoint(point));
    }
    const count=balance.contacts=supportPoints.length;
    // Grippy rubber is on the sole. The shell should slide when a foot
    // rolls sideways, otherwise friction can lock a twisted ankle in place.
    for(const l of legs){
      const alignment=scratch.copy(UP).applyQuaternion(l.foot.ori).dot(l.support?.n??UP);
      l.grip=smoothstep(alignment,.3,.85);
      const friction=.24+.94*l.grip;
      if(friction!==l.friction){
        l.foot.collider.setFriction(friction);
        l.friction=friction;
      }
    }
    if(count){
      center.divideScalar(count);surfaceV.divideScalar(count);
      if(air>.09)landing=clamp(-velocity.y*.10,.12,.65);
      air=0;
    }else{
      if(legs.some(l=>l.foot.loose))center.copy(main.point).addScaledVector(DOWN,HIP);
      else center.copy(legs[0].foot.point).lerp(legs[1].foot.point,.5);
      air+=dt;
    }
    normal.lerp(count?slope.normalize():UP,1-Math.exp(-dt*13)).normalize();
    relativeV.subVectors(velocity,surfaceV);balance.speed=Math.hypot(relativeV.x,relativeV.z);
    // Predict where the mass would need support if no further step were taken.
    const height=clamp(com.y-center.y,.3,1.5);
    estimate.copy(com).addScaledVector(relativeV,Math.sqrt(height/Math.max(3,-world.gravity.y)));
    footprint.copy(center);
    if(count===2){
      const a=legs[0].foot.point,b=legs[1].foot.point;
      const d=flat(scratch.subVectors(b,a));
      const t=clamp(estimate.clone().sub(a).dot(d)/Math.max(.0001,d.lengthSq()),0,1);
      footprint.copy(a).lerp(b,t);
    }
    const offset=flat(scratch.subVectors(estimate,footprint)).applyQuaternion(vertical(-yaw));
    balance.margin=(count?1:0)*.15-Math.hypot(offset.x*1.25,offset.z*.81);
    up.copy(UP).applyQuaternion(chest.ori);
    // Impacts from moving objects and the grab tool use the same protective
    // reflex as a manual shove. Do not mistake a commanded jump for a strike.
    flat(impact.subVectors(velocity,lastVelocity));
    const change=impact.length();
    if(powered&&mode==='active'&&jumpTime<=0&&change>.55&&(reflex<.2||change>1.3&&stagger)){
      hit.copy(impact).normalize().applyQuaternion(vertical(-yaw));
      reflex=clamp(change*.46,0,.92);pushLean=.3*reflex;
    }
    lastVelocity.copy(velocity);
  }

  // Place the outward foot toward the predicted catch point, then bring the
  // trailing foot under the hips. Both targets travel with a moving support.
  function redirectStep(){
    if(!stagger||stagger.time<.09||impact.length()<1.25||air>.09||
      up.y<.77||balance.speed<1.4||balance.speed>5.8||balance.grips)return;
    const incoming=impact.clone().normalize();
    if(stagger.dir.dot(incoming)>.58)return;
    const dir=flat(relativeV.clone()).normalize();
    const aim=main.origin.clone().addScaledVector(dir,.72);
    const floor=groundRay(aim,1.42);
    if(!floor||floor.normal.y<.65)return;
    const local=incoming.applyQuaternion(vertical(-yaw));
    const side=Math.abs(local.x)>.28?Math.sign(local.x):legs.find(l=>!l.support)?.s??stagger.side;
    // Keep velocity and the current motor pose. Only the footfall plan
    // changes. Blend across the interrupted stride while shifting weight.
    const prior=legs.map(l=>({upper:l.upper.local.clone(),fore:l.fore.local.clone(),
      x:l.catchX,z:l.catchZ,lift:l.catchLift}));
    stagger={time:0,initial:balance.speed,side,dir,prior};
  }
  function planRecoveryStep(dt,walking,local){
    if(stagger){
      // Alternating swing and stance. Re-aim the next foot at the
      // projected mass each tick instead of chasing a fixed landing.
      const {time,side,prior}=stagger;
      const weight=1-smoothstep(time,.45,.73);
      const cycle=PI*time/.18;
      const dir=local.clone().normalize();
      for(const [index,l] of legs.entries()){
        const swing=l.s*side;
        const lead=-Math.cos(cycle)*swing;
        const reach=weight*(.11+.36*lead)*clamp(balance.speed/2,.35,1);
        l.catchZ=dir.z*reach;
        l.catchX=l.s*clamp(.065+l.s*dir.x*reach,.01,.46);
        l.catchLift=weight*Math.max(0,Math.sin(cycle)*swing);
        if(prior){
          const previous=prior[index],blend=smoothstep(time,0,.105);
          const outward=Math.max(0,swing)*Math.abs(dir.x)*(1-smoothstep(time,.17,.34));
          l.catchX=MathUtils.lerp(previous.x,l.s*Math.min(.47,Math.abs(l.catchX)+.24*outward),blend);
          l.catchZ=MathUtils.lerp(previous.z,l.catchZ,blend);
          l.catchLift=MathUtils.lerp(previous.lift,l.catchLift*(1-.46*outward),blend);
        }
      }
      rescue=stagger;
      return;
    }
    stepDelay=Math.max(0,stepDelay-dt);
    // Let a deliberate stride finish before planning a corrective step.
    // On release the leading foot may still be over a ledge.
    if(walking||jumpTime>0||air>.12){
      rescue=null;
      if(walking)stepDelay=.21;
      return;
    }
    if(!rescue&&balance.contacts&&balance.margin<-.09&&balance.speed>.72&&stepDelay===0){
      const side=legs.find(l=>!l.support)?.s??(Math.abs(local.x)>.17?Math.sign(local.x):local.z>0?1:-1);
      const travel=flat(estimate.clone().sub(center)).multiplyScalar(.69).clampLength(0,.61);
      rescue={clock:0,side};
      for(const l of legs){
        l.takeoff=l.foot.origin.clone();
        l.landing=new V(.21*l.s,0,0).applyQuaternion(vertical(yaw)).add(center).add(travel);
      }
    }
    if(!rescue)return;
    rescue.clock+=dt;
    if(rescue.clock>.57){rescue=null;stepDelay=.21;return}
    for(const l of legs){
      l.takeoff.addScaledVector(surfaceV,dt);l.landing.addScaledVector(surfaceV,dt);
      const t=clamp((rescue.clock-(rescue.side===l.s?0:.27))/.27,0,1);
      const localGoal=l.takeoff.clone().lerp(l.landing,smoothstep(t,0,1))
        .sub(main.origin).applyQuaternion(vertical(-yaw));
      l.catchX=l.s*clamp(l.s*localGoal.x,.152,.59)-l.s*.156;
      l.catchZ=clamp(localGoal.z,-.4,.4);
      l.catchLift=Math.sin(PI*t);
    }
  }
  // Sample the floor independently at each ankle and ahead of the toes. A
  // common incline is already handled by the support normal, so only lift
  // the knee for a change in height between surfaces.
  function terrain(dt,move){
    let low=Infinity;
    for(const l of legs){
      l.floor=Infinity;l.ahead=Infinity;l.toe=Infinity;l.heel=Infinity;
      if(mode!=='active'||jumpTime>0||air>.11)continue;
      const sample=(reach)=>{
        const from=l.foot.origin.clone().addScaledVector(move,reach);
        from.y=main.origin.y-.52;
        const floor=groundRay(from,.96);
        if(!floor||floor.normal.y<.72||floor.timeOfImpact<.035)return Infinity;
        return from.y-floor.timeOfImpact+(normal.x*from.x+normal.z*from.z)/normal.y;
      };
      l.floor=sample(0);
      if(move.lengthSq()>.01){
        l.ahead=sample(.49);l.toe=sample(.18);l.heel=sample(-.15);
      }
      low=Math.min(low,l.floor);
    }
    let obstacle=false;
    for(const l of legs){
      const height=l.floor-low,edge=l.ahead-low,toe=l.toe-low,heel=l.heel-low;
      const rise=height>.035&&height<.28?height:toe>.045&&toe<.28?toe:heel>.045&&heel<.28?heel:0;
      const clear=edge>.055&&edge<.28?edge:0;
      obstacle||=!!(clear||rise);
      l.level=damp(l.level,rise,25,dt);
      l.clearance=damp(l.clearance,clear,28,dt);
    }
    return obstacle;
  }
  function pose(stride,flight,crouch,guard,unload=0,placing=rescue){
    const frame=vertical(yaw),inv=frame.clone().invert();
    const grade=normal.clone().applyQuaternion(inv);
    const swing=Math.cos(phase)*effort;
    const strideX=stride.x, strideZ=stride.z;
    const supportShift=Math.sin(phase)*effort;
    const spring=crouch+.095*landing+.025*Math.abs(swing);
    // Pelvis, waist and neck split the correction. The head counter-rotates.
    const bend=.045+lean.z+.13*effort*strideZ+spring*.82-.45*grade.z;
    const roll=-lean.x+.045*supportShift+.54*grade.x;
    turn(main,.15*bend,.075*swing*strideZ,.15*roll);
    main.local.premultiply(frame);
    turn(chest,.86*bend,-.18*swing*strideZ,.86*roll);
    turn(head,-.78*bend,.11*swing*strideZ,-.74*roll);
    for(const l of legs){
      const {s,thigh,shin,foot,upper,fore}=l;
      const lift=placing?l.catchLift:Math.max(0,-Math.sin(phase)*s*effort,s*unload);
      const extra=Math.max(l.level,l.clearance)*clamp(lift*2,0,1);
      const travel=.31*(2/PI)*Math.asin(Math.cos(phase))*s*effort+.58*extra;
      const dx=placing?l.catchX:s*clamp(.055+s*(strideX*travel+.033*supportShift),-.02,.35);
      const dz=placing?l.catchZ:strideZ*travel+.21*spring;
      l.lift=lift;
      l.stepping=!!placing||effort>.15;
      const floor=(grade.x*(dx+s*.156)+grade.z*(dz+.05))/Math.max(.8,grade.y);
      const stepHeight=Math.max(l.level,l.clearance*clamp(lift*2.7,0,1));
      const dy=HIP-SOLE+floor-.21*Math.abs(grade.x)-spring-(placing?.15:.19)*lift-.11*flight-stepHeight;
      // Target angles only. The motors cannot put a foot through a solid obstacle.
      const knee=2*Math.acos(clamp(Math.hypot(dx,dy,dz)/.94,.37,.998));
      const pitch=-Math.atan2(dz,dy)-knee*.5;
      const bank=Math.atan2(dx,dy);
      const hip= new Q().setFromEuler(euler.set(pitch,0,bank,'ZXY')).premultiply(frame);
      thigh.local.copy(main.local).invert().multiply(hip);
      turn(shin,knee);
      const ankle=new Q().setFromUnitVectors(UP,normal).multiply(frame);
      ankle.multiply(new Q().setFromEuler(euler.set(.13*lift-1.6*extra,.052*s,0)));
      foot.local.copy(hip).multiply(shin.local).invert().multiply(ankle);
      const point=s*strideZ*swing;
      const brace=guard*clamp(1.05+hit.z*.55,.2,1.65);
      turn(upper,.13+.58*point-brace-.36*crouch,-.07*s,
        s*(.14+.073*effort+guard*.84+.42*crouch)-.21*guard*hit.x);
      turn(fore,-.31-.38*effort-.32*guard-.13*point);
    }
  }

  function active(dt,move,viewYaw,attention){
    const power=legPower();
    if(power<1)move=move.clone().multiplyScalar(power);
    const walking=move.lengthSq()>.001;
    const goalYaw=Number.isFinite(viewYaw)?viewYaw:walking?Math.atan2(move.x,move.z):yaw;
    const yawDelta=clamp(wrap(goalYaw-yaw),-dt*4.8,dt*4.8);
    yaw=wrap(yaw+yawDelta);
    const inv=vertical(-yaw);
    const local=flat(relativeV.clone()).applyQuaternion(inv);
    const obstacle=terrain(dt,move);
    const desired=flat(move.clone()).multiplyScalar(obstacle?1.65:SPEED);
    const airborne=air>.12||jumpTime>0;
    if(airborne||balance.grips)guardReflex.clear();
    const threat=airborne||balance.grips?null:guardReflex.detect(yaw);
    if(walking||airborne||balance.grips||stagger||Math.abs(yawDelta)>.01)evade.clear();
    const dodge=evade.update(dt,threat,yaw,power,!walking&&!rescue&&!stagger&&
      Math.abs(yawDelta)<=.01&&cooldown===0&&up.y>.92&&!balance.guard);
    if(dodge)desired.copy(dodge.velocity);
    const accel=flat(desired.clone().sub(relativeV)).applyQuaternion(inv);
    const slope=Math.hypot(normal.x,normal.z);
    const risk=clamp(-balance.margin*2.35,0,1);
    const offBalance=!walking&&balance.speed>.38&&risk>.1;
    const targetLean=accel.multiplyScalar(.055).clampLength(0,.15);
    targetLean.addScaledVector(hit,pushLean);
    lean.lerp(targetLean,1-Math.exp(-dt*9));
    const pace=Math.max(balance.speed,walking?1.13:0,Math.abs(yawDelta)/dt*.28);
    const reach=clamp(pace/2.1,0,1);
    if(!dodge)planRecoveryStep(dt,walking,local);
    const stepNow=!airborne&&!rescue&&!dodge&&(walking||offBalance||balance.speed>.43||Math.abs(yawDelta)>.01);
    if(stepNow&&effort<.04&&Math.abs(local.x)>.25)phase=local.x>0?PI:0;
    effort=damp(effort,stepNow?Math.max(.45,reach):0,stepNow?14:10,dt);
    if(stepNow||effort>.12){
      phase+=dt*clamp(pace*PI/(.62*Math.max(.52,reach)),5.4,14);
    }
    if(local.length()>.12)moveLocal.lerp(local.normalize(),1-Math.exp(-dt*16));
    else if(walking)moveLocal.lerp(move.clone().applyQuaternion(inv),1-Math.exp(-dt*16));
    // A brief loss of contact after a stumble shouldn't trigger a full knee
    // tuck. Extend gradually on descent so touchdown doesn't power a rebound.
    const flight=smoothstep(air,.12,.29);
    const tuck=flight*(1-.85*smoothstep(-velocity.y,.3,3.8));
    const guard=Math.max(reflex,.51*flight,clamp(slope*4.5,0,.92),walking?.1:rescue?.46:risk*.72);
    const brace=airborne||balance.grips?0:guardReflex.sense(dt,dodge,surfaceV);
    pose(moveLocal,tuck,Math.max(stagger?.09:0,brace,dodge?.crouch??0),dodge?0:guard,0,rescue||dodge);
    // Work gestures are motor targets. Recovery and defensive poses take priority.
    if(attention&&!airborne&&!brace&&!dodge&&!rescue&&!stagger&&!offBalance&&!balance.grips){
      const gaze=attention.point.clone().sub(head.origin).applyQuaternion(vertical(-yaw));
      const pitch=clamp(Math.atan2(-gaze.y,Math.hypot(gaze.x,gaze.z)),-.34,.47);
      const swivel=clamp(Math.atan2(gaze.x,gaze.z),-.42,.42);
      const tilt=attention.listen||0;
      head.local.slerp(new Q().setFromEuler(euler.set(pitch+(attention.nod||0),swivel,tilt,'YXZ')),.82);
      if(!walking&&tilt){
        const arm=legs[tilt>0?1:0];
        arm.fore.local.slerp(new Q().setFromAxisAngle(new V(1,0,0),-.95),Math.abs(tilt)*3.2);
      }
      if(!walking&&attention.work>0){
        const arm=legs[1],reach=smoothstep(attention.work,0,.4);
        arm.upper.local.slerp(new Q().setFromEuler(euler.set(-1.04+pitch,swivel-.17,.13,'YXZ')),reach);
        arm.fore.local.slerp(new Q().setFromAxisAngle(new V(1,0,0),-.57),reach);
      }
    }
    if(dodge)evade.pose();
    if(stagger){
      const {time,side,prior}=stagger;
      const wind=1-smoothstep(time,.38,.73);
      const arc=time*PI/.26;
      for(const [index,l] of legs.entries()){
        const phase=arc+l.s*side*.92;
        const swing=new Q().setFromEuler(euler.set(-.84-1.09*Math.sin(phase),
          -.28*l.s,l.s*(1.06+.47*Math.cos(phase))-.19*hit.x,'YXZ'));
        l.upper.local.slerp(swing,wind);
        l.fore.local.slerp(new Q().setFromAxisAngle(new V(1,0,0),-.59-.35*Math.cos(phase)),wind);
        if(prior){
          const fade=1-smoothstep(time,0,.15);
          l.upper.local.slerp(prior[index].upper,fade);
          l.fore.local.slerp(prior[index].fore,fade);
        }
      }
    }
    // Стоя ровно на ногах, хвататься незачем: такой хват сам сбивает с ног.
    const calm=balance.contacts>0&&up.y>.9&&balance.speed<2.2&&!balance.grips&&reflex<.4;
    if((walking||jumpTime>0||brace||dodge||calm&&balance.contacts===2&&balance.speed<.4)&&balance.action)hands.clear();
    if(brace)guardReflex.apply(dt);
    else if(!dodge&&!walking&&jumpTime<=0&&!calm&&(reflex>.22||rescue||offBalance||balance.action)){
      hands.update(dt,relativeV,{stage:'stumble',unload:reflex<.12&&balance.speed<.32?1:0});
      if(balance.grips&&(!balance.contacts||balance.speed>3.6||up.y<.85)){
        collapse(true);return protect(dt);
      }
    }
    const count=balance.contacts;
    let weights=0;
    for(const l of legs){
      l.foot.load=l.support?Math.max(.01,1-3*l.lift):0;
      weights+=l.foot.load;
    }
    for(const l of legs)l.foot.load/=Math.max(.6,weights);
    const gravity=Math.max(0,-world.gravity.y);
    const traction=count&&jumpTime<=0&&gravity>.1;
    sk.actuate(dt,airborne?.44:1,traction?820*power:0,traction?sk.liveMass*gravity*.82*power:0);
    if(traction){
      const change=flat(desired.sub(relativeV)).multiplyScalar(dodge?15:walking?6.6:8);
      const brake=stagger?.prior ? .32+.27*legs.reduce((k,l)=>k+l.foot.load*l.grip,0):.32;
      const maxAccel=gravity*(dodge?.94:rescue?brake:reflex>.34?.46:.87);
      const impulse=change.clampLength(0,maxAccel*power).multiplyScalar(dt);
      for(const p of parts)if(!p.loose)p.body.applyImpulse(scratch.copy(impulse).multiplyScalar(p.mass),true);
      for(const s of supportPoints)if(s.body?.isDynamic())s.body.applyImpulseAtPoint(
        scratch.copy(impulse).multiplyScalar(-sk.liveMass/count),s.point,true);
    }
    state=airborne?'В воздухе':rescue||offBalance||reflex>.12||slope>.064||up.y<.94?'Балансировка':walking?'Ходьба':'Равновесие';
  }

  function rollLane(dir,test=true){
    const floor=groundRay(main.origin,1.45);
    const ahead=main.origin.clone().addScaledVector(dir,clamp(balance.speed*.6,1,3.8));
    const next=groundRay(ahead,2.1);
    return {floor,next,clear:test&&dir.lengthSq()>.9&&!!floor&&!!next&&next.normal.y>.84&&Math.abs(next.timeOfImpact-floor.timeOfImpact)<.28&&
      !world.castRay(new R.Ray(main.origin,dir),3.2,true,undefined,undefined,undefined,undefined,external)};
  }
  function collapse(keepGrip=false){
    evade.clear();
    guardReflex.clear();
    const advance=stagger?.initial??balance.speed;
    stagger=null;
    mode='down';timer=quiet=0;state=powered?'Падение':'Обесточен';
    effort=0;lean.setScalar(0);jumpTime=0;rescue=null;
    if(!keepGrip)hands.clear();
    balance.phase='';stage='fall';planted=supportTime=liftTime=0;
    flat(fallDir.copy(velocity));
    if(fallDir.length()<.4)flat(fallDir.copy(up));
    fallDir.normalize();
    const local=fallDir.clone().applyQuaternion(vertical(-yaw));
    fall.side=local.x;
    fall.back=Math.max(0,-local.z);
    fall.vertical=up.y>.84&&velocity.y< -1.5&&balance.speed<1.6&&!balance.contacts;
    fall.opened=0;
    fall.lower=0;
    // At a drop-off both hands may be needed on the same rim. Keep both
    // knees close until the hands either anchor or clear the lip.
    const {floor,next,clear}=rollLane(fallDir,powered&&advance>6.6&&local.z>.74);
    fall.ledge=!!floor&&(!next||next.timeOfImpact>floor.timeOfImpact+.38);
    // At higher speed the rim will be behind the shoulders before a
    // normal reach finishes. Shift progressively from catching to shielding.
    fall.rush=smoothstep(advance,5.55,7.35);
    balance.recovery='';
    intercept=powered&&hands.nearby();
    roll=null;
    if(powered&&!intercept&&!fall.ledge&&!balance.grips&&advance>6.6&&local.z>.74&&up.y>.52&&clear){
      const shoulder=Math.abs(local.x)>.12?Math.sign(local.x):legs[0].foot.origin.y>legs[1].foot.origin.y?1:-1;
      roll={shoulder,heading:Math.atan2(fallDir.x,fallDir.z),angle:0};
    }
    for(const l of legs)l.level=l.clearance=l.foot.load=0;
  }
  function shoulderRoll(dt){
    const {shoulder:s,heading}=roll;
    const pitch=Math.atan2(up.dot(fallDir),up.y);
    roll.angle=Math.max(roll.angle,pitch< -1.6?pitch+2*PI:pitch);
    if(roll.angle>4.35||timer>1.15||(timer>.53&&velocity.length()<.86)){
      roll=null;return false;
    }
    const angle=roll.angle;
    const turnOver=smoothstep(angle,1,2.4)*(1-smoothstep(angle,3.35,4.4));
    const round=smoothstep(timer,0,.24);
    // Bank into the leading shoulder, round the spine and turn the chin
    // away. Advance the motor target from measured pitch, not a spin clock.
    const bank=-s*(.47*round+.82*turnOver);
    main.local.copy(vertical(heading)).multiply(new Q().setFromEuler(euler.set(angle+.59,0,bank,'ZXY')));
    turn(chest,.62,-.59*s,-.41*s);
    turn(head,.74,-s*.65,.53*s);
    for(const l of legs){
      const lead=l.s===s;
      turn(l.thigh,lead?-1.98:-1.73,.14*l.s,.18*l.s);
      turn(l.shin,lead?2.31:2.08);
      turn(l.foot,-.53);
      turn(l.upper,lead?-2.43:-1.06,lead?-s*.84:s*.22,.09*l.s);
      turn(l.fore,lead?-1.65:-2.2);
    }
    hands.update(dt,fallDir,{stage:'roll'});
    if(balance.grips){roll=null;return false}
    balance.phase='Перекат';
    const grounded=supported();
    sk.brace(chest,dt,415,30,190);
    sk.brace(head,dt,145,8,47);
    for(const l of legs){
      sk.brace(l.thigh,dt,365,23,165);
      sk.brace(l.shin,dt,235,14,106);
      sk.brace(l.upper,dt,230,13,105);
      sk.brace(l.fore,dt,130,8,74);
    }
    sk.actuate(dt,.39,grounded?548:0,0);
    return true;
  }
  function protect(dt){
    // Let the pelvis keep rotating with the fall. Fold knees and chin relative
    // to it, keeping the forearms near the face until there is something to brace.
    const catching=intercept&&timer<.24;
    const speed=smoothstep(velocity.length(),.45,3.8);
    const tuck=catching?.5+.5*speed:.78+.22*speed;
    const right=new V(1,0,0).applyQuaternion(chest.ori);
    const face=new V(0,0,1).applyQuaternion(chest.ori);
    const side=fallDir.dot(right);
    // Blend momentum with the direction gravity is pulling the chest.
    // When the torso rolls, protect the side that is about to strike.
    const tilt=smoothstep(1-up.y,.07,.8);
    fall.side=damp(fall.side,MathUtils.lerp(side,-right.y,tilt),12,dt);
    fall.back=damp(fall.back,Math.max(0,MathUtils.lerp(-fallDir.dot(face),face.y,tilt)),12,dt);
    const lateral=fall.ledge?0:smoothstep(Math.abs(fall.side),.32,.93)*Math.sign(fall.side);
    const back=fall.ledge?0:smoothstep(fall.back,.32,.94);
    main.local.copy(main.ori);
    turn(chest,(.59+.09*back-.09*Math.abs(lateral))*tuck,-side*.19-.22*lateral,side*.16+.17*lateral);
    turn(head,(.63+.08*back)*tuck,-side*.22,.19*lateral);
    if(catching){
      turn(chest,.32*tuck);
      turn(head,.57*tuck);
    }
    for(const l of legs){
      if(catching){
        turn(l.thigh,-.98*tuck,0,.12*l.s);
        turn(l.shin,1.56*tuck);
        turn(l.foot,-.56*tuck);
        turn(l.upper,-.72*tuck,0,.23*l.s);
        turn(l.fore,-2.14*tuck);
        continue;
      }
      const lead=l.s*(Math.abs(side)>.2?Math.sign(side):1);
      // The lower leg opens to take the load. The upper knee crosses
      // toward the ribs, with the upper forearm shielding the temple.
      const lower=l.s*lateral;
      turn(l.thigh,-(1.59+.19*lead-.47*lower+.19*back)*tuck,.16*l.s-.24*lateral,.19*l.s+.13*lateral);
      turn(l.shin,(2.01+.12*lead-.36*lower-.25*back)*tuck);
      turn(l.foot,(-.51+.27*back)*tuck);
      turn(l.upper,-1.29+.48*Math.max(0,lower)-.13*back,-.28*l.s+.28*lateral,(.08+.5*Math.max(0,lower))*l.s);
      turn(l.fore,-2.35+.44*Math.max(0,lower));
    }
    if(up.y<.64||balance.speed>2.8)fall.vertical=false;
    if(fall.vertical&&powered){
      // Extend out of the tuck before touchdown. Trigger the compression
      // of the knees from actual sole contact, never from altitude.
      const gap=Math.max(0,(groundRay(main.origin,8)?.timeOfImpact??Infinity)-HIP);
      const descent=Math.max(0,-velocity.y);
      const impactSpeed=Math.sqrt(descent**2+2*Math.max(0,-world.gravity.y)*gap);
      const eta=Number.isFinite(gap)?2*gap/(descent+impactSpeed||1):Infinity;
      fall.opened=Math.max(fall.opened,1-smoothstep(eta,.08,.32));
      if(fall.opened>0){
        const bend=balance.contacts?1.98:2.02-1.11*fall.opened;
        turn(chest,.34+.21*(1-fall.opened));
        turn(head,.57-.72*fall.opened);
        for(const l of legs){
          turn(l.thigh,-.59*bend,0,l.s*.17);
          turn(l.shin,bend);
          turn(l.foot,-.41*bend);
          turn(l.upper,-1.29+.51*fall.opened,-.2*l.s,l.s*(.08+.68*fall.opened));
          turn(l.fore,-2.35+1.81*fall.opened);
        }
      }
    }
    const drop=fall.ledge&&powered&&!fall.vertical&&timer<1.38;
    hands.update(dt,fallDir,{powered,lateral,back,drop,rush:fall.rush,open:fall.vertical&&fall.opened>.44});
    if(!fall.lower&&balance.hands===1){
      const arm=hands.arms.find(a=>a.contact?.n.y>.48);
      if(arm&&arm.s*fall.side>.48)fall.lower=arm.s;
    }
    const held=balance.grips>0;
    // If the hips start rolling over an edge, tuck and work through
    // the remaining contacts while the other arm seeks the lower surface.
    const edge=powered&&!intercept&&(balance.contacts||balance.hands)&&(
      held&&hands.arms.some(a=>a.grip&&a.palm.y<chest.point.y-.26)||
      up.y<.3&&center.y>main.origin.y-.4);
    if(held&&powered&&!edge){
      // Bring the knees below the hanging torso rather than collapsing over
      // the rail. The anchor stays on the object while each foot searches.
      const brace=clamp(main.origin.y-center.y,.3,.9);
      const assist=smoothstep(timer,0,.26);
      main.local.slerp(vertical(yaw),.54*assist);
      turn(chest,.18);turn(head,-.18);
      sk.brace(chest,dt,290,27,135);
      sk.brace(head,dt,68,6,26);
      for(const l of legs){
        const bend=clamp(1.25-brace*.85+.28*l.s*Math.sin(timer*6),.34,1.3);
        turn(l.thigh,-bend*.58,0,l.s*.12);
        turn(l.shin,bend);turn(l.foot,-bend*.42);
      }
      balance.phase=balance.contacts?'Торможение':'Удержание';
      if(!balance.contacts&&velocity.length()<1.2)state='Висит';
    }else balance.phase=edge?'Торможение':'';
    const plantedGrip=held&&balance.contacts>0;
    const curling=powered&&(edge||!held&&!catching&&!hands.arms.some(a=>a.target));
    const posted=curling&&(edge||balance.hands&&up.y<.65);
    if(curling){
      if(posted){
        main.local.slerp(vertical(yaw),edge?.72:.34);
        turn(chest,.26);
        turn(head,drop?.53:-.22+.79*back);
      }
      sk.brace(chest,dt,390,32,175);
      sk.brace(head,dt,105,6,36);
      for(const a of hands.arms)if(a.guarding){
        sk.brace(a.upper,dt,185,12,95);
        sk.brace(a.fore,dt,122,7,67);
      }else if(a.contact?.n.y>.48){
        sk.brace(a.upper,dt,230,16,112);
        sk.brace(a.fore,dt,175,10,87);
      }
      for(const l of legs){
        sk.brace(l.thigh,dt,330,21,155);
        sk.brace(l.shin,dt,245,14,114);
      }
    }
    // Tuck against the measured torso tilt. A hand hanging from the rim
    // must not pull the neck into extension. All torques act in joint pairs.
    if(drop&&(held||fall.rush>0)&&!catching){
      const risk=smoothstep(chest.velocity.length(),.55,3.8)*smoothstep(timer,.13,.34)*(held?1:fall.rush);
      if(risk>.01){
        turn(head,clamp(face.y*1.35+.3,-.36,.86),-side*.22,-right.y*.52);
        sk.brace(head,dt,190*risk,9*risk,70*risk);
        if(face.y>.12){
          turn(chest,.78,-side*.28,-right.y*.34);
          sk.brace(chest,dt,440*risk,25*risk,195*risk);
        }
      }
    }
    const absorb=fall.vertical&&powered&&balance.contacts&&!held;
    if(absorb)main.local.slerp(vertical(yaw),.78);
    const drive=!powered?.026:edge?.43:held?.24:curling?.29:.115;
    const torque=absorb?480:edge?565:posted?405:plantedGrip?255:0;
    sk.actuate(dt,drive,torque,0);
  }
  function supported(){
    return balance.contacts>0||parts.some(p=>contact(p));
  }
  // When wedged between two obstacles, turn sideways so the shoulders can
  // clear the gap. This scan runs once per attempt, at crouched chest height.
  function riseHeading(floor){
    const origin=floor.clone().addScaledVector(UP,.73);
    const probe=dir=>world.castRay(new R.Ray(origin,dir),.9,true,
      undefined,undefined,undefined,undefined,external)?.timeOfImpact??Infinity;
    let heading=yaw,width=1.38;
    for(let i=0;i<8;i++){
      const angle=yaw+i*PI/8;
      const dir=new V(Math.sin(angle),0,Math.cos(angle));
      const front=probe(dir),back=probe(dir.negate());
      if(front+back>=width)continue;
      width=front+back;
      heading=wrap(angle+(front<back?PI:0));
    }
    return heading;
  }
  function rememberPose(){
    for(const p of parts){
      p.start=p.parent?p.parent.ori.clone().invert().multiply(p.ori):p.ori.clone();
    }
  }
  function blendFromImpact(progress){
    for(const p of parts)p.local.copy(p.start.clone().slerp(p.local,progress));
  }
  function bracePalms(dt){
    for(const a of hands.arms)if(a.contact?.n.y>.48){
      sk.brace(a.upper,dt,185,12,95);
      sk.brace(a.fore,dt,134,9,65);
    }
  }
  function beginRise(feet,retry=false){
    yaw=riseHeading(feet);
    // Measure whether we landed face-down, on the back, or on one shoulder.
    // Save the solved configuration before commanding any change in posture.
    const axis=new V(0,0,1).applyQuaternion(chest.ori);
    const side=new V(1,0,0).applyQuaternion(chest.ori);
    belly=clamp(-axis.y,-1,1);
    fromSide=side.y;
    const footReady=legs.some(l=>l.support&&l.grip>.45);
    const choice=plan.choose(belly,fromSide,fall,balance.grips,footReady,up.y);
    leading=choice.leading;
    balance.recovery=choice.route;
    highCatch=balance.grips?smoothstep(chest.point.y-feet.y,.94,1.27)*smoothstep(up.y,.55,.92):0;
    rememberPose();
    stage=choice.route==='feet'?'stand':retry||balance.grips?'prop':'gather';
    mode='rise';timer=supportTime=liftTime=planted=0;
    ankleReset=null;
  }
  function gather(dt,grounded){
    const route=balance.recovery;
    const prone=route==='prone',side=route==='side';
    const duration=prone?.39:side?.64:.56;
    const progress=smoothstep(timer,0,duration);
    balance.phase=prone?'На четвереньки':side?'Упор сбоку':'Садится';
    plan.gather(yaw,progress);
    blendFromImpact(progress);
    const support=prone?0:plan.post;
    hands.update(dt,fallDir,{stage:'rise',effort:smoothstep(timer,0,.24),
      post:support,free:side||progress>.42});
    const braced=balance.hands||balance.grips;
    sk.brace(chest,dt,340,26,140);
    sk.brace(head,dt,92,6,36);
    bracePalms(dt);
    sk.actuate(dt,.29+.15*progress,braced?385:grounded?125:0,0);
    const ready=prone?legs.some(l=>contact(l.shin)||contact(l.thigh)):
      up.y>.48&&(balance.contacts||contact(main)||braced);
    if(braced&&balance.press>.1)planted+=dt;
    if(balance.grips||timer>=duration&&((ready&&planted>.05)||timer>=duration+.32)){
      if(balance.grips)balance.recovery='grip';
      rememberPose();
      timer=0;stage='prop';
    }
  }
  // The rear knee posts under the pelvis. Bring the other ankle around
  // the outside of the ribs before loading it. Angles here are relative
  // to the floor heading, converted back to local motor targets below.
  function kneel(transfer,stand){
    const frame=vertical(yaw);
    const through=smoothstep(transfer,0,.8);
    const finish=stand;
    const bank=fromSide*.28*(1-through)-leading*.09*through;
    const heading=frame.clone().multiply(new Q().setFromEuler(euler.set(
      .27+.17*belly*(1-through),-.16*leading*(1-through),bank,'YXZ')));
    main.local.slerp(heading,1-finish);
    const bend=(p,x,y=0,z=0)=>p.local.slerp(new Q().setFromEuler(euler.set(x,y,z,'YXZ')),1-finish);
    bend(chest,.62-.26*through,.23*leading*(1-through),-bank*.55);
    bend(head,-.54+.14*through,-.12*leading);
    for(const l of legs){
      const front=l.s===leading;
      const sweep=front?.32*(1-through):.08;
      const hip=front?-1.72+.12*through:.13-.15*through;
      const shin=front?.57-.29*through:1.88;
      const thigh=new Q().setFromEuler(euler.set(hip,l.s*sweep,l.s*.12,'YXZ')).premultiply(frame);
      l.thigh.local.slerp(heading.clone().invert().multiply(thigh),1-finish);
      bend(l.shin,shin-hip);
      bend(l.foot,front?-shin:.96-shin,l.s*.08,-l.s*.08);
      // The free arm counterbalances the hip as the planted palm unloads.
      bend(l.upper,front?-.07:-.83,-l.s*.17,l.s*.23);
      bend(l.fore,front?-1.12:-.61);
    }
  }
  function recover(dt){
    timer+=dt;
    if(mode==='down'){
      state='Падение';
      if(roll&&shoulderRoll(dt))return;
      quiet=velocity.length()<1.25?quiet+dt:0;
      const held=balance.grips>0,grounded=supported();
      if(world.gravity.y>-.2||!grounded||timer<.44||(!held&&quiet<.1&&velocity.length()>1.9))return protect(dt);
      const floor=groundRay(main.point,1.38);
      if(!floor||floor.normal.y<.65)return protect(dt);
      const feet=main.point.clone().addScaledVector(DOWN,floor.timeOfImpact);
      const overhead=groundRay(feet.clone().addScaledVector(UP,2.24),2.15);
      if(overhead){state='Заблокирован';return protect(dt)}
      beginRise(feet);
    }
    state='Подъём';
    const grounded=supported();
    const grip=balance.grips>0;
    if((!grounded&&!grip&&air>.23&&velocity.y< -1.6&&
       (up.y<.68||!groundRay(main.origin,1.5)))||balance.speed>3.9){
      collapse(true);return protect(dt);
    }
    if(stage==='gather')return gather(dt,grounded);
    const footReady=legs.some(l=>l.support&&l.grip>.45);
    supportTime=footReady?supportTime+dt:0;
    const prop=stage==='prop',shift=stage==='shift';
    const landingRise=balance.recovery==='feet';
    const floorRise=!highCatch&&!grip&&!landingRise;
    const cautious=balance.recovery==='grip'||fall.ledge;
    const propDuration=floorRise?(cautious?.62:.55):.52,shiftDuration=floorRise?(cautious?.78:.64):.55;
    const pushing=prop?smoothstep(timer,.02,propDuration):1;
    const transfer=prop?0:shift?smoothstep(timer,0,shiftDuration):1;
    const stand=stage==='stand'?smoothstep(liftTime,0,floorRise?.96:.86):0;
    const low=1-stand;
    const t=transfer*.78+.22*stand;
    balance.phase=prop?(grip?'Подтягивание':'Упор'):shift?'Перенос веса':
      landingRise&&stand<.22?'Амортизация':'Выпрямление';
    normal.lerp(UP,.15).normalize();
    for(const l of legs)l.foot.load=l.support?l.grip/balance.contacts:0;
    if(!ankleReset&&t>.52&&up.y>.6&&balance.contacts){
      const rolled=legs.find(l=>l.support&&l.grip<.2);
      if(rolled)ankleReset={clock:0,side:rolled.s};
    }
    let unload=0;
    if(ankleReset){
      ankleReset.clock+=dt;
      unload=ankleReset.side*.82*Math.sin(PI*clamp(ankleReset.clock/.31,0,1));
      if(ankleReset.clock>.37)ankleReset=null;
    }
    // Start from the actual fall pose. Brace on an elbow, fold the nearer
    // knee underneath, then bring the trailing leg through into a low squat.
    // If a rail stopped the chest above waist level, leave the legs extended
    // enough to take the load. A deep kneel is for a fall all the way down.
    if(floorRise&&stand>0&&!ankleReset)unload=-leading*.76*Math.sin(stand*PI);
    pose(ZERO,0,(.48-.12*transfer)*low*(1-.64*highCatch),.12*low,unload);
    const split=(1-transfer)*leading*(1-.78*highCatch);
    if(floorRise){
      // A folded shin can rest on a crate while the other boot is close
      // to the floor. Stretch the free leg instead of kneeling into the gap.
      let reach=0;
      if(shift&&timer>1&&grounded&&!footReady&&up.y>.89&&balance.recovery==='grip'){
        const lower=legs[0].foot.origin.y<legs[1].foot.origin.y?legs[0]:legs[1];
        const upper=legs[0]===lower?legs[1]:legs[0];
        if(upper.foot.origin.y-lower.foot.origin.y>.4&&upper.grip<.2&&lower.grip>.75&&
          groundRay(lower.foot.origin,.62)?.normal.y>.65)reach=smoothstep(timer,1,1.35);
      }
      kneel(transfer,Math.max(stand,reach));
    }
    else if(transfer<1){
      const bank=fromSide*.36*(1-transfer);
      const pitch=(.29+.48*belly)*(1-transfer)*(1-.85*highCatch);
      main.local.multiply(new Q().setFromEuler(euler.set(pitch,-split*.19,bank)));
      turn(chest,(.4+.16*(1-transfer))*(1-.59*highCatch),split*.28,-bank*.68);
      turn(head,-.41+.22*highCatch,-split*.17,bank*.27);
      for(const l of legs){
        const swing=split*l.s;
        l.thigh.local.multiply(new Q().setFromEuler(euler.set(-.49*swing,0,l.s*.16*(1-transfer))));
        l.shin.local.multiply(new Q().setFromAxisAngle(new V(1,0,0),.21*swing));
      }
    }
    if(prop)blendFromImpact(pushing);
    const effort=(prop?smoothstep(timer,0,.28):1)*(1-transfer);
    // A palm trapped behind the trunk at a ledge must be freed so its
    // shoulder can rotate forward. Keep one anchor while the other posts.
    const lowGrip=hands.arms.some(a=>a.grip&&a.palm.y<main.origin.y+.1);
    const rest=grip&&(balance.contacts||contact(main)||legs.some(l=>contact(l.shin)||contact(l.thigh)));
    // Both feet can land on their insteps below a ledge. A hand held
    // behind the hip prevents either knee from turning under the body.
    // Unhook only after the floor is close enough for a new palm post.
    const seated=rest&&shift&&timer>.72&&up.y>.65&&!footReady&&balance.contacts&&
      groundRay(main.origin,.47)&&legs.every(l=>l.grip<.2&&groundRay(l.foot.origin,.17));
    // Two distant edges may pin the shoulders apart. Free just one hand
    // above a nearby landing. Release the other only when the lower body is
    // supported and both boots are close to a floor, never over open air.
    let release=seated?1:footReady&&up.y>.55?transfer:rest&&up.y>.25?transfer*(lowGrip?1:.6):0;
    if(grip&&shift&&timer>.72&&velocity.lengthSq()<.32&&(!footReady||up.y<.55)){
      const floor=groundRay(main.point,1.18);
      if(floor?.normal.y>.65){
        const feetNear=legs.filter(l=>groundRay(l.foot.origin,.52)?.normal.y>.65).length;
        const planted=feetNear===2&&rest;
        if(balance.grips===2&&feetNear&&(planted||hands.arms[0].palm.distanceTo(hands.arms[1].palm)>.94))
          release=Math.max(release,.6);
        else if(timer>1.04&&planted)release=1;
      }
    }
    const oneHand=balance.recovery==='back'||balance.recovery==='side';
    hands.update(dt,fallDir,{stage:'rise',effort,unload:release,leading:floorRise?leading:0,
      post:oneHand?plan.post:0,free:true});
    // Drive only through actual support. A free-floating torso gets no
    // external righting moment, even if it is in the middle of a rise.
    const usingArms=balance.hands>0||balance.grips>0;
    const support=grounded||usingArms;
    const control=floorRise?.31+.15*pushing+.18*transfer+.36*stand:prop?.13+.2*pushing:.33+.4*transfer+.27*stand;
    // The full-body drive takes over as the knees straighten. Leaving both
    // local hip springs at full damping here excites an alternating pelvic
    // rotation, since they share the same light parent.
    const brace=1-smoothstep(stand,.18,.79);
    if(floorRise&&brace>0){
      sk.brace(head,dt,95*brace,6*brace,36*brace);
      sk.brace(chest,dt,350*brace,28*brace,150*brace);
      bracePalms(dt);
      for(const l of legs){
        sk.brace(l.thigh,dt,265*brace,20*brace,145*brace);
        sk.brace(l.shin,dt,220*brace,15*brace,104*brace);
      }
    }
    for(const l of legs){
      const ankle=Math.max(brace,1-l.grip);
      if(floorRise&&l.s===leading)sk.brace(l.foot,dt,245*ankle,10*ankle,87*ankle);
      else if(transfer>.2)sk.brace(l.foot,dt,165*ankle,7.5*ankle,65*ankle);
    }
    const torque=prop?(usingArms?405:footReady?205:85):390+250*t;
    const pressure=sk.liveMass*Math.max(0,-world.gravity.y)*.9*(1-low)*legPower();
    sk.actuate(dt,control,support?torque:0,pressure);
    // If a boot is hooked above the weight-bearing foot, slide the hips
    // away from the obstruction. The planted sole supplies the traction.
    if(stand>.6&&footReady&&balance.contacts===2){
      const stuck=legs.find(l=>l.grip<.2);
      if(stuck){
        const free=legs.find(l=>l!==stuck);
        const away=free.foot.origin.clone().sub(stuck.foot.origin);
        // When the boot rolls under a low hip, repeating the ankle lift
        // alone cannot unload it. Shift weight towards the planted sole.
        const pinned=stand===1&&timer>1.3&&main.origin.y-center.y<.68;
        if(away.y<-.3||pinned){
          const axis=flat(away).normalize();
          const accel=clamp((.88-relativeV.dot(axis))*7,0,Math.max(0,-world.gravity.y)*.55);
          const j=axis.multiplyScalar(accel*dt);
          for(const p of parts)if(!p.loose)p.body.applyImpulse(scratch.copy(j).multiplyScalar(p.mass),true);
          if(free.support.body?.isDynamic())free.support.body.applyImpulseAtPoint(j.multiplyScalar(-sk.liveMass),free.support.point,true);
        }
      }
    }
    if(prop){
      if((balance.press>.1||balance.grips)&&timer>.06)planted+=dt;
      if(timer>propDuration&&(planted>.08||footReady&&up.y>.45||timer>1.05&&grounded)){
        stage='shift';timer=0;
      }
    }else if(shift){
      if(timer>shiftDuration&&supportTime>.045&&up.y>.48){stage='stand';timer=0}
    }else{
      if(footReady||balance.contacts&&up.y>.68)liftTime+=dt;
      // When a released boot is already level and clear of the obstacle,
      // let the normal step controller finish placing it.
      const clear=balance.recovery==='side'&&stand>.85&&up.y>.96&&balance.contacts===1&&balance.speed<.75&&legs.every(l=>l.grip>.82);
      if((clear||stand===1&&!ankleReset)&&up.y>.86&&main.origin.y-center.y>.68&&footReady){
        mode='active';cooldown=.24;air=0;hands.clear();balance.phase=balance.recovery='';return;
      }
    }
    // A slow foot placement is not a new fall. Keep the brace until there
    // is a support transfer. If no progress is possible, change the leading
    // leg and try a fresh push from the measured posture without going limp.
    // Perched on an edge after releasing a rail. Both soles are still
    // above the landing, so start a fresh palm push instead of kneeling
    // into the air until the ordinary slow-placement timeout.
    const perched=shift&&balance.recovery==='grip'&&!grip&&!balance.contacts&&
      up.y>.65&&timer>1&&velocity.lengthSq()<.04&&grounded&&legs.every(l=>!groundRay(l.foot.origin,.32));
    if((perched||timer>(stage==='stand'?1.6:2.25))&&(!footReady||up.y<.55)&&grounded){
      const previous=leading;
      // A seated pelvis on the rim can sit above the usual reach of the
      // probe. Scan farther only with an existing contact and no free fall.
      const floor=groundRay(main.point,perched?1.62:1.42);
      if(floor){
        beginRise(main.point.clone().addScaledVector(DOWN,floor.timeOfImpact),true);
        leading=-previous;
      }
    }
  }

  function legPower(){
    return Math.min(main.drive,chest.drive,...legs.map(l=>Math.min(l.thigh.drive,l.shin.drive,l.foot.drive)));
  }
  function fault(){
    if(chest.loose||main.health.strain>=1||chest.health.strain>=1)return 'Каркас разрушен';
    if(head.loose||head.health.strain>=1)return 'Нет связи с головой';
    return '';
  }
  // The head houses the motion controller. Limb accumulators can still
  // cushion a fall without commands, traction, grasp or an upright target.
  function emergency(dt){
    evade.clear();
    guardReflex.clear();
    hands.clear();mode='down';roll=stagger=rescue=null;
    state=fault();balance.phase=balance.recovery='';
    if(chest.loose)return;
    main.local.copy(main.ori);turn(chest,.34);turn(head,.41);
    for(const l of legs){
      turn(l.upper,-.84,0,l.s*.33);turn(l.fore,-1.64);
      turn(l.thigh,-.94);turn(l.shin,1.52);turn(l.foot,-.46);
    }
    sk.actuate(dt,.036,0,0);
  }
  function step(dt,move=ZERO,viewYaw,attention){
    guardReflex.advance(dt);
    const before=mechanics.broken;
    mechanics.tick(dt,powered&&!fault());
    if(before!==mechanics.broken)hands.clear();
    sk.measure();sense(dt);
    if(fault())return emergency(dt);
    if(legPower()<.2){
      if(mode!=='down')collapse();
      timer+=dt;roll=null;protect(dt);
      balance.phase='';state='Нет опоры';return;
    }
    if(!powered){timer+=dt;protect(dt);return}
    cooldown=Math.max(0,cooldown-dt);jumpTime=Math.max(0,jumpTime-dt);
    pushLean*=Math.exp(-dt*4.6);reflex*=Math.exp(-dt*2.8);landing*=Math.exp(-dt*8);
    if(mode==='active'&&cooldown===0){
      let fast=jumpTime<=0&&balance.speed>4.5&&balance.margin<-.81;
      if(!stagger&&balance.speed>3.25&&balance.margin<-.58&&jumpTime<=0&&up.y>.84&&
        balance.contacts&&impact.length()>1&&!hands.nearby()){
        const dir=flat(relativeV.clone()).normalize();
        const ahead=main.origin.clone().addScaledVector(dir,clamp(balance.speed*.61,1,3.8));
        const step=groundRay(ahead,1.42);
        if(step&&step.normal.y>.65){
          const local=dir.clone().applyQuaternion(vertical(-yaw));
          stagger={time:0,initial:balance.speed,dir,side:Math.sign(Math.abs(local.x)>.35?local.x:local.z)||1};
        }
      }
      if(stagger){
        redirectStep();
        stagger.time+=dt;
        balance.phase=stagger.prior?'Меняет опору':'Ловит баланс';
        const placing=stagger.prior&&up.y>.84&&air<.12&&balance.speed<stagger.initial&&balance.speed<4;
        // In a fast oblique fall the trailing forearm and opposite shin
        // cross if the outside foot is still reaching when the roll starts.
        // Tuck earlier only over clear, level ground, after the catch step.
        const lateral=Math.abs(stagger.dir.x*Math.cos(yaw)-stagger.dir.z*Math.sin(yaw));
        const forward=stagger.dir.z*Math.cos(yaw)+stagger.dir.x*Math.sin(yaw);
        const early=!placing&&stagger.time>=.18&&stagger.time<.24&&stagger.initial>6.6&&
          forward>.74&&lateral>.16&&up.y>.52&&!balance.grips&&!hands.nearby()&&rollLane(stagger.dir).clear;
        fast=(early||stagger.time>=(placing?.34:.24))&&balance.margin<-.35&&balance.speed+.5*stagger.initial>5;
        if(stagger.time>=.73){
          stagger=rescue=null;balance.phase='';
        }
      }
      // Start protecting the head before a high drop builds up full speed.
      // A regular jump has less energy at landing and keeps its normal gait.
      let hardLanding=relativeV.y< -6.35;
      if(air>.2&&relativeV.y< -1.6&&!hardLanding&&world.gravity.y<-.1){
        // Высоту смотрит там, куда летит: под ним пол, а впереди может быть платформа.
        const ahead=main.origin.clone().add(flat(velocity.clone()).multiplyScalar(.28));
        const height=Math.min(groundRay(main.origin,12)?.timeOfImpact??12,groundRay(ahead,12)?.timeOfImpact??12)-HIP;
        hardLanding=relativeV.y**2-2*world.gravity.y*Math.max(0,height)>6.35**2;
      }
      if(up.y<.62||fast||hardLanding||main.origin.y-center.y<.37)collapse();
    }
    if(mode==='active')active(dt,move,viewYaw,attention);
    else recover(dt);
  }
  // Касается ли деталь корпуса прямо сейчас.
  function touches(item){
    for(const p of parts){
      let hit=false;world.contactPair(p.collider,item.collider,m=>{if(m.numContacts()>0)hit=true});
      if(hit)return true;
    }
    return false;
  }
  function push(direction,strength){
    const delta=direction.clone().normalize().multiplyScalar(strength);
    // A broad shove to the upper body, with the strongest impulse at the chest.
    for(const p of parts){
      if(p.loose)continue;
      const amount=p.mass*.58+(p===chest?sk.liveMass*.29:p===main?sk.liveMass*.13:0);
      p.body.applyImpulse(scratch.copy(delta).multiplyScalar(amount),true);
    }
    hit.copy(direction).applyQuaternion(vertical(-yaw));reflex=clamp(strength*.36,0,1);
    pushLean=clamp(strength*.113,0,.39);
    if(powered&&mode==='active'&&!fault())state='Балансировка';
  }
  // power меньше 1 - лёгкий подскок на месте.
  function jump(move=ZERO,power=1){
    if(fault()||mode!=='active'||!powered||air>.04||!balance.contacts||jumpTime>0||world.gravity.y>-.2||legPower()<.45)return false;
    const dv=new V(0,5.13*power*legPower()-relativeV.y,0);
    if(move.lengthSq()){dv.x=move.x*SPEED-relativeV.x;dv.z=move.z*SPEED-relativeV.z}
    for(const p of parts)if(!p.loose)p.body.applyImpulse(scratch.copy(dv).multiplyScalar(p.mass),true);
    for(const s of supportPoints)if(s.body?.isDynamic())s.body.applyImpulseAtPoint(scratch.copy(dv).multiplyScalar(-sk.liveMass/balance.contacts),s.point,true);
    jumpTime=.19;return true;
  }
  // Цвет глаз и огней. Им робот показывает настроение.
  let glowing=0x5dfff8;
  function glow(hex){if(hex!==glowing){glowing=hex;if(powered)model.light.color.setHex(hex)}}
  function setPower(on){
    powered=!!on;model.light.color.setHex(powered?glowing:0x1b2b30);
    if(!powered)collapse();
    else if(mode==='down'){timer=1;state='Перезапуск'}
  }
  function reset(pos,heading=0){
    evade.clear(true);
    guardReflex.clear(true);
    mechanics.service();
    yaw=heading;phase=effort=reflex=air=landing=jumpTime=timer=quiet=cooldown=pushLean=stepDelay=0;
    roll=stagger=rescue=null;hands.clear();balance.phase=balance.recovery='';
    lastVelocity.setScalar(0);
    hit.setScalar(0);moveLocal.setScalar(0);lean.setScalar(0);normal.copy(UP);
    mode='active';state='Равновесие';setPower(true);
    Object.assign(balance,{steps:0,margin:0,speed:0,contacts:0});
    for(const l of legs)l.foot.load=l.swingTime=l.level=l.clearance=0;
    pose(ZERO,0,0,0);
    sk.reset(pos.clone().addScaledVector(UP,HIP));
  }
  // Перенос целиком, поза и скорость сохраняются: телепорт.
  function warp(shift){
    const pose=sk.poseSnapshot(),speed=parts.map(p=>[p.body.linvel(),p.body.angvel()]);
    for(const p of pose){p[0]+=shift.x;p[1]+=shift.y;p[2]+=shift.z}
    hands.clear();evade.clear(true);sk.restorePose(pose);
    parts.forEach((p,i)=>{p.body.setLinvel(speed[i][0],true);p.body.setAngvel(speed[i][1],true)});
  }
  function feet(){
    const left=legs[0].foot.body.translation(),right=legs[1].foot.body.translation();
    return new V().copy(left).lerp(right,.5).addScaledVector(DOWN,SOLE);
  }
  function restorePose(data){
    if(!sk.restorePose(data))return;
    if(!powered||UP.clone().applyQuaternion(chest.ori).y<.63)collapse();
  }
  reset(position);
  function strike(index,direction,energy){
    mechanics.strike(index,direction,energy);
    if(mechanics.broken)hands.clear();
  }
  function sync(alpha){sk.sync(alpha);mechanics.plates.sync(alpha)}
  function dispose(){mechanics.plates.clear();sk.dispose()}
  return {root,body,bodies,mass,eye,feet,step,sync,push,jump,warp,glow,touches,releaseGrip:()=>hands.clear(),ownLoad:f=>{own=f},setPower,reset,balance,mechanics,strike,
    bodyFor:sk.bodyFor,poseSnapshot:sk.poseSnapshot,restorePose,dispose,
    get fault(){return fault()},get fallen(){return !!fault()||mode!=='active'},get powered(){return powered},get state(){return fault()||state},get yaw(){return yaw}};
}
