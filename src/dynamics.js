import {Vector3 as V,Quaternion as Q,Matrix3 as M,MathUtils} from 'three';
import R from '@dimforge/rapier3d-compat';
import {real} from './rigid.js';

const {clamp}=MathUtils;
const {Average,Min,Max}=R.CoefficientCombineRule;

// Surface treatments change contact properties independently of payload mass.
// Ice limits friction on either side. Elastic rubber supplies the rebound.
export const surfaces={
  standard:['Штатное',.82,.04,Average,Average],
  ice:['Лёд',.035,.055,Min,Average],
  steel:['Сталь',.34,.26,Min,Max],
  rubber:['Резина',1.45,.78,Average,Max],
  pad:['Демпфер',1.8,0,Average,Min]
};
export function setSurface(item,key){
  const [,friction,restitution,frictionRule,bounceRule]=surfaces[key];
  item.surface=key;
  item.collider.setFriction(key==='standard'&&item.type==='wheel'?1.5:friction);
  item.collider.setFrictionCombineRule(frictionRule);
  item.collider.setRestitution(restitution);
  item.collider.setRestitutionCombineRule(bounceRule);
  item.body.wakeUp();
}

const arm=new M(),response=new M(),offset=new V(),impulse=new V();
// Implicit spring at a point. W = inverse mass * I - [r]× I⁻¹ [r]×.
// Solve against point velocity, including angular motion from the previous
// impulse. A softer response for heavy loads still permits lifting 500 kg.
export function pullAtPoint(part,point,target,dt,limb=false){
  const body=real(part); // сваренную постройку тянет целиком
  if(!body.isDynamic())return 0;
  const m=body.mass(),slow=m>520||part.whole?.members.size>2;
  const frequency=clamp(32*(12/m)**.22,13,42);
  const k=limb?3600:m*frequency*frequency;
  const damping=2*Math.sqrt(k*m)+dt*k;
  const {x,y,z}=offset.subVectors(point,body.worldCom()),i=body.effectiveWorldInvInertia();
  arm.set(0,-z,y,z,0,-x,-y,x,0);
  response.set(i.m11,i.m12,i.m13,i.m21,i.m22,i.m23,i.m31,i.m32,i.m33)
    .multiply(arm).premultiply(arm).multiplyScalar(-dt*damping);
  for(const j of [0,4,8])response.elements[j]+=1+dt*damping*body.invMass();
  // Постройку в тонну рукой не раскрутить: тяга чуть больше веса, поднимается она медленно.
  const limit=limb?Math.min(1900*dt,4.6*m):slow?m*dt*15:m*dt*(35+frequency*2.7);
  impulse.subVectors(target,point);
  if(!limb)impulse.clampLength(0,slow?.35:30/frequency);
  impulse.multiplyScalar(k).addScaledVector(body.velocityAtPoint(point),-damping)
    .multiplyScalar(dt).applyMatrix3(response.invert()).clampLength(0,limit);
  body.applyImpulseAtPoint(impulse,point,true);
  return impulse.length()/dt;
}

// Keep velocities from the incoming side of the solve. Using the outgoing
// speed of a striking object misses blows when the object stops on contact.
const previous=new WeakMap();
export function sampleMotion(body){
  let s=previous.get(body);
  if(!s){
    s={pos:new V(),rot:new Q(),com:new V(),spin:new V(),velocity:new V()};
    previous.set(body,s);
  }
  s.pos.copy(body.translation());s.rot.copy(body.rotation());
  s.com.copy(body.worldCom());s.velocity.copy(body.linvel());s.spin.copy(body.angvel());
}
export function incomingVelocity(body,point){
  const s=previous.get(body);
  return s?new V().subVectors(point,s.com).cross(s.spin).negate().add(s.velocity):body.velocityAtPoint(point);
}
export function renderPose(node,body,alpha){
  const s=previous.get(body);
  node.position.copy(body.translation());node.quaternion.copy(body.rotation());
  if(s&&alpha<1){
    node.position.lerp(s.pos,1-alpha);
    node.quaternion.slerp(s.rot,1-alpha);
  }
}

const localFlow=new V(),force=new V(),orientation=new Q();
// Wind tunnel mode adds pressure on projected faces, using air speed
// relative to the moving body in each of its three local directions.
export function windLoad(body,size,wind,dt){
  if(!wind||!body.isDynamic())return;
  const rot=orientation.copy(body.rotation()).invert();
  localFlow.copy(body.linvel()).negate().applyQuaternion(rot);
  force.set(wind,0,0).applyQuaternion(rot).add(localFlow);
  for(let i=0;i<3;i++){
    const u=force.getComponent(i);
    const area=size[(i+1)%3]*size[(i+2)%3];
    force.setComponent(i,.5*1.225*area*u*Math.abs(u));
  }
  body.applyImpulse(force.applyQuaternion(rot.invert()).multiplyScalar(dt).clampLength(0,body.mass()*Math.abs(wind)),true);
}

export function kineticEnergy(body){
  if(!body.isDynamic())return 0;
  const spin=new V().copy(body.angvel()).applyQuaternion(new Q().copy(body.rotation()).invert())
    .applyQuaternion(new Q().copy(body.principalInertiaLocalFrame()).invert());
  return .5*(body.mass()*new V().copy(body.linvel()).lengthSq()+spin.multiply(spin).dot(body.principalInertia()));
}
