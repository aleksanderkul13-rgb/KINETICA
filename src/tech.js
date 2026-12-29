import R from '@dimforge/rapier3d-compat';
import {V,Q,v,q,dt,parts,ghost,cap,availableParts} from './physics.js';
import {fitting,settle,untangle} from './placement.js';
import {real} from './rigid.js';

// Техника базы: свет, энергия, печать, конвейер, телепорт и дрон.
// Сеть простая: солнце заряжает аккумуляторы, приборы тратят. Пусто - работает слабая линия ангара, вполсилы.
const at=o=>v(o.body.translation());
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const size=o=>o.size||parts[o.type][1];
const up=new V(0,1,0);
const axis=(o,x,y,z)=>new V(x,y,z).applyQuaternion(o.body.rotation());
export const DAY=300;             // секунд в сутках: 200 светло, 100 темно
export const printable=['crate','beam','panel','pillar','wheel','motor','gyro','barrel','ball'];
export const printTime={crate:3.4,beam:2.2,panel:3,pillar:2,wheel:2,motor:3,gyro:2.6,barrel:2.8,ball:1.6};
export const usage={lamp:.45,printer:1.6,charger:2.4,conveyor:.25,teleport:5,drone:.3};
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
export const daylight=t=>1-smooth(.62,.7,t)+smooth(.94,1,t);
// Свет падает через окна под углом и за день проходит по ангару.
export const sunAt=t=>new V(Math.cos(Math.PI*(.18+.64*Math.min(1,t/.66))),.95,.42).normalize();

