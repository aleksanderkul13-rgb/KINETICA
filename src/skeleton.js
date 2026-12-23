import {Vector3 as V, Quaternion as Q, Matrix3, MathUtils} from 'three';
import R from '@dimforge/rapier3d-compat';

const X=new V(1,0,0), Y=new V(0,1,0), Z=new V(0,0,1), zero=new V();
const {clamp}=MathUtils;

function rotationVector(out,rot){
  const n=Math.hypot(rot.x,rot.y,rot.z);
  const k=n<1e-7?2:2*Math.atan2(n,Math.abs(rot.w))/n;
  return out.set(rot.x,rot.y,rot.z).multiplyScalar(rot.w<0?-k:k);
}

// Torso, neck, hips, shoulders and ankles have compliant multi-axis stops.
// The knee and elbow hinges are limited directly by the Rapier solver.
function stops(part){
  switch(part.node.name){
    case 'Корпус':return [.46,.73,.60,.44];
    case 'Голова':return [.65,.76,1.31,.55];
    case 'Бедро':return [2.28,.88,.85,1.08];
    case 'Стопа':return [1.01,.75,.43,.48];
    case 'Плечо':return [2.82,1.24,1.45,2.38];
  }
}

export function createSkeleton(world,model){
  const {root,parts,pelvis}=model;
  const byNode=new Map();
  const mass=parts.reduce((s,p)=>s+p.mass,0);
  let liveMass=mass;
  function connect(p){
    const desc=p.stop?R.JointData.spherical(p.anchor,zero):R.JointData.revolute(p.anchor,zero,X);
    p.joint=world.createImpulseJoint(desc,p.parent.body,p.body,true);
    p.joint.setContactsEnabled(false);
    if(!p.stop)p.joint.setLimits(...p.limits);
  }
  for(const p of parts){
    const foot=p.node.name==='Стопа';
    p.parent=byNode.get(p.node.parent);
    byNode.set(p.node,p);
    p.body=world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setAdditionalSolverIterations(3).setLinearDamping(.065).setAngularDamping(.68)
      .setCcdEnabled(true).setSoftCcdPrediction(.035));
    const radius=foot?.026:.038;
    const half=p.size.map(x=>x*.5-radius);
    p.collider=world.createCollider(R.ColliderDesc.roundCuboid(...half,radius)
      .setTranslation(...p.offset).setMass(p.mass).setFriction(foot?1.18:.57).setRestitution(.015),p.body);
    p.body.recomputeMassPropertiesFromColliders();
    p.inertia=new V().copy(p.body.principalInertia());
    p.offsetV=new V(...p.offset);
    p.stop=stops(p);
    for(const key of ['origin','point','velocity','spin','relative','goal','pivot','prev','impulse','moment'])p[key]=new V();
    p.beforePos=new V();
    for(const key of ['ori','local','target','lastTarget','beforeOri'])p[key]=new Q();
    p.drive=1;
    if(p.parent)connect(p);
  }
  const main=byNode.get(pelvis), bodies=parts.map(p=>p.body);
  const com=new V(),velocity=new V(),center=new V(),total=new V(),moment=new V();
  const temp=new V(),a=new V(),b=new V(),omega=new V(),r=new Q(),inv=new Q();
  const matrix=new Matrix3();
  let primed=false;
  // Keep the hierarchy for rendering, but take loose assemblies out of
  // the controller's centre of mass, feedback and internal reaction pairs.
  function fracture(p){
    if(!p.joint)return;
    world.removeImpulseJoint(p.joint,true);
    p.joint=null;
    liveMass=0;
    for(const link of parts){
      link.loose=!!link.parent&&(!link.joint||link.parent.loose);
      if(!link.loose)liveMass+=link.mass;
    }
    primed=false;
  }
  function bodyFor(node){
    while(node&&!byNode.has(node))node=node.parent;
    return byNode.get(node)?.body||main.body;
  }
  function measure(){
    com.setScalar(0);velocity.setScalar(0);
    for(const p of parts){
      p.origin.copy(p.body.translation());p.ori.copy(p.body.rotation());
      p.beforePos.copy(p.origin);p.beforeOri.copy(p.ori);
      p.point.copy(p.body.worldCom());p.velocity.copy(p.body.linvel());p.spin.copy(p.body.angvel());
      if(p.loose)continue;
      com.addScaledVector(p.point,p.mass/liveMass);velocity.addScaledVector(p.velocity,p.mass/liveMass);
    }
    for(const p of parts)p.relative.subVectors(p.point,com);
  }
  // Forward kinematics builds *targets* only. Meshes read back all thirteen
  // translations and rotations from the solver, including flex at the anchors.
  function targets(){
    center.setScalar(0);
    for(const p of parts){
      if(p.parent){
        p.target.multiplyQuaternions(p.parent.target,p.local);
        p.pivot.copy(p.anchor).applyQuaternion(p.parent.target).add(p.parent.pivot);
      }else{
        p.target.copy(p.local);p.pivot.setScalar(0);
      }
      p.goal.copy(p.offsetV).applyQuaternion(p.target).add(p.pivot);
      if(!p.loose)center.addScaledVector(p.goal,p.mass/liveMass);
    }
    for(const p of parts)p.goal.sub(center);
  }
  function sync(alpha=1){
    for(const p of parts){
      p.ori.copy(p.body.rotation());p.origin.copy(p.body.translation());
      // Draw between solved poses, even when several frames share a slow-motion tick.
      if(alpha<1){
        p.ori.slerp(p.beforeOri,1-alpha);
        p.origin.lerp(p.beforePos,1-alpha);
      }
      if(p.parent){
        inv.copy(p.parent.ori).invert();
        p.node.position.subVectors(p.origin,p.parent.origin).applyQuaternion(inv);
        p.node.quaternion.multiplyQuaternions(inv,p.ori);
      }else{
        p.node.position.setScalar(0);p.node.quaternion.copy(p.ori);
      }
    }
    root.position.copy(main.origin);
    model.updateMechanics();
    root.updateMatrixWorld(true);
  }
  function place(p,pos,rot){
    p.body.setTranslation(pos,true);p.body.setRotation(rot,true);
    p.body.setLinvel(zero,true);p.body.setAngvel(zero,true);
    p.body.resetForces(true);p.body.resetTorques(true);
  }
  function reset(origin){
    liveMass=mass;
    for(const p of parts){
      p.loose=false;
      if(p.parent&&!p.joint)connect(p);
    }
    targets();
    for(const p of parts)place(p,a.addVectors(origin,p.pivot),p.target);
    primed=false;measure();sync();
  }
  function poseSnapshot(){
    return parts.map(({body})=>{
      const p=body.translation(),r=body.rotation();
      return [p.x,p.y,p.z,r.x,r.y,r.z,r.w];
    });
  }
  function restorePose(pose){
    for(let i=0;i<parts.length;i++){
      const data=pose[i];parts[i].origin.fromArray(data);parts[i].ori.fromArray(data,3).normalize();
    }
    // Reject torn or unrelated transforms before sending them to the joints.
    for(const p of parts)if(p.joint&&a.copy(p.anchor).applyQuaternion(p.parent.ori)
      .add(p.parent.origin).distanceTo(p.origin)>.095){measure();return false}
    for(const p of parts)place(p,p.origin,p.ori);
    primed=false;measure();sync();return true;
  }
  function inertiaTimes(out,p,w){
    return out.copy(w).applyQuaternion(inv.copy(p.ori).invert()).multiply(p.inertia).applyQuaternion(p.ori);
  }
  // Limit external moment to a finite balance effort on the support. In free
  // flight subtract the full common spin change using the parallel-axis theorem.
  function removeSpin(excess){
    const m=matrix.elements;m.fill(0);
    for(const p of parts){
      if(p.loose)continue;
      const {x,y,z}=p.relative,k=p.mass;
      m[0]+=k*(y*y+z*z);m[4]+=k*(x*x+z*z);m[8]+=k*(x*x+y*y);
      m[1]-=k*x*y;m[2]-=k*x*z;m[5]-=k*y*z;
      inertiaTimes(a,p,X);m[0]+=a.x;m[1]+=a.y;m[2]+=a.z;
      inertiaTimes(a,p,Y);m[4]+=a.y;m[5]+=a.z;
      inertiaTimes(a,p,Z);m[8]+=a.z;
    }
    m[3]=m[1];m[6]=m[2];m[7]=m[5];
    omega.copy(excess).applyMatrix3(matrix.invert());
    for(const p of parts){
      if(p.loose)continue;
      p.impulse.addScaledVector(a.crossVectors(omega,p.relative),-p.mass);
      p.moment.sub(inertiaTimes(b,p,omega));
    }
  }
  // Solve the angular spring implicitly. The light ankles should not receive
  // the same impulse as the spine for a given relative speed.
  function limitJoints(dt){
    for(const p of parts){
      if(!p.stop||!p.joint)continue;
      const parent=p.parent, lim=p.stop;
      inv.copy(parent.ori).invert();r.multiplyQuaternions(inv,p.ori);
      rotationVector(a,r);
      a.set(clamp(a.x,-lim[0],lim[1])-a.x,clamp(a.y,-lim[2],lim[2])-a.y,clamp(a.z,-lim[3],lim[3])-a.z);
      if(a.lengthSq()<=1e-8)continue;
      spring(p,dt,610,7.2,140);
    }
  }
  function spring(p,dt,k,d,maxTorque){
    const parent=p.parent,h=dt*(d+k*dt);
    const i=p.body.effectiveWorldInvInertia(),j=parent.body.effectiveWorldInvInertia();
    const xy=h*(i.m12+j.m12),xz=h*(i.m13+j.m13),yz=h*(i.m23+j.m23);
    matrix.set(1+h*(i.m11+j.m11),xy,xz,xy,1+h*(i.m22+j.m22),yz,xz,yz,1+h*(i.m33+j.m33));
    b.subVectors(parent.spin,p.spin);
    a.applyQuaternion(parent.ori).multiplyScalar(k*dt).addScaledVector(b,h)
      .applyMatrix3(matrix.invert()).clampLength(0,maxTorque*dt);
    p.body.applyTorqueImpulse(a,true);parent.body.applyTorqueImpulse(a.negate(),true);
  }
  // Local co-contraction resists whiplash without cancelling whole-body spin.
  function brace(p,dt,k,d,maxTorque){
    if(p.loose)return;
    inv.copy(p.parent.ori).invert();
    r.multiplyQuaternions(inv,p.ori).invert().premultiply(p.local);
    rotationVector(a,r);
    spring(p,dt,k*p.drive,d*p.drive,maxTorque*p.drive);
  }
  // Mass-weighted Cartesian PD drives. The servo corrects *relative* link
  // motion, never the world-space position of the centre of mass.
  function actuate(dt,strength,torqueLimit,pressure){
    limitJoints(dt);
    targets();total.setScalar(0);moment.setScalar(0);
    const k=1450*strength,d=46*Math.sqrt(strength);
    for(const p of parts){
      if(p.loose)continue;
      const j=p.impulse,t=p.moment;
      j.subVectors(p.goal,p.relative).multiplyScalar(k);
      a.subVectors(velocity,p.velocity);
      if(primed)a.add(b.subVectors(p.goal,p.prev).multiplyScalar(.77/dt).clampLength(0,6));
      j.addScaledVector(a,d).clampLength(0,105*strength).multiplyScalar(dt*p.mass);
      p.prev.copy(p.goal);
      if(pressure&&p.load)j.y-=pressure*p.load*dt;
      j.multiplyScalar(p.drive);
      total.add(j);
      r.copy(p.ori).invert().premultiply(p.target);
      rotationVector(a,r).multiplyScalar(k*1.35).addScaledVector(p.spin,-d);
      if(primed){
        r.copy(p.lastTarget).invert().premultiply(p.target);
        a.addScaledVector(rotationVector(b,r).clampLength(0,.15),.6*d/dt);
      }
      p.lastTarget.copy(p.target);
      inertiaTimes(t,p,a.clampLength(0,520*strength)).multiplyScalar(dt*p.drive);
      moment.add(t).add(temp.crossVectors(p.relative,j));
    }
    primed=true;
    for(const p of parts)if(!p.loose)p.impulse.addScaledVector(total,-p.mass/liveMass);
    if(moment.length()>torqueLimit*dt){
      const excess=moment.clone().sub(temp.copy(moment).setLength(torqueLimit*dt));
      removeSpin(excess);
    }
    for(const p of parts)if(p.ram&&!p.loose)p.ram.transmit(dt);
    for(const p of parts){
      if(p.loose)continue;
      p.body.applyImpulse(p.impulse,true);
      p.body.applyTorqueImpulse(p.moment,true);
    }
  }
  function dispose(){
    for(const body of bodies)world.removeRigidBody(body);
    model.dispose();
  }
  return {parts,main,mass,get liveMass(){return liveMass},fracture,bodies,byNode,com,velocity,measure,actuate,brace,sync,reset,poseSnapshot,restorePose,bodyFor,dispose};
}
