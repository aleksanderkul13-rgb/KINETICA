import R from '@dimforge/rapier3d-compat';
import {V,Q,q,v,buildJoints} from './physics.js';

// Сваренное - одно тело. Раньше дом был двадцатью телами на мягких сварках: при рывке он растягивался,
// дрожал и разлетался. Теперь детали без шарниров, скреплённые только сваркой, живут в общем твёрдом теле.
// У каждой детали остаётся своё «тело»-представитель с теми же командами, поэтому остальной код ничего не замечает.
const D=R.RigidBodyType;
const apart=new Set(['base','deck','gate','piston']); // у них свои подвижные части
export const real=b=>b?.whole?b.whole.body:b;
const pose0=w=>{ // положение общего тела, один раз за шаг
  if(w.tick!==w.world.tick||!w.p){w.tick=w.world.tick;w.p=v(w.body.translation());w.r=q(w.body.rotation());w.lin=w.ang=null}
  return w;
};
const moved=w=>{w.p=null};
class Member{
  constructor(item,whole,p,r){this.item=item;this.whole=whole;this.p=p;this.r=r}
  translation(){const w=pose0(this.whole);return this.p.clone().applyQuaternion(w.r).add(w.p)}
  rotation(){return pose0(this.whole).r.clone().multiply(this.r)}
  worldCom(){return this.translation()}
  linvel(){return v(this.whole.body.velocityAtPoint(this.translation()))}
  angvel(){const w=pose0(this.whole);return (w.ang??=v(w.body.angvel())).clone()}
  velocityAtPoint(p){return this.whole.body.velocityAtPoint(p)}
  mass(){return this.item.collider.mass()}
  invMass(){return this.whole.body.invMass()}
  effectiveWorldInvInertia(){return this.whole.body.effectiveWorldInvInertia()}
  principalInertia(){return this.whole.body.principalInertia()}
  principalInertiaLocalFrame(){return this.whole.body.principalInertiaLocalFrame()}
  get share(){return Math.min(1,this.mass()/Math.max(.001,this.whole.body.mass()))}
  applyImpulse(j,wake=true){this.whole.body.applyImpulseAtPoint(j,this.translation(),wake);pose0(this.whole).ang=null}
  applyImpulseAtPoint(j,p,wake=true){this.whole.body.applyImpulseAtPoint(j,p,wake);pose0(this.whole).ang=null}
  applyTorqueImpulse(t,wake=true){this.whole.body.applyTorqueImpulse(t,wake);pose0(this.whole).ang=null}
  // Скорость одной детали передаётся всему телу долей её массы, как это сделала бы жёсткая сварка.
  setLinvel(n,wake=true){const b=this.whole.body;if(!b.isDynamic())return;const d=new V(n.x,n.y,n.z).sub(this.linvel()).multiplyScalar(this.share);b.setLinvel(d.add(v(b.linvel())),wake)}
  setAngvel(n,wake=true){const b=this.whole.body;if(!b.isDynamic())return;const now=v(b.angvel());b.setAngvel(new V(n.x,n.y,n.z).sub(now).multiplyScalar(this.share).add(now),wake);pose0(this.whole).ang=null}
  // Сдвинуть деталь - значит сдвинуть всё тело. Для группы это делают один раз: см. shift.
  setTranslation(n,wake=true){const b=this.whole.body,d=new V(n.x,n.y,n.z).sub(this.translation());b.setTranslation(v(b.translation()).add(d),wake);moved(this.whole)}
  setRotation(n,wake=true){
    const w=pose0(this.whole),at=this.translation(),turn=new Q(n.x,n.y,n.z,n.w).multiply(this.r.clone().invert()),b=w.body;
    b.setRotation(turn,wake);b.setTranslation(at.sub(this.p.clone().applyQuaternion(turn)),wake);moved(w);
  }
  setNextKinematicTranslation(n){this.setTranslation(n)}
  setNextKinematicRotation(n){this.setRotation(n)}
  setBodyType(t){const w=this.whole;if(t===D.Fixed)w.pins.add(this.item);else w.pins.delete(this.item);retype(w)}
  isDynamic(){return this.whole.body.isDynamic()}
  isFixed(){return this.whole.body.isFixed()}
  isKinematic(){return false}
  isSleeping(){return this.whole.body.isSleeping()}
  isValid(){return true}
  wakeUp(){this.whole.body.wakeUp()}
  enableCcd(){}
  softCcdPrediction(){return this.whole.body.softCcdPrediction()}
  setSoftCcdPrediction(n){this.whole.body.setSoftCcdPrediction(n)}
  recomputeMassPropertiesFromColliders(){this.whole.body.recomputeMassPropertiesFromColliders()}
  resetForces(){}resetTorques(){}gravityScale(){return this.whole.body.gravityScale()}
}
function retype(w){
  const fixed=w.pins.size>0;
  if(w.body.isFixed()===fixed||w.body.isKinematic())return;
  w.body.setBodyType(fixed?D.Fixed:D.Dynamic,true);w.body.enableCcd(!fixed);
  if(!fixed){w.body.setLinvel(new V(),true);w.body.setAngvel(new V(),true)}
}
// Перенести форму детали в другое тело, не потеряв массу и покрытие.
function rehang(world,item,body,p,r){
  const c=item.collider,own=item.hull??={p:v(c.translation()).sub(item.body.translation()).applyQuaternion(q(item.body.rotation()).invert()),r:q(item.body.rotation()).invert().multiply(q(c.rotation()))};
  const at=own.p.clone().applyQuaternion(r).add(p),turn=r.clone().multiply(own.r);
  const desc=new R.ColliderDesc(c.shape).setTranslation(at.x,at.y,at.z).setRotation(turn).setMass(c.mass()).setFriction(c.friction()).setRestitution(c.restitution())
    .setFrictionCombineRule(c.frictionCombineRule()).setRestitutionCombineRule(c.restitutionCombineRule()).setCollisionGroups(c.collisionGroups());
  const next=world.createCollider(desc,body);world.removeCollider(c,true);item.collider=next;
}
function createBody(world,p,r,fixed){
  return world.createRigidBody((fixed?R.RigidBodyDesc.fixed():R.RigidBodyDesc.dynamic()).setTranslation(p.x,p.y,p.z).setRotation(r).setLinearDamping(.09).setAngularDamping(.22).setCcdEnabled(!fixed));
}
export function createWelder({world,objects,links}){
  let dirty=true,count=-1,parts=-1;const wholes=new Set();
  const stale=o=>o.proto||o.inventing||apart.has(o.type)||!o.body.whole&&!o.body.isDynamic()&&!o.body.isFixed();
  // Выделить деталь в собственное тело, сохранив скорость.
  function loosen(item){
    const m=item.body,w=m.whole;if(!w)return;
    const p=m.translation(),r=m.rotation(),lin=m.linvel(),ang=m.angvel(),fixed=!!item.fixed,b=createBody(world,p,r,fixed);
    rehang(world,item,b,new V(),new Q());item.body=b;w.members.delete(item);w.pins.delete(item);
    if(!fixed){b.setLinvel(lin,true);b.setAngvel(ang,true)}
    if(!w.members.size){world.removeRigidBody(w.body);wholes.delete(w)}
    else{retype(w);moved(w)}
  }
  function join(items,lead=items[0]){
    const known=[...new Set(items.map(o=>o.body.whole).filter(Boolean))].sort((a,b)=>b.members.size-a.members.size),set=new Set(items);
    let w=known[0];
    if(w)for(const o of [...w.members.keys()])if(!set.has(o))loosen(o); // от тела что-то отвалилось
    if(!w||!w.members.size){
      const o=lead;if(o.body.whole)loosen(o);
      w={world,body:createBody(world,v(o.body.translation()),q(o.body.rotation()),false),members:new Map(),pins:new Set(),tick:-1,p:null};wholes.add(w);
    }
    const push=new V(),spin=new V();let mass=0;
    for(const o of items){const m=o.body.mass();mass+=m;push.addScaledVector(v(o.body.linvel()),m);spin.addScaledVector(v(o.body.angvel()),m)}
    const base=v(w.body.translation()),inv=q(w.body.rotation()).invert();
    for(const o of items){
      if(o.body.whole===w)continue;
      const old=o.body,p=v(old.translation()).sub(base).applyQuaternion(inv),r=inv.clone().multiply(q(old.rotation())).normalize(),from=old.whole;
      rehang(world,o,w.body,p,r);o.body=new Member(o,w,p,r);w.members.set(o,o.body);if(o.fixed)w.pins.add(o);
      if(from){from.members.delete(o);from.pins.delete(o);if(!from.members.size){world.removeRigidBody(from.body);wholes.delete(from)}}
      else world.removeRigidBody(old);
    }
    w.body.recomputeMassPropertiesFromColliders();moved(w);retype(w);
    if(w.body.isDynamic()){w.body.setLinvel(push.divideScalar(mass),true);w.body.setAngvel(spin.divideScalar(mass),true)}
  }
  function refresh(){
    if(!dirty&&count===links.length&&parts===objects.length)return;
    dirty=false;count=links.length;parts=objects.length;
    const up=new Map(),root=o=>{while(up.has(o))o=up.get(o);return o},bad=new Set();
    for(const l of links)if(l.kind==='weld'){const a=root(l.a),b=root(l.b);if(a!==b)up.set(a,b)}
    for(const o of objects)if(stale(o))bad.add(root(o));
    // Поршень требует точной оси, а вал мотора - чтобы тело было повёрнуто так же, как мотор.
    const lead=new Map();
    for(const l of links)if(l.kind==='slide'){bad.add(root(l.a));bad.add(root(l.b))}
      else if(l.kind==='hinge')for(const o of [l.a,l.b])if(!lead.has(root(o))||o.type==='motor')lead.set(root(o),o);
    const groups=new Map();for(const o of objects){const r=root(o);if(bad.has(r))continue;let g=groups.get(r);if(!g)groups.set(r,g=[]);g.push(o)}
    // Маленькая машина с мотором и колёсами остаётся на обычных сварках: её подвеска и посадка робота на это настроены.
    for(const l of links)if(l.drive)for(const o of [l.a,l.b]){const r=root(o),g=groups.get(r);if(g&&g.length<=6&&!g.some(x=>x.dream))groups.delete(r)}
    const kept=new Set();
    for(const [r,g] of groups)if(g.length>1){
      for(const o of g)kept.add(o);
      const w=g[0].body.whole;const head=lead.get(r),askew=head?.body.whole&&Math.abs(head.body.r.w)<.99999;
      if(askew)for(const o of g)loosen(o);
      if(askew||!(w&&w.members.size===g.length&&g.every(o=>o.body.whole===w)))join(g,head||g[0]);
    }
    for(const o of objects)if(o.body.whole&&!kept.has(o))loosen(o);
    for(const l of links){
      const one=l.a.body.whole&&l.a.body.whole===l.b.body.whole;
      if(one){if(l.joints.length){for(const j of l.joints)if(j.isValid())world.removeImpulseJoint(j,true);l.joints=[]}}
      else if(!l.joints.length||l.joints.some(j=>!j.isValid()))buildJoints(world,l);
    }
  }
  let beat=0;
  const api={refresh,touch(){dirty=true},
    step(){if(++beat%20===0)dirty=true;refresh()},get wholes(){return wholes},
    // Все детали того же тела: их двигают вместе.
    mates:o=>o.body.whole?[...o.body.whole.members.keys()]:[o]};
  world.welder=api;return api;
}
// Сдвинуть группу деталей на вектор: каждое физическое тело ровно один раз.
export function shift(items,delta,wake=true){
  const seen=new Set();
  for(const o of items){const b=real(o.body);if(seen.has(b))continue;seen.add(b);b.setTranslation(v(b.translation()).add(delta),wake);if(o.body.whole)moved(o.body.whole)}
}
