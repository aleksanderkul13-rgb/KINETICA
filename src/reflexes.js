import R from '@dimforge/rapier3d-compat';
import {Vector3 as V,Quaternion as Q,Euler,MathUtils} from 'three';

const {clamp,damp,smoothstep}=MathUtils;
const rest=new V(),shield=new R.Capsule(.23,.35),identity=new Q(),up=new V(0,1,0);
const shoulders=new R.Capsule(.19,.57);

// Predict a near hit by sweeping the vulnerable torso volume through the
// moving collider's frame. Six short chords approximate the ballistic arc.
// No trial-specific objects or launch events are required.
export function createReflexes({world,sk,legs,chest,head,balance}){
  const center=new V(),from=new V(),delta=new V(),speed=new V(),relative=new V();
  const inverse=new Q(),goal=new Q(),angles=new Euler(0,0,0,'YXZ');
  const toward=new V(),pending=new V(),view=new V(),rayDir=new V();
  const ray=new R.Ray(head.point,rayDir);
  const arms=legs.map(({s,upper,fore})=>({s,upper,fore,weight:0}));
  const monitored=[head,chest,...arms.flatMap(a=>[a.fore,a.upper])];
  let tracked=null,hold=0,load=0,extent=0,eta=0,nearest=null,force=0,sinceHit=Infinity;
  function scan(body,brakingOn){
    if(!body.isDynamic()||sk.bodies.includes(body)||body.mass()<.5)return;
    speed.copy(body.linvel());
    if(speed.lengthSq()<5)return;
    relative.subVectors(speed,brakingOn||sk.velocity);
    delta.subVectors(body.worldCom(),center);
    const length=delta.length(),closing=-relative.dot(delta);
    if(closing<2.1*length||length>relative.length()*.84+2.7)return;
    // Threats behind the back can still trigger the ordinary impact reflex.
    if(delta.dot(view)<-.32*length)return;
    if(!body.numColliders())return;
    const c=body.collider(0);
    if(c.isSensor()||c===tracked&&sinceHit<.34)return;
    const gravity=world.gravity.y*body.gravityScale();
    from.copy(center);
    for(let i=0;i<6;i++){
      const time=i*.14;
      if(time>=eta)return;
      speed.copy(relative);speed.y+=gravity*(time+.07);
      const hit=c.castShape(speed,brakingOn?shoulders:shield,from,identity,rest,0,Math.min(.14,eta-time),true);
      if(hit){
        const t=time+hit.time_of_impact;
        if(t>=eta)return;
        rayDir.subVectors(body.worldCom(),head.point);
        const range=rayDir.length();
        if(range>.02){
          rayDir.divideScalar(range);
          if(world.castRay(ray,range,true,R.QueryFilterFlags.ONLY_FIXED))return;
        }
        // Keep the side of the projected arrival even for oblique throws.
        pending.copy(delta).addScaledVector(relative,t*.8);
        pending.y+=.32*gravity*t*t;
        pending.applyQuaternion(inverse).normalize();
        eta=t;nearest=c;
        force=clamp(speed.length()*body.mass()/135,.28,1);
        return;
      }
      from.addScaledVector(speed,-.14);
    }
  }
  let hazard=null,cooldown=0;
  function clear(reset=false){
    if(reset){hazard=null;cooldown=0}
    tracked=null;hold=load=extent=0;sinceHit=Infinity;
    for(const a of arms)a.weight=0;
    balance.guard='';balance.guardSide=0;
  }
  clear();
  function advance(dt){
    cooldown-=dt;
    if(cooldown<=0)hazard=null;
  }
  function detect(yaw){
    center.lerpVectors(chest.point,head.point,.47);
    inverse.setFromAxisAngle(up,-yaw);
    view.set(0,0,1).applyAxisAngle(up,yaw);
    eta=.85;nearest=null;
    world.forEachActiveRigidBody(scan);
    if(!nearest)return null;
    hazard=nearest;cooldown=.66;
    return {collider:nearest,eta};
  }
  function sense(dt,dodge,surfaceV){
    // When the exit closes, test the shoulders at the stopped position.
    // Extrapolating the current lateral velocity can hide an imminent hit.
    if(dodge?.braking&&dodge.c.isValid())scan(dodge.c.parent(),surfaceV);
    if(dodge&&!dodge.cover||eta>.42)nearest=null;
    let impulse=0;
    if(tracked?.isValid()){
      for(const p of monitored)if(!p.loose)world.contactPair(p.collider,tracked,m=>{
        for(let i=0;i<m.numContacts();i++)impulse+=Math.max(0,m.contactImpulse(i));
      });
    }
    load*=Math.exp(-dt*9);hold-=dt;sinceHit+=dt;
    if(impulse>3&&(sinceHit<.21||sinceHit===Infinity)){
      if(sinceHit===Infinity)sinceHit=0;
      load=Math.min(1,load+impulse/75);
      hold=Math.max(hold,.24-sinceHit);
    }
    if(nearest){
      if(!tracked||extent<.03)toward.copy(pending);
      else toward.lerp(pending,1-Math.exp(-dt*19)).normalize();
      if(tracked!==nearest||sinceHit>.34)sinceHit=Infinity;
      tracked=nearest;
      hold=.09;
    }
    if(!tracked)return 0;
    const danger=hold>0,side=clamp(toward.x*3.4,-1,1);
    const overhead=smoothstep(toward.y,.53,.94);
    extent=damp(extent,danger?1:0,danger?17:8,dt);
    if(!danger&&extent<.014){clear();return 0}
    for(const a of arms){
      const other=arms.find(b=>b!==a);
      const far=other.fore.loose?0:Math.max(0,-a.s*side);
      const target=danger?1-.48*far*(1-overhead):0;
      a.weight=damp(a.weight,target,danger?15-5*far:8,dt);
    }
    balance.guard=sinceHit<.24?'Смягчает удар':danger?'Прикрывается':'Отводит руки';
    balance.guardSide=Math.abs(side)<.35?0:Math.sign(side);
    return extent*(.045+.038*force+.068*overhead)+.044*load;
  }
  function apply(dt){
    if(!tracked)return;
    const side=clamp(toward.x*2.7,-1,1);
    const flank=smoothstep(Math.abs(toward.x),.38,.93);
    const overhead=smoothstep(toward.y,.53,.94);
    // Roll the trunk away, chin in. Give at the elbows under actual load.
    const repel=sinceHit<.32?smoothstep(sinceHit,.045,.14)*(1-smoothstep(sinceHit,.21,.32)):0;
    const duck=.18*overhead-.17*(1-flank)*(1-overhead);
    chest.local.multiply(goal.setFromEuler(angles.set(duck*extent-.11*load,.13*side*extent,.17*side*extent)));
    head.local.slerp(goal.setFromEuler(angles.set(.43+.16*overhead,-.34*side,.18*side)),extent);
    for(const a of arms){
      if(a.fore.loose||a.weight<.001)continue;
      const s=a.s,near=Math.max(0,s*side);
      const face=s*(-.34+.32*near+1.23*flank*near);
      const pitch=-1.19-1.16*overhead+.07*load+.15*(1-near)*flank-.18*repel;
      a.upper.local.slerp(goal.setFromEuler(angles.set(pitch,face,s*(.09+.18*flank))),a.weight);
      a.fore.local.slerp(goal.setFromEuler(angles.set(-1.42-.26*load-.34*overhead+.71*repel,0,0)),a.weight);
      sk.brace(a.upper,dt,170*a.weight,12*a.weight,72*a.weight);
    }
  }
  return {detect,sense,apply,clear,advance,canGrip:c=>c!==hazard};
}
