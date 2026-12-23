import R from '@dimforge/rapier3d-compat';
import {Box3,Vector3 as V,Quaternion as Q} from 'three';
import {renderPose} from './dynamics.js';

// Secondary bodies keep their momentum and can ricochet off scenery.
// Collision groups prevent a fresh panel from kicking its own emitter.
export function armor(world,parts,root){
  const loose=[];
  const vec=new V(),rot=new Q();
  function release(p,pose){
    if(p.debris)return;
    const clone=p.cover.clone();
    const box=new Box3().setFromObject(clone),center=box.getCenter(new V()),half=box.getSize(new V()).multiplyScalar(.47);
    const q=pose?new Q().fromArray(pose,3).normalize():new Q().copy(p.body.rotation());
    const dir=p.outward.clone().applyQuaternion(q);
    const pos=pose?new V().fromArray(pose):center.clone().applyQuaternion(q).add(p.body.translation()).addScaledVector(dir,.035);
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x,pos.y,pos.z).setRotation(q)
      .setCcdEnabled(true).setAngularDamping(.72));
    for(const link of parts)link.collider.setCollisionGroups(0x0001fffd);
    world.createCollider(R.ColliderDesc.cuboid(half.x,half.y,half.z).setCollisionGroups(0x0002ffff)
      .setRestitution(.26).setFriction(.67).setMass(.43),body);
    if(!pose){
      const speed=new V().copy(p.body.velocityAtPoint(pos)).clampLength(0,8).addScaledVector(dir,2.1);
      body.setLinvel(speed,true);
      body.setAngvel(vec.crossVectors(dir,new V(.36,.9,.51)).multiplyScalar(9).addScaledVector(p.spin,.28),true);
    }
    clone.visible=true;
    root.parent.add(clone);
    p.cover.visible=false;
    p.debris={clone,body,center};
    loose.push(p);
  }
  function sync(alpha=1){
    for(const p of loose){
      const {clone,body,center}=p.debris;
      renderPose(clone,body,alpha);
      clone.position.sub(vec.copy(center).applyQuaternion(clone.quaternion));
    }
  }
  function clear(){
    for(const p of loose){
      p.debris.clone.removeFromParent();world.removeRigidBody(p.debris.body);
      p.cover.visible=true;p.debris=null;
    }
    loose.length=0;
  }
  function save(){
    return loose.map(p=>{
      const b=p.debris.body;
      return [p.index,...vec.copy(b.translation()).toArray(),...rot.copy(b.rotation()).toArray()];
    });
  }
  return {release,save,sync,clear};
}
