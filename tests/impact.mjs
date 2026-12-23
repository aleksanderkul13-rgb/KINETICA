import {V} from '../src/physics.js';

// Sum the upward component of the solved normal impulses, excluding other
// robot links and speculative contacts. A palm shares its collider with the
// forearm. The hand starts about 0.39 m below the elbow in joint coordinates.
export function supportImpulse(world,robot,body,palm=false){
  let sum=0;
  for(let k=0;k<body.numColliders();k++){
    const collider=body.collider(k);
    world.contactPairsWith(collider,other=>{
      if(other.isSensor()||robot.bodies.includes(other.parent()))return;
      world.contactPair(collider,other,(manifold,flipped)=>{
        const ny=manifold.normal().y*(flipped?1:-1);
        if(ny<.5)return;
        for(let i=0;i<manifold.numContacts();i++){
          const j=manifold.contactImpulse(i);
          if(j<=0)continue;
          if(palm){
            const point=flipped?manifold.localContactPoint2(i):manifold.localContactPoint1(i);
            if(!point)continue;
            const local=new V().copy(point).applyQuaternion(collider.rotationWrtParent())
              .add(collider.translationWrtParent());
            if(local.y>-.39)continue;
          }
          sum+=ny*j;
        }
      });
    });
  }
  return sum;
}