export function createTech({world,objects,attached=()=>[],robot,sound=()=>{},flash=()=>{},spawn}){
  const clock={t:.12,run:false,day:0};
  const grid={made:0,used:0,stored:0,room:0,power:1,panels:0};
  let tick=0,bill=0;
  const list=t=>objects.filter(o=>o.type===t);
  const batteries=()=>list('battery').filter(o=>o.active!==false);
  const night=()=>daylight(clock.t)<.45;
  // Потратить энергию. Возвращает, с какой силой работает прибор: 1 от аккумулятора, 0,5 от линии ангара.
  function draw(amount){
    bill+=amount;
    let left=amount;
    for(const b of batteries().sort((a,c)=>c.charge-a.charge)){
      const take=Math.min(left,b.charge*100);b.charge-=take/100;left-=take;if(left<=1e-6)break;
    }
    return left<=1e-6?1:.5;
  }
  function sunlight(o,sun){
    const n=axis(o,0,.7071,.7071),face=Math.max(0,n.dot(sun));
    if(tick%30===0||o.shade===undefined){
      const from=at(o).addScaledVector(n,.55),ray=new R.Ray(from,sun);
      o.shade=objects.some(x=>x!==o&&x.type!=='drone'&&x.collider.collisionGroups()!==0&&x.collider.intersectsRay(ray,9));
    }
    o.output=daylight(clock.t)*face*(o.shade?.12:1)*1.25;
    return o.output;
  }
  // Что лежит на ленте или площадке.
  function above(o,handler){
    const here=at(o),n=axis(o,0,1,0),h=size(o)[1]*.5;
    world.contactPairsWith(o.collider,other=>{
      const b=other.parent();if(!b||b===real(o.body))return;
      let touch=false;world.contactPair(o.collider,other,m=>{if(m.numContacts()>0)touch=true});
      if(touch&&v(other.translation()).sub(here).dot(n)>h*.6)handler(b);
    });
  }
  function belt(o){
    const speed=o.rpm/60*(o.power??1),dir=axis(o,1,0,0);if(!o.active||dir.y>.6||axis(o,0,1,0).y<.5){o.moving=false;return}
    let load=0;
    above(o,b=>{
      if(!b.isDynamic()||robot?.bodies.includes(b))return;
      load++;const now=v(b.linvel()).dot(dir),add=Math.max(-9*dt,Math.min(9*dt,speed-now));
      b.applyImpulse(dir.clone().multiplyScalar(add*b.mass()),true);
    });
    o.moving=true;o.belt=((o.belt||0)+speed*dt)%.24;
    if(load)o.power=draw(usage.conveyor*dt);else o.power=1;
  }
  // Принтер. Выдаёт деталь на лоток перед собой, если он свободен.
  function tray(o,type){
    const rot=q(o.body.rotation()),yaw=axis(o,0,0,1),long=['beam','panel'].includes(type);
    const turn=new Q().setFromAxisAngle(up,Math.atan2(yaw.x,yaw.z)+(long?Math.PI/2:0)),s=parts[type][1],deep=long?s[0]:s[2];
    const p=at(o).add(new V(0,-size(o)[1]*.5+s[1]*.5+(type==='motor'?.14:0)+.02,size(o)[2]*.5+deep*.5+.12).applyQuaternion(rot));
    const r=settle(world,[{f:fitting(type),p,q:turn}],{reach:.5,rise:.7});
    return r.ok&&Math.hypot(r.shift.x,r.shift.z)<.45?{p:p.add(r.shift),q:turn}:null;
  }
  let autoPrint=true;
  function print(o,type,owner='player'){
    if(o.type!=='printer'||!printable.includes(type)||o.job||owner==='robot'&&(!autoPrint||!availableParts(objects)))return false;
    o.job={type,t:0,owner};o.full=o.noRoom=false;
    return true;
  }
  function printing(o){
    const j=o.job;if(!j||o.active===false||j.owner==='robot'&&!autoPrint)return;
    if(j.t<1){o.power=draw(usage.printer*dt);j.t=Math.min(1,j.t+dt/printTime[j.type]*(o.power<1?.5:1))}
    if(j.t<1||tick%12)return;
    o.noRoom=objects.length>=cap.parts;
    if(o.noRoom)return;
    const place=spawn&&tray(o,j.type);o.full=!place;
    if(!place)return;
    const made=spawn(j.type,place.p,place.q,{active:j.type==='gyro'?true:undefined});
    if(!made)return;
    made.printed=o;o.job=null;o.made=made;flash(place.p,0x4bf9e7,.25);sound('latch',place.p);
  }
  // Телепорт: площадки связаны по кругу. Кто простоял секунду, оказывается на следующей.
  const pads=()=>list('teleport').filter(o=>o.active!==false&&axis(o,0,1,0).y>.9);
  const pair=o=>{const p=pads(),i=p.indexOf(o);return i<0||p.length<2?null:p[(i+1)%p.length]};
  // Проверяем ту же позу, которой воспользуется warp, включая руки и шлем.
  function exitPose(shift){
    const shapes=[];
    for(const b of robot.bodies)for(let k=0;k<b.numColliders();k++){
      const c=b.collider(k);
      if(!c.collisionGroups()||c.isSensor())continue;
      shapes.push({f:{shape:c.shape,off:new V(),rot:new Q()},p:v(c.translation()).add(shift),q:q(c.rotation())});
    }
    return shapes;
  }
  function port(o){
    const to=pair(o);o.warm=Math.max(0,(o.warm||0)-dt*2);o.linked=!!to;
    if(!to){o.busy=false;return}
    const here=at(o),near=(p,h=1.5)=>flat(p,here)<.52&&p.y>here.y-.1&&p.y<here.y+h;
    let who=robot&&robot.powered&&!robot.fallen&&near(at(robot),1.7)?robot:null;
    who??=objects.find(x=>x!==o&&!x.fixed&&x.body.isDynamic()&&x.type!=='teleport'&&x.mass<=150&&!attached(x).length&&!x.inventing&&near(at(x))&&v(x.body.linvel()).length()<1.2);
    if(o.guest!==who){ // тот, кого только что принесло, сначала должен сойти
      if(o.arrived&&o.arrived!==who)o.arrived=null;
      o.guest=who;o.busy=false;o.warm=who?.0:o.warm;
    }
    if(!who||o.arrived===who)return;
    o.warm+=dt*3;
    if(o.warm<.95)return;
    const there=at(to),shift=there.clone().sub(here);
    world.propagateModifiedBodyPositionsToColliders();
    const poses=who===robot?exitPose(shift):[{f:fitting(who.type,who.data?{vertices:who.collider.shape.vertices}:null),p:at(who).add(shift),q:q(who.body.rotation())}];
    const r=settle(world,poses,{skip:b=>who===robot?robot.bodies.includes(b):b===real(who.body),reach:0,rise:.07});
    if(!r.ok||Math.hypot(r.shift.x,r.shift.z)>.04){o.busy=true;o.warm=.5;return} // выход занят
    o.busy=false;draw(usage.teleport);
    flash(here.clone().setY(here.y+.8),0x9a7bff,.35);flash(there.clone().setY(there.y+.8),0x9a7bff,.35);sound('pulse',there);
    if(who===robot)robot.warp(shift.add(r.shift));
    else who.body.setTranslation(at(who).add(shift).add(r.shift),true);
    to.arrived=who;to.guest=who;to.warm=1;o.warm=0;o.guest=null;o.jumps=(o.jumps||0)+1;
  }
  // Дрон держится в воздухе тягой, облетает препятствия поверху и носит детали под собой.
  function release(o){
    const x=o.cargo;o.cargo=null;o.task=null;if(!x||!objects.includes(x))return;
    ghost(x,false);delete x.inventing;
    if(!x.fixed){x.body.setBodyType(R.RigidBodyType.Dynamic,true);x.body.setLinvel(new V(),true);x.body.setAngvel(new V(),true);untangle(world,[x])}
  }
  function fly(o){
    const b=o.body,here=at(o),t=o.task;
    if(o.active===false||o.stun>0){if(o.cargo)release(o);o.task=null;o.stun=Math.max(0,(o.stun||0)-dt);o.spin=(o.spin||0)*.97;return}
    if(axis(o,0,1,0).y<.2&&v(b.angvel()).length()>7){o.stun=1.6;return}
    let goal,low=1.1;
    if(t&&(!objects.includes(t.item)||t.item.fixed||!o.cargo&&attached(t.item).length||(t.age+=dt)>26)){const failed=t;release(o);failed.failed=true;o.failed=failed}
    else if(t&&!o.cargo){goal=at(t.item);low=size(t.item)[1]*.5+.55;
      if(flat(here,goal)<.3&&here.y-goal.y<low+.35){
        const x=t.item;o.cargo=x;o.hang=low;x.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true);ghost(x,true);x.inventing=true;sound('magnet',goal);
      }}
    else if(t){goal=t.to.clone();low=o.hang;
      if(flat(here,goal)<.12&&here.y-goal.y<low+.12){const done=t;release(o);done.done=true;o.failed=null}}
    if(!goal){ // без дела сопровождает хозяина
      goal=o.post?o.post.clone():robot?at(robot).add(new V(Math.sin(robot.yaw+2.2)*1.5,0,Math.cos(robot.yaw+2.2)*1.5)):here;low=1.5;
      goal.x=Math.max(-12.2,Math.min(12.2,goal.x));goal.z=Math.max(-12.2,Math.min(12.2,goal.z));goal.y=Math.max(.9,goal.y);
    }
    // Крыша рядом - подняться над ней. Опускается, только когда уже точно над целью.
    const gap=flat(here,goal),line=goal.clone().sub(here).setY(0);
    if(tick%6===0||o.roof===undefined){
      o.roof=0;const dir=line.lengthSq()>.01?line.clone().normalize():line,far=Math.min(gap,3);
      for(const x of objects){
        if(x===o||x===o.cargo||x===t?.item||x.type==='base'||x.collider.collisionGroups()===0)continue;
        const p=at(x),s=size(x),r=Math.hypot(s[0],s[2])*.5+.75+(o.cargo?Math.hypot(size(o.cargo)[0],size(o.cargo)[2])*.4:0),k=Math.max(0,Math.min(far,p.clone().sub(here).setY(0).dot(dir)));
        if(flat(here.clone().addScaledVector(dir,k),p)<(x.type==='deck'?3.3:r))o.roof=Math.max(o.roof,p.y+Math.max(...s)*.5+.35);
      }
    }
    const cruise=Math.max(2.9,o.roof+(o.cargo?o.hang+.5:.4)),want=goal.clone();
    want.y=gap>.35?Math.min(9.4,cruise):goal.y+low;
    if(gap<=.35&&!t)want.y=Math.max(goal.y+low,Math.min(9.4,o.roof+.6));
    if(gap>.35&&here.y<want.y-.7){want.x=here.x;want.z=here.z} // сначала вверх, потом вперёд
    const k=(o.power=draw(usage.drone*dt*(o.cargo?1:.3)))<1?.7:1;
    const speed=want.clone().sub(here).multiplyScalar(2.6).clampLength(0,(o.cargo?3.1:4.2)*k),now=v(b.linvel());
    const push=speed.sub(now).multiplyScalar(6);push.y-=world.gravity.y;
    b.applyImpulse(push.clampLength(0,40).multiplyScalar(b.mass()*dt),true);
    // Выравнивание и лёгкий наклон в сторону полёта.
    const tilt=new V(push.x*.012,1,push.z*.012).normalize(),yaw=Math.atan2(now.x,now.z),face=new Q().setFromUnitVectors(up,tilt).multiply(new Q().setFromAxisAngle(up,Math.hypot(now.x,now.z)>.5?(o.course=yaw):o.course||0));
    const d=face.multiply(q(b.rotation()).invert()).normalize(),w=new V(d.x,d.y,d.z).multiplyScalar(Math.sign(d.w)*9);
    b.setAngvel(v(b.angvel()).lerp(w,.22),true);
    o.spin=(o.spin||0)+(26-(o.spin||0))*.05;
    if(o.cargo){
      const hang=at(o).add(new V(0,-o.hang,0)),x=o.cargo,from=at(x),turn=t?.rot||new Q().setFromAxisAngle(up,o.course||0);
      x.body.setNextKinematicTranslation(from.add(hang.sub(from).clampLength(0,dt*6)));
      x.body.setNextKinematicRotation(q(x.body.rotation()).rotateTowards(turn,dt*3));
    }
  }
  const drone=()=>list('drone').find(o=>o.active!==false&&!(o.stun>0));
  function fetch(item,to,rot){
    const o=drone();if(!o||o.task||item.mass>90||item.fixed||attached(item).length)return null;
    return o.task={item,to:to.clone(),rot,age:0};
  }
  function step(){
    tick++;bill=0;
    if(clock.run){clock.t+=dt/DAY*(clock.rush>0?4:1);clock.rush=Math.max(0,(clock.rush||0)-dt);if(clock.t>=1){clock.t-=1;clock.day++}}
    const sun=sunAt(clock.t);let made=0;const cells=batteries();grid.panels=0;
    for(const o of objects){
      if(o.type==='solar'){made+=sunlight(o,sun);grid.panels++}
      else if(o.type==='battery')o.charge??=.5;
    }
    let extra=made*dt+(cells.length&&!made?.08*dt:0); // ночью ангар подкармливает сеть по капле
    for(const b of cells.sort((a,c)=>a.charge-c.charge)){const put=Math.min(extra,(1-b.charge)*100);b.charge+=put/100;extra-=put;if(extra<=0)break}
    for(const o of objects.slice()){
      if(o.type==='lamp'){const on=o.active!==false&&axis(o,0,1,0).y>.35;o.power=on?draw(usage.lamp*dt*(night()?1:.25)):0;o.bright=(o.bright||0)+((on?o.power:0)-(o.bright||0))*.08}
      else if(o.type==='conveyor')belt(o);
      else if(o.type==='printer')printing(o);
      else if(o.type==='teleport')port(o);
      else if(o.type==='drone')fly(o);
    }
    grid.made=made;grid.used+=(bill/dt-grid.used)*.03;grid.room=cells.length;
    grid.stored=cells.length?cells.reduce((n,b)=>n+b.charge,0)/cells.length:0;grid.power=cells.some(b=>b.charge>.01)?1:.5;
  }
  function forget(o){for(const d of list('drone'))if(d.cargo===o||d.task?.item===o){d.cargo=null;d.task=null}if(o.cargo)release(o)}
  return {clock,grid,step,draw,print,setAutoPrint(value){autoPrint=!!value},fetch,drone,pads,pair,forget,release,night,
    get light(){return daylight(clock.t)},get sun(){return sunAt(clock.t)},
    reset(){clock.t=.12;clock.run=false;clock.day=0;grid.used=0},
    save:()=>({t:clock.t,run:clock.run,day:clock.day}),
    load(d){if(d&&Number.isFinite(d.t)&&d.t>=0&&d.t<1){clock.t=d.t;clock.run=!!d.run;clock.day=Math.max(0,Math.min(9999,d.day|0))}}};
}
