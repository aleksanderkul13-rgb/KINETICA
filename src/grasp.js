import R from '@dimforge/rapier3d-compat';
import {Vector3 as V,Quaternion as Q} from 'three';

const I=new Q(),volume=new R.Ball(1.3);
const vec=o=>new V().copy(o);
const local=(point,obj)=>vec(point).sub(obj.translation()).applyQuaternion(new Q().copy(obj.rotation()).invert());
const global=(point,obj)=>vec(point).applyQuaternion(obj.rotation()).add(obj.translation());

// Two nearby, perpendicular faces form a lip. A narrow rail can be caught
// anywhere along its shaft. Work in collider space even on rotating supports.
function catchable(c,point){
  if(!c.parent())return false;
  const p=local(point,c);
  switch(c.shapeType()){
    case R.ShapeType.Cuboid:{
      const h=c.halfExtents();
      const gaps=[h.x-Math.abs(p.x),h.y-Math.abs(p.y),h.z-Math.abs(p.z)];
      return gaps.filter(g=>g<.13).length>=2||[h.x,h.y,h.z].filter(v=>v<=.21).length>=2;
    }
    case R.ShapeType.Cylinder:
      return c.radius()-Math.hypot(p.x,p.z)<.14&&c.halfHeight()-Math.abs(p.y)<.16;
    case R.ShapeType.ConvexPolyhedron:{
      const vertices=c.vertices(),indices=c.indices();
      if(!vertices||!indices)return false;
      const v=i=>new V().fromArray(vertices,3*indices[i]);
      let normal;
      for(let i=0;i<indices.length;i+=3){
        const a=v(i),n=v(i+1).sub(a).cross(v(i+2).sub(a)).normalize();
        if(Math.abs(n.dot(a.sub(p)))>.12)continue;
        if(normal&&Math.abs(n.dot(normal))<.8)return true;
        normal??=n;
      }
      return false;
    }
    default:return false;
  }
}

export function createGrasp({world,chest,external}){
  function search(a,preview=false){
    const shoulder=preview?a.upper.origin.clone().addScaledVector(a.upper.velocity,.18):a.upper.origin;
    const palm=preview?shoulder:a.palm;
    const side=new V(a.s,0,0).applyQuaternion(chest.ori);
    const near=shoulder.clone().addScaledVector(a.upper.velocity,.07).lerp(palm,.45);
    let best=null,score=1.38;
    world.intersectionsWithShape(shoulder,I,volume,c=>{
      if(!c.parent()||!external(c))return true;
      const projection=c.projectPoint(near,false);
      if(!projection)return true;
      const point=vec(projection.point);
      if(!catchable(c,point))return true;
      const reach=point.clone().sub(shoulder);
      const distance=reach.length();
      if(distance<.01||reach.dot(side)<-.31||point.y<shoulder.y-1)return true;
      const dir=reach.divideScalar(distance);
      const closing=vec(a.upper.velocity).sub(c.parent().velocityAtPoint(point)).dot(dir);
      if(distance>.98+Math.min(.3,.08*Math.max(0,closing)))return true;
      const cost=.58*distance+.46*point.distanceTo(palm)-(a.target===c ? .15 : 0);
      if(cost>=score)return true;
      const hit=world.castRay(new R.Ray(shoulder,dir),distance,true,
        undefined,undefined,undefined,undefined,external);
      if(hit&&hit.collider!==c&&hit.timeOfImpact<distance-.04)return true;
      best={point,c};score=cost;
      return true;
    });
    if(!preview)a.target=best?.c;
    return best?.point;
  }

  function release(a,cooldown=0){
    const joint=a.grip?.joint;
    if(joint?.isValid())world.removeImpulseJoint(joint,true);
    a.grip=a.target=null;
    a.release=cooldown;
    return null;
  }

  function seek(a,dt){
    const hand=a.fore.body,c=a.contact;
    if(!a.grip){
      if(a.release>0)return null;
      if(!c||!external(c.other)||!catchable(c.other,c.point))return search(a);
      // Re-project the solver's contact onto both *current* surfaces. At high
      // impact speeds the previous contact can now be inside either shape.
      // Locking that overlap into the joint makes the contact solver fight it.
      const body=c.other.parent();
      const surface=c.other.projectPoint(c.point,false)?.point;
      const palm=surface&&a.fore.collider.projectPoint(surface,false)?.point;
      if(!palm||vec(palm).distanceTo(surface)>.085)return search(a);
      const finger=local(palm,hand),anchor=local(vec(surface).addScaledVector(c.n,.012),body);
      if(finger.y>-.36)return search(a);
      const joint=world.createImpulseJoint(R.JointData.spherical(finger,anchor),hand,body,true);
      joint.setContactsEnabled(true);
      a.grip={joint,body,finger,anchor,time:0,strain:0};
      a.target=c.other;
      return vec(c.point);
    }
    const g=a.grip;
    if(!g.body.isValid()||!g.joint.isValid())return release(a,.1);
    g.time+=dt;
    const goal=global(g.anchor,g.body),point=global(g.finger,hand);
    // Rapier exposes anchor drift and point velocity, not the joint impulse.
    // Break on severe separation or sustained slip, never on elapsed hold time.
    const gap=point.distanceTo(goal);
    const speed=vec(g.body.velocityAtPoint(goal)).sub(hand.velocityAtPoint(point)).length();
    const reach=goal.distanceTo(a.upper.origin);
    const slipping=gap>.035||speed>2.8||reach>1.035;
    g.strain=Math.max(0,g.strain+(slipping?dt:-2*dt));
    if(gap>.12||reach>1.16||speed>12||g.strain>.07)return release(a,.24);
    return goal;
  }
  return {seek,release,nearby:a=>!!search(a,true)};
}
