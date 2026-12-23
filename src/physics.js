import * as T from 'three';
import R from '@dimforge/rapier3d-compat';

export const V = T.Vector3, Q = T.Quaternion;
export const v = o => new V().copy(o), q = o => new Q().copy(o);
export const dt = 1/60;
export const parts = {
  crate:  ['Груз',   [.9,.9,.9], 65],
  beam:   ['Балка', [2.6,.25,.34], 24],
  panel:  ['Плита', [2,.16,1.4], 42],
  pillar: ['Опора', [.4,1.8,.4], 20],
  wheel:  ['Колесо', [.34,1.04,1.04], 12],
  motor:  ['Мотор', [.6,.88,.6], 15],
  gyro:   ['Гироскоп', [.62,.62,.62], 10],
  deck:   ['Стенд 01',[6,.36,6], 180],
  base:   ['Основание',[2.2,.72,2.2], 500]
};
export const catalog = Object.keys(parts).slice(0,7);
export const defaultSettings = () => ({gravity:9.81,wind:0,precision:false,stabilizer:true, gain:100, x:true, z:true});
export function configureWorld(world,settings){
  world.gravity=new V(0,-settings.gravity,0);
  world.numSolverIterations=settings.precision?16:8;
  world.maxCcdSubsteps=settings.precision?6:3;
  world.forEachRigidBody(b=>b.wakeUp());
}
export function createWorld(){
  const world = new R.World(new V(0,-9.81,0));
  world.timestep=dt;
  world.numSolverIterations=8;
  world.maxCcdSubsteps=3;
  const wall=(x,y,z,w,h,d)=>world.createCollider(R.ColliderDesc.cuboid(w,h,d).setTranslation(x,y,z).setFriction(.85));
  wall(0,-.5,0,15,.5,15);
  for(const s of [-1,1]){
    wall(s*13.7,6,0,.4,6,14);
    wall(0,6,s*13.7,14,6,.4);
  }
  wall(0,11.3,0,14,.5,14);
  return world;
}
export function addBody(world,type,pos,rot=new Q(),mass=parts[type]?.[2]??25,fixed=false,custom) {
  const size=custom?.size||parts[type][1];
  const desc=fixed?R.RigidBodyDesc.fixed():R.RigidBodyDesc.dynamic();
  const body=world.createRigidBody(desc.setTranslation(pos.x,pos.y,pos.z).setRotation(rot)
    .setLinearDamping(.09).setAngularDamping(type==='deck'?.85:.22).setCcdEnabled(!fixed));
  let shape;
  if(custom)shape=R.ColliderDesc.convexHull(custom.vertices);
  else if(type==='deck')shape=R.ColliderDesc.cylinder(.18,3);
  else if(type==='base')shape=R.ColliderDesc.cylinder(.3,1.05).setTranslation(0,-.06,0);
  else if(type==='wheel')shape=R.ColliderDesc.cylinder(.17,.52).setRotation(new Q().setFromAxisAngle(new V(0,0,1),Math.PI/2));
  else if(type==='motor')shape=R.ColliderDesc.cuboid(.30,.44,.30).setTranslation(0,-.14,0);
  else shape=R.ColliderDesc.cuboid(...size.map(s=>s*.5));
  const collider=world.createCollider(shape.setMass(mass).setFriction(type==='wheel'?1.5:.82).setRestitution(.04),body);
  return {body,collider,type,mass,fixed,active:true,rpm:45,surface:'standard'};
}
export function bearing(world,base,deck){
  let joint=world.createImpulseJoint(R.JointData.spherical(new V(0,.36,0),new V()),base.body,deck.body,true);
  joint.setContactsEnabled(false);
  return joint;
}
export function applyGyro(body,settings,scale=1){
  if(!settings.stabilizer||!settings.gain||!body.isDynamic())return;
  // A bounded PD controller applies impulses. The bearing still carries the full load.
  let up=new V(0,1,0).applyQuaternion(body.rotation()), w=body.angvel();
  const gain=settings.gain/100;
  // Keep the damping impulse below one step of angular momentum even on a tiny rotor.
  const inertia=body.principalInertia();
  const force=Math.min(scale*dt,.84*Math.min(inertia.x,inertia.y,inertia.z)/(5000*Math.sqrt(gain)));
  let torque=new V(settings.x?(-up.z*21000*gain-w.x*5000*Math.sqrt(gain)):0,-w.y*850,
                   settings.z?(up.x*21000*gain-w.z*5000*Math.sqrt(gain)):0);
  body.applyTorqueImpulse(torque.clampLength(0,7000*gain).multiplyScalar(force),true);
}
export function makeLink(world,a,b,kind,point,axis='x',options={}){
  const A=a.body, B=b.body;
  const qa=q(A.rotation()), qb=q(B.rotation());
  const anchor=(body,p=point)=>v(p).sub(body.translation()).applyQuaternion(q(body.rotation()).invert());
  const ca=anchor(A), cb=anchor(B);
  let link={a,b,kind,point,axis,joints:[],anchor:ca};
  const attach=(data,first,second)=>{
    let joint=world.createImpulseJoint(data,first,second,true);
    joint.setContactsEnabled(false);link.joints.push(joint);return joint;
  };
  if(kind==='spring'||kind==='rope'){
    for(const item of [a,b]){
      if(!item.flexCount){
        item.flexCount=0;item.previousPrediction=item.body.softCcdPrediction();
        item.body.setSoftCcdPrediction(Math.max(item.previousPrediction,.12));
      }
      item.flexCount++;
    }
    const end=options.end??point;
    link.end=anchor(B,end);
    link.length=options.length??T.MathUtils.clamp(point.distanceTo(end),.05,40);
    link.stiffness=options.stiffness??2000;
    link.damping=options.damping??100;
    rebuildSuspension(world,link);
  }else if(kind==='weld'){
    attach(R.JointData.fixed(ca,new Q(),cb,qb.invert().multiply(qa)),A,B);
  }else{
    // Two coincident bearing pairs constrain a line in world space even
    // when the local axes differ. No lightweight intermediary to stretch.
    const dir=new V();dir[axis]=1;
    const other=v(dir).applyQuaternion(qa).applyQuaternion(qb.clone().invert());
    if(other.dot(dir)<.99999){
      for(const d of [-.4,.4]){
        attach(R.JointData.spherical(v(ca).addScaledVector(dir,d),v(cb).addScaledVector(other,d)),A,B);
      }
      link.bearingAxis=dir;
    }else link.motor=attach(R.JointData.revolute(ca,cb,dir),A,B);
    link.drive=[a,b].find(p=>p.type==='motor');
    updateDrive(link);
  }
  return link;
}
// The relief damper dissipates extreme preload instead of allowing an
// edited rest length to launch a 1 kg payload through the walls in one tick.
// A shortened cable winds in progressively, keeping its unilateral limit.
export function rebuildSuspension(world,link,checkOnly=false){
  const {kind,length,anchor,end,stiffness,damping}=link;
  const A=link.a.body,B=link.b.body;
  const gap=v(anchor).applyQuaternion(A.rotation()).add(A.translation())
    .distanceTo(v(end).applyQuaternion(B.rotation()).add(B.translation()));
  const error=Math.abs(gap-length);
  const inverseMass=(A.isDynamic()?1/A.mass():0)+(B.isDynamic()?1/B.mass():0);
  const speed=error*Math.sqrt(stiffness*inverseMass);
  const relief=kind==='spring'&&speed>26;
  // Limit peak acceleration as well as velocity: in a trapped assembly
  // a very stiff spring can overpower even the solver's floor contact.
  const k=relief?Math.min(stiffness,180/(inverseMass*error)):stiffness;
  const d=relief?Math.min(60/inverseMass,Math.max(damping,k*error/10)):damping;
  const reach=kind==='rope'?Math.max(length,gap-.22):length;
  if(checkOnly&&reach===link.reach&&relief===link.relief&&Math.abs(k-link.k)<k*.1&&Math.abs(d-link.d)<Math.max(1,d*.1))return;
  link.k=k;link.d=d;
  link.reach=reach;
  link.relief=relief;
  for(const j of link.joints)world.removeImpulseJoint(j,true);
  const joint=kind==='rope'?R.JointData.rope(reach,anchor,end):
    R.JointData.spring(length,k,d,anchor,end);
  link.joints=[world.createImpulseJoint(joint,A,B,true)];
}
export function shaftSpeed(link){
  const n=new V();n[link.axis]=1;
  n.applyQuaternion(link.a.body.rotation());
  return v(link.b.body.angvel()).sub(link.a.body.angvel()).dot(n);
}
// A skew mount has no native revolute motor. Its drive supplies a bounded
// torque couple around the same line as both bearings.
export function driveBearing(link){
  if(!link.bearingAxis||!link.drive?.active)return;
  const a=link.a.body,b=link.b.body;
  const n=v(link.bearingAxis).applyQuaternion(a.rotation());
  function mobility(body){
    if(!body.isDynamic())return 0;
    const i=body.effectiveWorldInvInertia();
    return n.x*n.x*i.m11+n.y*n.y*i.m22+n.z*n.z*i.m33+
      2*(n.x*n.y*i.m12+n.y*n.z*i.m23+n.x*n.z*i.m13);
  }
  const inv=mobility(a)+mobility(b);
  if(inv<=0)return;
  const delta=link.drive.rpm*Math.PI/30-shaftSpeed(link);
  n.multiplyScalar(T.MathUtils.clamp(delta*(1-Math.exp(-18*dt))/inv,-260*dt,260*dt));
  if(b.isDynamic())b.applyTorqueImpulse(n,true);
  if(a.isDynamic())a.applyTorqueImpulse(n.negate(),true);
}
export function updateDrive(link){
  if(link.drive){
    link.motor?.configureMotorVelocity(link.drive.active?link.drive.rpm*Math.PI/30:0,link.drive.active?18:0);
    link.a.body.wakeUp();link.b.body.wakeUp();
  }
}
export function removeLink(world,link){
  for(const joint of link.joints)world.removeImpulseJoint(joint,true);
  if(link.end)for(const item of [link.a,link.b]){
    if(--item.flexCount===0)item.body.setSoftCcdPrediction(item.previousPrediction);
  }
}
export function fix(item,on){
  item.fixed=on;item.body.setBodyType(on?R.RigidBodyType.Fixed:R.RigidBodyType.Dynamic,true);
  item.body.enableCcd(!on);
  stopBody(item.body);
}
export function stopBody(body){
  body.setLinvel(new V(),true);body.setAngvel(new V(),true);
}
export function tilt(deck){
  return Math.acos(T.MathUtils.clamp(new V(0,1,0).applyQuaternion(deck.body.rotation()).y,-1,1))*180/Math.PI;
}
export function support(type,rot,normal) {
  const n=v(normal).applyQuaternion(q(rot).invert());
  if(type==='wheel')return Math.abs(n.x)*.17+Math.hypot(n.y,n.z)*.52;
  return n.toArray().reduce((s,c,i)=>s+Math.abs(c)*parts[type][1][i]/2,type==='motor'?.14*n.y:0);
}
