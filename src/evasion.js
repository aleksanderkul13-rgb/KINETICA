import R from '@dimforge/rapier3d-compat';
import {Vector3 as V,Quaternion as Q,Euler,MathUtils} from 'three';

const {clamp,smoothstep}=MathUtils;
const UP=new V(0,1,0);
// Keep clearance at both shin and shoulder height along the whole step.
const bodySpace=new R.Cuboid(.54,.91,.35);
const reaction=.065;

function halfSpan(collider,axis){
  const n=axis.clone().applyQuaternion(new Q().copy(collider.rotation()).invert());
  switch(collider.shapeType()){
    case R.ShapeType.Cuboid:{
      const h=collider.halfExtents();
      return Math.abs(n.x)*h.x+Math.abs(n.y)*h.y+Math.abs(n.z)*h.z;
    }
    case R.ShapeType.Cylinder:
      return Math.abs(n.y)*collider.halfHeight()+Math.hypot(n.x,n.z)*collider.radius();
    case R.ShapeType.ConvexPolyhedron:{
      const vertices=collider.vertices();
      let radius=0;
      for(let i=0;i<vertices.length;i+=3)radius=Math.max(radius,
        Math.abs(vertices[i]*n.x+vertices[i+1]*n.y+vertices[i+2]*n.z));
      return radius;
    }
    default:return .45;
  }
}

