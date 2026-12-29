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
  ball:   ['Шар', [.7,.7,.7], 8],
  barrel: ['Бочка', [.7,.96,.7], 40],
  piston: ['Поршень', [.5,.8,.5], 20],
  fan:    ['Вентилятор', [.96,1.1,.44], 18],
  magnet: ['Электромагнит', [.62,.5,.62], 24],
  jumper: ['Трамплин', [1.2,.3,1.2], 34],
  button: ['Кнопка', [.8,.16,.8], 14],
  gate:   ['Ворота', [2.2,2.2,.26], 90],
  solar:  ['Солнечная панель',[1.6,1,.9],26],
  battery:['Аккумулятор',[.7,.9,.5],60],
  lamp:   ['Фонарь',[.5,1.9,.5],22],
  charger:['Зарядка',[.8,1.6,.4],70],
  printer:['Принтер',[1.4,1.3,1],120],
  conveyor:['Конвейер',[2.4,.46,.9],60],
  teleport:['Телепорт',[1.4,.12,1.4],40],
  drone:  ['Дрон',[.8,.26,.8],7],
  deck:   ['Стенд 01',[6,.36,6], 180],
  base:   ['Основание',[2.2,.72,2.2], 500]
};
// Выпуклые корпуса: солнечная панель - клин, повёрнутый к свету.
const prism=(profile,w)=>profile.flatMap(([z,y])=>[-w/2,y,z,w/2,y,z]);
export const hulls={solar:prism([[-.42,-.5],[.42,-.5],[.45,-.28],[-.33,.5],[-.45,.42]],1.6)};
// Предел сцены: столько деталей и соединений.
export const cap={parts:232,links:460};
// Заказы занимают место ещё до выдачи. Готовые изделия могут ждать в принтере.
export function availableParts(objects){
  let room=cap.parts-objects.length;
  for(const o of objects)if(o.type==='printer'&&o.job)room--;
  return Math.max(0,room);
}
// Первая страница полки - детали, вторая - устройства.
export const basics = ['crate','beam','panel','pillar','wheel','motor','gyro'];
export const gadgets = ['ball','barrel','piston','fan','magnet','jumper','button','gate'];
export const techs = ['solar','battery','lamp','charger','printer','conveyor','teleport','drone'];
export const catalog = [...basics,...gadgets,...techs];
export const defaultSettings = () => ({gravity:9.81,wind:0,precision:false,stabilizer:true, gain:100, x:true, z:true});
export function configureWorld(world,settings){
  world.gravity=new V(0,-settings.gravity,0);
  world.numSolverIterations=settings.precision?16:8;
  world.maxCcdSubsteps=settings.precision?6:3;
  world.forEachRigidBody(b=>b.wakeUp());
}
export function createWorld(){
  const world = new R.World(new V(0,-9.81,0));
  world.timestep=dt;world.tick=0;
  const advance=world.step.bind(world);world.step=(...a)=>{advance(...a);world.tick++};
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
export function colliderDesc(type,custom){
  let shape;
  if(custom)shape=R.ColliderDesc.convexHull(custom.vertices);
  else if(hulls[type])shape=R.ColliderDesc.convexHull(new Float32Array(hulls[type]));
  else if(type==='deck')shape=R.ColliderDesc.cylinder(.18,3);
  else if(type==='base')shape=R.ColliderDesc.cylinder(.3,1.05).setTranslation(0,-.06,0);
  else if(type==='wheel')shape=R.ColliderDesc.cylinder(.17,.52).setRotation(new Q().setFromAxisAngle(new V(0,0,1),Math.PI/2));
  else if(type==='ball')shape=R.ColliderDesc.ball(.35);
  else if(type==='barrel')shape=R.ColliderDesc.cylinder(.48,.35);
  else if(type==='teleport')shape=R.ColliderDesc.cylinder(.06,.7);
  else if(type==='motor')shape=R.ColliderDesc.cuboid(.30,.44,.30).setTranslation(0,-.14,0);
  else shape=R.ColliderDesc.cuboid(...(custom?.size||parts[type][1]).map(s=>s*.5));
  return shape;
}
export function addBody(world,type,pos,rot=new Q(),mass=parts[type]?.[2]??25,fixed=false,custom) {
  const desc=fixed?R.RigidBodyDesc.fixed():R.RigidBodyDesc.dynamic();
  const body=world.createRigidBody(desc.setTranslation(pos.x,pos.y,pos.z).setRotation(rot)
    .setLinearDamping(.09).setAngularDamping(type==='deck'?.85:.22).setCcdEnabled(!fixed));
  const shape=colliderDesc(type,custom);
  const collider=world.createCollider(shape.setMass(mass).setFriction(type==='wheel'?1.5:.82).setRestitution(type==='ball'?.62:.04),body);
  if(type==='gate'){ // створка уезжает вверх, а столбы и перекладина остаются стоять
    collider.setMass(mass*.3);
    for(const [x,y,w,h] of [[-1.03,0,.07,1.1],[1.03,0,.07,1.1],[0,1,.96,.1]])world.createCollider(R.ColliderDesc.cuboid(w,h,.13).setTranslation(x,y,0).setMass(mass*(x?.3:.1)).setFriction(.82).setRestitution(.04),body);
  }
  return {body,collider,type,mass,fixed,active:true,rpm:45,surface:'standard'};
}
export function bearing(world,base,deck){
  let joint=world.createImpulseJoint(R.JointData.spherical(new V(0,.36,0),new V()),base.body,deck.body,true);
  joint.setContactsEnabled(false);
  return joint;
}
// Упор стенда: дальше 24 градусов платформа не наклоняется, что бы на неё ни упало. Сорванную возвращает на опору.
export function holdDeck(base,deck){
  const b=deck.body;if(!b.isDynamic())return;
  const turn=q(b.rotation()),n=new V(0,1,0).applyQuaternion(turn),angle=Math.acos(T.MathUtils.clamp(n.y,-1,1)),seat=new V(0,.36,0).add(base.body.translation()),off=v(b.translation()).distanceTo(seat);
  if(off>.12||angle>1.2){b.setTranslation(seat,true);if(angle>.42){b.setRotation(new Q(),true);b.setAngvel(new V(),true)}b.setLinvel(new V(),true);return}
  if(angle<.42)return;
  const axis=new V(n.z,0,-n.x).normalize(),w=v(b.angvel()),out=w.dot(axis); // axis наклоняет дальше
  if(out>0)b.setAngvel(w.addScaledVector(axis,-out),true);
  b.setRotation(new Q().setFromAxisAngle(axis,.42-angle).multiply(turn),true);
}
// Предохранитель: ни одна деталь не разгоняется до бессмысленной скорости и не вылетает из ангара.
export function safeguard(objects){
  for(const o of objects){
    const b=o.body;if(!b.isDynamic()||b.isSleeping())continue;
    const s=b.linvel(),w=b.angvel(),p=b.translation(),k=Math.hypot(s.x,s.y,s.z),t=Math.hypot(w.x,w.y,w.z),most=o.type==='wheel'||o.type==='ball'?90:35;
    if(!(k<1e6)||!(t<1e6)||!Number.isFinite(p.y)){b.setTranslation(new V(0,3,6),true);b.setRotation(new Q(),true);stopBody(b);continue}
    if(k>32)b.setLinvel(new V(s.x,s.y,s.z).multiplyScalar(32/k),true);
    if(t>most)b.setAngvel(new V(w.x,w.y,w.z).multiplyScalar(most/t),true);
    if(Math.abs(p.x)>13.6||Math.abs(p.z)>13.6||p.y<-.6||p.y>11){b.setTranslation(new V(T.MathUtils.clamp(p.x,-12,12),T.MathUtils.clamp(p.y,1,9.5),T.MathUtils.clamp(p.z,-12,12)),true);stopBody(b)}
  }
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
// Куда на самом деле крепить соединение: к детали или к общему телу, в которое она влита.
export function mount(o,p,dir){
  const m=o.body,w=m.whole;
  return w?{body:w.body,p:v(p).applyQuaternion(m.r).add(m.p),dir:dir&&v(dir).applyQuaternion(m.r)}:{body:m,p:v(p),dir:dir&&v(dir)};
}
const attach=(world,link,data,A,B)=>{const j=world.createImpulseJoint(data,A,B,true);j.setContactsEnabled(false);link.joints.push(j);return j};
// Создать соединения заново: после слияния деталей или распада общего тела.
export function buildJoints(world,link){
  const {a,b,kind,anchor,far}=link;link.joints=[];link.motor=undefined;delete link.bearingAxis;
  if(kind==='spring'||kind==='rope')return rebuildSuspension(world,link);
  if(a.body.whole&&a.body.whole===b.body.whole)return; // и так одно тело
  if(kind==='weld'){
    if(a.body.whole||b.body.whole)return;
    attach(world,link,R.JointData.fixed(anchor,new Q(),far,link.lean),a.body,b.body);
  }else if(kind==='slide'){
    // Шток поршня: деталь едет вдоль оси Y поршня. Целевую длину каждый шаг задаёт devices.js.
    const A=mount(a,anchor),B=mount(b,far),joint=attach(world,link,R.JointData.prismatic(A.p,B.p,new V(0,1,0)),A.body,B.body);
    joint.setLimits(-.01,strokeOf(a)+.01);joint.configureMotorPosition(link.reach||0,900,60);
  }else{
    // Two coincident bearing pairs constrain a line in world space even
    // when the local axes differ. No lightweight intermediary to stretch.
    const dir=new V();dir[link.axis]=1;
    const A=mount(a,anchor,dir),B=mount(b,far,link.shaft);
    if(A.dir.dot(B.dir)<.99999){
      for(const d of [-.4,.4])attach(world,link,R.JointData.spherical(A.p.clone().addScaledVector(A.dir,d),B.p.clone().addScaledVector(B.dir,d)),A.body,B.body);
      link.bearingAxis=dir;
    }else link.motor=attach(world,link,R.JointData.revolute(A.p,B.p,A.dir),A.body,B.body);
    updateDrive(link);
  }
}
// Ход штока в метрах. Регулятор «Ход» хранится в поле gain, от 0 до 200.
export const strokeOf=o=>.1+(o.gain??100)*.0065;
export function makeLink(world,a,b,kind,point,axis='x',options={}){
  const A=a.body, B=b.body;
  const qa=q(A.rotation()), qb=q(B.rotation());
  const anchor=(body,p=point)=>v(p).sub(body.translation()).applyQuaternion(q(body.rotation()).invert());
  const dir=new V();dir[axis]=1;
  const link={a,b,kind,point,axis,joints:[],anchor:anchor(A),far:anchor(B),lean:qb.clone().invert().multiply(qa),
    shaft:v(dir).applyQuaternion(qa).applyQuaternion(qb.clone().invert())};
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
  }else if(kind==='slide'){
    link.slider=a;
    link.reach=options.reach??0;
    // The local joint frames must not be re-derived from the extended pose.
    if(options.slideA&&options.slideB){
      link.anchor.fromArray(options.slideA);
      link.far.fromArray(options.slideB);
    }else if(options.legacySlide){
      // v1 only stored the joint point. For the standard platform the neutral
      // separation is 0.49 m. For other loads preserve the current pose.
      const standard=b.type==='custom'&&b.data?.depth===1&&b.size?.[1]===.2&&b.mass===18;
      const extension=standard?T.MathUtils.clamp(v(B.translation()).sub(A.translation()).applyQuaternion(qa.invert()).y-.49,0,strokeOf(a)):a.active?strokeOf(a):0;
      link.far.y+=extension;
      link.reach=a.active?extension:0;
    }
  }
  else if(kind==='hinge')link.drive=[a,b].find(p=>p.type==='motor');
  buildJoints(world,link);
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
  const MA=mount(link.a,anchor),MB=mount(link.b,end);
  if(MA.body===MB.body){link.joints=[];return}
  const inverseMass=(A.isDynamic()?1/MA.body.mass():0)+(B.isDynamic()?1/MB.body.mass():0);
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
  for(const j of link.joints)if(j.isValid())world.removeImpulseJoint(j,true);
  const joint=kind==='rope'?R.JointData.rope(reach,MA.p,MB.p):
    R.JointData.spring(length,k,d,MA.p,MB.p);
  link.joints=[world.createImpulseJoint(joint,MA.body,MB.body,true)];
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
  for(const joint of link.joints)if(joint.isValid())world.removeImpulseJoint(joint,true);
  if(link.end)for(const item of [link.a,link.b]){
    if(--item.flexCount===0)item.body.setSoftCcdPrediction(item.previousPrediction);
  }
}
export function fix(item,on){
  item.fixed=on;item.body.setBodyType(on?R.RigidBodyType.Fixed:R.RigidBodyType.Dynamic,true);
  item.body.enableCcd(!on);
  stopBody(item.body);
}
// Пока деталь несёт магнит, она ни с чем не сталкивается. Группы, а не sensor: после sensor
// соседние детали продолжают проходить друг сквозь друга.
export function ghost(item,on){item.collider.setCollisionGroups(on?0:0xffffffff);item.body.wakeUp()}
export function stopBody(body){
  body.setLinvel(new V(),true);body.setAngvel(new V(),true);
}
export function tilt(deck){
  return Math.acos(T.MathUtils.clamp(new V(0,1,0).applyQuaternion(deck.body.rotation()).y,-1,1))*180/Math.PI;
}
export function support(type,rot,normal) {
  const n=v(normal).applyQuaternion(q(rot).invert());
  if(type==='wheel')return Math.abs(n.x)*.17+Math.hypot(n.y,n.z)*.52;
  if(type==='ball')return .35;
  if(hulls[type]){let e=0;for(let i=0;i<hulls[type].length;i+=3)e=Math.max(e,-n.dot(new V().fromArray(hulls[type],i)));return e}
  if(type==='teleport')return Math.abs(n.y)*.06+Math.hypot(n.x,n.z)*.7;
  if(type==='barrel')return Math.abs(n.y)*.48+Math.hypot(n.x,n.z)*.35;
  return n.toArray().reduce((s,c,i)=>s+Math.abs(c)*parts[type][1][i]/2,type==='motor'?.14*n.y:0);
}
