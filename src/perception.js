import {Vector3 as V} from 'three';
import R from '@dimforge/rapier3d-compat';
import {parts,v,q} from './physics.js';
import {sensor} from './navigation.js';

const size=o=>o.size||parts[o.type][1];
const sample=[ [0,0,0],[0,.43,0],[0,-.4,0],[.44,0,0],[-.44,0,0],[0,0,.44],[0,0,-.44] ];
const rayClear=(objects,eye,delta,o)=>{
  const ray=new R.Ray(eye,delta);
  return !objects.some(b=>b!==o&&b.collider.intersectsRay(ray,.998));
};
// The two side bands detect movement. Near vision is wider for objects at the feet.
export function observe(objects,eye,forward,o){
  const center=v(o.body.translation()),s=size(o),rot=q(o.body.rotation());
  for(const [x,y,z] of sample){
    const d=new V(x*s[0],y*s[1],z*s[2]).applyQuaternion(rot).add(center).sub(eye);
    const range=d.length(),flat=Math.hypot(d.x,d.z);
    if(range>17||d.y>flat*1.35+.3||d.y< -flat*1.7-1)continue;
    const facing=(forward.x*d.x+forward.z*d.z)/(flat||1);
    if(facing<-.08||range>10&&facing<.46)continue;
    if(rayClear(objects,eye,d,o))return {center,point:d.add(eye),partial:!!(x||y||z),facing};
  }
}
// Local support is sampled even on the first frame after placement, when
// the contact graph may not have been updated yet. Follow the top surface in
// its moving frame only up to the nearest edge, then resume free fall.
const down=new V(0,-1,0);
export function supportTime(o,objects,at,speed){
  const half=size(o)[1]*.5;
  if(at.y<=half+.055&&Math.abs(speed.y)<.65)return Infinity;
  const ray=new R.Ray(at,down);
  for(const x of objects){
    if(x===o||x.collider.isSensor()||!x.collider.collisionGroups()||x.collider.parent()===o.collider.parent())continue;
    const hit=x.collider.castRayAndGetNormal(ray,half+.065,true);
    if(!hit||hit.normal.y<.72||hit.timeOfImpact<half-.08)continue;
    const motion=v(x.body.velocityAtPoint(ray.pointAt(hit.timeOfImpact))),relative=speed.clone().sub(motion);
    if(Math.abs(relative.dot(hit.normal))>.65)continue;
    const forecast=new R.Ray(at.clone(),down);
    for(let i=1;i<=36;i++){
      forecast.origin.copy(at).addScaledVector(relative,i*.05);
      const next=x.collider.castRayAndGetNormal(forecast,half+.095,true);
      if(!next||next.normal.y<.72||next.timeOfImpact<half-.1)return (i-.5)*.05;
    }
    return Infinity;
  }
  return 0;
}
export function intercept(here,velocity,at,speed,s,gravity,support){
  const radius=.49+Math.min(1.55,Math.hypot(s[0],s[2])*.46);
  const x=at.x-here.x,z=at.z-here.z,dx=speed.x-velocity.x,dz=speed.z-velocity.z;
  if(speed.lengthSq()<4||x*dx+z*dz>=0&&speed.y> -1.6)return null;
  const until=support?support():(at.y<=s[1]*.5+.055&&Math.abs(speed.y)<.65?Infinity:0);
  for(let i=1;i<=36;i++){
    const t=i*.05,y=at.y+speed.y*t-gravity*Math.max(0,t-until)**2*.5;
    if(y< -s[1]*.5)break;
    if(y>here.y+1.16+s[1]/2||y<here.y-1.05-s[1]/2)continue;
    if((x+dx*t)**2+(z+dz*t)**2<radius*radius)return t;
  }
  return null;
}
export function senses(robot,objects,gravity){
  const memory=new Map(),inView=new Set(),motion=new Map(),ownNoise=new WeakMap();
  let mute=0,time=0,next=0,heard=null,threat=null,quiet=0;
  function reset(){
    memory.clear();motion.clear();inView.clear();mute=time=next=quiet=0;heard=threat=null;
  }
  function forget(o){memory.delete(o);inView.delete(o);motion.delete(o);if(threat?.o===o)threat=null}
  function hear(point,power,kind='impact',source){
    const eye=sensor(robot),d=point.clone().sub(eye),r=d.length();
    if(r<.55||r>20)return;
    const blocked=!rayClear(objects,eye,d,source);
    const strength=power*(blocked?.36:1)/(1+r*r*.1);
    if(strength<.65||time<quiet&&strength<(heard?.strength||0)*1.8&&kind===heard?.kind)return;
    const angle=Math.round(Math.atan2(d.x,d.z)*5)/5;
    const range=Math.max(2,Math.round(r/2)*2);
    const location=eye.add(new V(Math.sin(angle)*range,0,Math.cos(angle)*range)).setY(1);
    heard={location,kind,strength,blocked,time,used:false};
    quiet=time+.9;
  }
  function update(dt){
    time+=dt;
    const here=v(robot.body.translation());
    for(const o of objects){
      if(o.fixed||o.type==='deck'||o.type==='base'||o.experiment)continue;
      const speed=v(o.body.linvel()),last=motion.get(o);motion.set(o,speed);
      if(time>mute&&!(ownNoise.get(o)>time)&&last&&last.lengthSq()>1.4&&speed.distanceToSquared(last)>1.2&&speed.dot(last)<last.lengthSq()*.78){
        hear(v(o.body.translation()),Math.sqrt(o.mass)*speed.distanceTo(last),'impact',o);
      }
    }
    if(time<next)return;
    next=time+.083;inView.clear();threat=null;
    const eye=sensor(robot),forward=new V(0,0,1).applyQuaternion(robot.mechanics.parts[2].body.rotation()).setY(0).normalize();
    const velocity=v(robot.body.linvel());
    for(const o of objects){
      // Свою постройку робот помнит и так: разглядывать каждую её деталь незачем.
      if(o.type==='base'||o.type==='deck'||o.experiment||o.dream&&o.body.isSleeping())continue;
      const obs=observe(objects,eye,forward,o),old=memory.get(o);
      if(!obs){
        if(old&&time-old.time>24)memory.delete(o);
        continue;
      }
      const speed=v(o.body.linvel());
      inView.add(o);
      memory.set(o,{...obs,time,speed});
      if(!o.fixed){
        const eta=intercept(here,velocity,obs.center,speed,size(o),gravity(),()=>supportTime(o,objects,obs.center,speed));
        if(eta&&(!threat||eta<threat.eta))threat={eta,point:obs.center,o};
      }
    }
    if(heard&&time-heard.time>6)heard=null;
  }
  return {reset,update,forget,hear,memory,inView,expectImpact:(o,seconds=1.6)=>ownNoise.set(o,time+seconds),
    quietFor:seconds=>{mute=time+seconds},
    get time(){return time},get threat(){return threat},get heard(){return heard},
    report:()=>({visible:inView.size,known:memory.size,eta:threat?.eta,
      sound:heard?.location.toArray(),muffled:heard?.blocked})};
}