// Plan a sidestep in the support frame. Foot positions are IK targets only.
// Actual travel comes from the same bounded traction as ordinary walking.
export function createEvasion({world,main,legs,chest,head,groundRay,external,balance,surfaceV,relativeV}){
  let plan=null,cooldown=0;
  const frame=new Q(),inverse=new Q(),goal=new Q(),angles=new Euler(0,0,0,'YXZ');
  const temp=new V(),velocity=new V();
  function clear(reset=false){
    if(reset)cooldown=0;
    plan=null;balance.dodge='';balance.dodgeSide=0;
  }
  clear();

  function lane(start,dir,travel,c,groundY){
    const from=start.clone().setY(groundY+1.09);
    if(world.castShape(from,frame,dir,bodySpace,0,travel,true,undefined,undefined,c,undefined,external))return false;
    const steps=Math.ceil((travel+.34)/.26);
    for(let i=1;i<=steps;i++){
      const origin=from.clone().addScaledVector(dir,(travel+.34)*i/steps).setY(groundY+.38);
      const floor=groundRay(origin,.55);
      if(!floor||floor.normal.y<.85||Math.abs(floor.timeOfImpact-.38)>.13||floor.collider.friction()<.2)return false;
    }
    return true;
  }
  function choose({collider:c,eta},power){
    if(eta<.43||balance.contacts!==2||balance.speed>.85||world.gravity.y>=-.5||power<.5)return;
    const motion=new V().subVectors(c.parent().linvel(),surfaceV);
    const falling=Math.hypot(motion.x,motion.z)<2.4;
    // A nearly vertical drop has no reliable horizontal normal. Compare
    // the two lateral exits at its projected landing position instead.
    const axis=falling?new V(1,0,0).applyQuaternion(frame):new V(-motion.z,0,motion.x).normalize();
    const relative=new V().subVectors(c.translation(),main.origin);
    if(falling)relative.addScaledVector(motion,eta);
    const offset=relative.dot(axis);
    const width=halfSpan(c,axis);
    const groundY=(legs[0].support.point.y+legs[1].support.point.y)*.5;
    const grip=Math.min(...legs.map(l=>l.grip));
    const acceleration=-world.gravity.y*.94*power*grip;
    const time=eta-reaction;
    const capacity=Math.min(2.85*time,.42*acceleration*time*time);
    // Prefer the nearer exit. A blocked short route only makes the far
    // side a candidate if there is actually enough time to clear it.
    const preferred=offset>0?-1:1;
    for(const sign of [preferred,-preferred]){
      const dir=axis.clone().multiplyScalar(sign);
      const need=width+.60+sign*offset;
      if(need>capacity||need>1.17)continue;
      const travel=clamp(need+.10,.56,1.19);
      const start=main.origin.clone();
      if(!lane(start,dir,travel,c,groundY))continue;
      const local=dir.clone().applyQuaternion(inverse);
      const lead=Math.abs(local.x)>.15?Math.sign(local.x):Math.sign(local.z);
      const feet=legs.map(l=>l.foot.origin.clone().sub(start));
      return {c,dir,start,feet,travel,lead,local,groundY,time:0,transfer:0,settled:0,braking:false};
    }
  }

  function update(dt,threat,yaw,power,ready){
    cooldown=Math.max(0,cooldown-dt);
    frame.setFromAxisAngle(UP,yaw);inverse.copy(frame).invert();
    if(!plan&&ready&&threat&&!cooldown)plan=choose(threat,power);
    if(!plan)return null;
    const p=plan;
    const {dir,start,travel,lead,local}=p;
    p.time+=dt;
    start.addScaledVector(surfaceV,dt);
    p.groundY+=surfaceV.y*dt;
    const t=p.time-reaction;
    const distance=temp.subVectors(main.origin,start).dot(dir);
    const remaining=travel-distance;
    const speed=relativeV.dot(dir);
    // Finishing the step is important even when our own motion has
    // removed us from the predicted collision path.
    if(!p.braking&&remaining>.1&&t<.53){
      if(!p.c.isValid()||!lane(main.origin,dir,remaining,p.c,p.groundY))p.braking=true;
    }
    if(threat&&(threat.collider!==p.c||threat.eta<.24&&remaining-speed*threat.eta>.18))p.braking=true;
    if(p.braking&&t<.03){clear();cooldown=.36;return null}
    const leading=legs.find(l=>l.s===lead);
    if(!p.transfer&&(t>.39||leading.support&&(p.braking||t>.25&&distance>.16)))p.transfer=p.time;
    const shift=p.transfer?p.time-p.transfer:0;
    const fade=1-smoothstep(shift,.20,.43);
    if(shift>.23&&balance.contacts===2&&balance.speed<.52)p.settled+=dt;
    if(p.settled>.065||fade<=0||p.time>1.02){
      clear();cooldown=.16;return null;
    }
    const ramp=smoothstep(p.time,0,.16)*fade;
    const pace=p.braking?0:Math.min(2.64,Math.max(0,remaining)*9,Math.sqrt(Math.max(0,2*-world.gravity.y*.51*remaining)));
    velocity.copy(dir).multiplyScalar(pace*smoothstep(t,-.012,.045));
    const stride=p.braking?clamp(distance+.14,.12,travel):travel;
    for(const [i,l] of legs.entries()){
      const first=l.s===lead;
      const stage=first?clamp(t/.31,0,1):clamp(shift/.28,0,1);
      const lift=Math.sin(stage*Math.PI);
      const goal=temp.copy(start).add(p.feet[i]).addScaledVector(dir,(first?Math.min(stride,.68):stride)*smoothstep(stage,0,1))
        .sub(main.origin).applyQuaternion(inverse);
      l.catchX=l.s*clamp(l.s*goal.x-.156,-.035,.49);
      l.catchZ=clamp(goal.z,-.4,.4);
      l.catchLift=lift*(first?.95:.61)*(p.braking?(first?.55:.18):1);
    }
    p.velocity=velocity;
    p.lean=ramp*(1-smoothstep(t,.45,.69))*(p.braking?.35:1);
    p.crouch=ramp*(p.braking?.09:.089+.045*(1-smoothstep(t,.27,.54)));
    p.cover=p.braking||!!threat&&threat.eta<.16;
    balance.dodgeSide=Math.abs(local.x)>.15?Math.sign(local.x):0;
    balance.dodge=p.braking?'Тормозит':p.transfer?'Перенос веса':'Уклонение';
    return p;
  }
  function pose(){
    const {local,lean,lead,time}=plan;
    // The head keeps tracking the object as the upper body leaves its line.
    chest.local.multiply(goal.setFromEuler(angles.set(.12*lean*local.z,-.24*local.x*lean,-.28*local.x*lean)));
    head.local.multiply(goal.setFromEuler(angles.set(.13*lean,-.21*local.x*lean,.15*local.x*lean)));
    const strength=smoothstep(time,.02,.2)*(1-smoothstep(time,.52,.79));
    for(const l of legs){
      const outside=l.s===lead;
      l.upper.local.slerp(goal.setFromEuler(angles.set(outside?-.4:-.72,-.3*l.s,(outside?.54:.04)*l.s)),strength);
      l.fore.local.slerp(goal.setFromEuler(angles.set(outside?-.86:-1.64,0,0)),strength);
    }
  }
  return {update,pose,clear};
}
