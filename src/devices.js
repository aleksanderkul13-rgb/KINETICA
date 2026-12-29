import R from '@dimforge/rapier3d-compat';
import {V,Q,v,q,dt,strokeOf,updateDrive} from './physics.js';
import {real} from './rigid.js';
import {overlap} from './placement.js';

// Устройства: поршень, вентилятор, электромагнит, трамплин, кнопка и ворота.
// Один и тот же шаг работает в ангаре и в скрытом мире, где робот испытывает идеи.
export const devices=['motor','piston','fan','magnet','gate','gyro','lamp','charger','printer','conveyor','teleport','drone'];
export const channels=['Вручную','Канал 1','Канал 2','Канал 3','Канал 4'];
export const startsOn={piston:false,magnet:false,gate:false}; // остальные включены сразу
export const channelOf=o=>o.channel??(o.type==='button'||o.type==='gate'?1:0);
const up=new V(0,1,0);
const axis=(o,x,y,z)=>new V(x,y,z).applyQuaternion(o.body.rotation());
const push=(body,force,k=dt)=>{if(body.isDynamic())body.applyImpulse(v(force).multiplyScalar(k),true)};
export const fanReach=6.5,magnetReach=3.2;

// Что лежит сверху на детали. Возвращает тела, которые её касаются и стоят выше.
function above(world,o,handler){
  const n=axis(o,0,1,0),here=v(o.body.translation());
  world.contactPairsWith(o.collider,other=>{
    const body=other.parent();
    if(!body||body===real(o.body))return;
    let touch=false;
    world.contactPair(o.collider,other,m=>{if(m.numContacts()>0)touch=true});
    if(touch&&v(other.translation()).sub(here).dot(n)>.05)handler(body);
  });
}
// Соединённые детали - одна машина. Поднять себя за волосы нельзя: на свою машину магнит и трамплин не действуют.
const families=new WeakMap();
function family(links,o){
  let f=families.get(links);
  const last=links.at(-1);
  if(!f||f.n!==links.length||f.last!==last){
    f={n:links.length,last,up:new Map()};families.set(links,f);
    for(const l of links){const a=root(f.up,l.a),b=root(f.up,l.b);if(a!==b)f.up.set(a,b)}
  }
  return root(f.up,o);
}
const root=(up,o)=>{while(up.has(o))o=up.get(o);return o};
const registered=new WeakSet();
// robot передаётся только в ангаре: у него свои правила прыжка и веса.
export function stepDevices({world,objects,links,robot}){
  const on=new Map();
  for(const o of objects)if(o.type==='button'){
    let load=0;above(world,o,b=>{load+=b.isDynamic()?b.mass():0});
    o.pressed=load>3;
    const c=channelOf(o);if(c)on.set(c,on.get(c)||o.pressed);
  }
  const fresh=[];
  for(const o of objects)if(o.collider&&!registered.has(o.collider)){registered.add(o.collider);fresh.push(o.collider)}
  for(const o of objects){
    // Кнопка переключает устройства своего канала в момент нажатия и отпускания.
    const c=channelOf(o);
    if(o.signal!==undefined&&(!c||!on.has(c)))o.signal=o.control=undefined;
    if(o.cutout){o.active=false;continue}
    if(c&&o.type!=='button'&&on.has(c)&&o.signal!==on.get(c)){
      if(o.signal!==undefined||on.get(c)){
        o.active=on.get(c);o.control='button';
        if(o.type==='motor')for(const l of links)if(l.drive===o)updateDrive(l);
      }
      o.signal=on.get(c);
    }
    if(o.type==='fan'&&o.active)blow(world,o,objects,robot,fresh);
    else if(o.type==='magnet'&&o.active)attract(o,objects,links);
    else if(o.type==='jumper')bounce(world,o,robot,objects,links);
    else if(o.type==='gate')slide(world,o);
  }
  for(const l of links)if(l.slider)extend(l);
}
function extend(l){
  const p=l.slider,max=strokeOf(p),goal=p.active?max:0,speed=Math.max(.05,Math.abs(p.rpm)/40)*dt;
  if(l.reach===goal&&l.max===max)return;
  if(l.max!==max){l.max=max;l.joints[0].setLimits(-.01,max+.01)}
  l.reach=l.reach<goal?Math.min(goal,l.reach+speed):Math.max(goal,l.reach-speed);
  l.joints[0].configureMotorPosition(l.reach,900,60);
  l.a.body.wakeUp();l.b.body.wakeUp();
}
// Поток воздуха: сильнее вблизи и для крупных предметов. Сам вентилятор получает отдачу.
function blow(world,o,objects,robot,fresh){
  const power=Math.abs(o.rpm)/240,dir=axis(o,0,0,Math.sign(o.rpm)||1),from=v(o.body.translation());
  if(!power)return;
  push(o.body,dir.clone().multiplyScalar(-420*power));
  const emitter=real(o.body);
  const wind=(body,area)=>{
    const d=v(body.translation()).sub(from),along=d.dot(dir);
    if(along<.1||along>fanReach)return;
    const side=d.addScaledVector(dir,-along).length();
    const k=(1-along/fanReach)*Math.max(0,1-side/(.75+along*.28));
    if(k<=0||area<=0)return;
    const target=real(body);
    if(target===emitter)return;
    // Cast only for bodies in the airflow. The gate collider follows the
    // sliding panel, so a partially raised door lets the stream pass below it.
    const delta=v(body.translation()).sub(from),distance=delta.length();
    const ray=new R.Ray(from,delta.normalize());
    const opaque=c=>c.parent()!==target&&c.collisionGroups()!==0;
    // The broad phase is refreshed by world.step(). New walls must also
    // block the first impulse on the frame in which they are installed.
    if(world.castRay(ray,distance,true,R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,emitter,opaque)||
       fresh.some(c=>c.parent()!==emitter&&opaque(c)&&!c.isSensor()&&c.intersectsRay(ray,distance)))return;
    push(body,dir.clone().multiplyScalar(Math.min(620*power*k*area,body.mass()*34)));
  };
  for(const x of objects)if(x!==o&&x.body.isDynamic()&&x.type!=='deck'){
    const s=x.size;wind(x.body,s?Math.min(1.4,Math.cbrt(s[0]*s[1]*s[2])**2):areas[x.type]??.6);
  }
  if(robot)for(const b of robot.bodies)wind(b,.05);
}
const areas={crate:.81,beam:.45,panel:.9,pillar:.55,wheel:.7,motor:.4,gyro:.38,ball:.45,barrel:.6,piston:.35,fan:.7,magnet:.35,jumper:.5,button:.2,gate:0,solar:.8,battery:.5,lamp:.35,charger:.6,printer:1,conveyor:.6,teleport:.2,drone:.3};
function attract(o,objects,links){
  const own=family(links,o),from=v(o.body.translation()),force=26*(o.gain??100);
  for(const x of objects){
    if(x===o||x.type==='ball'||x.type==='deck'||!x.body.isDynamic()||family(links,x)===own)continue;
    const d=from.clone().sub(x.body.translation()),r=d.length();
    if(r>magnetReach||r<.05)continue;
    const f=Math.min(force*(1-r/magnetReach)**1.4,x.body.mass()*46);
    d.divideScalar(r);
    push(x.body,d.clone().multiplyScalar(f));push(o.body,d.multiplyScalar(-f));
  }
}
function bounce(world,o,robot,objects,links){
  o.kick=Math.max(0,(o.kick||0)-dt);
  if(o.kick>0)return;
  const n=axis(o,0,1,0),speed=3+(o.gain??100)*.042;
  if(n.y<.2)return;
  above(world,o,b=>{
    if(robot?.bodies.includes(b)){
      if(robot.jump(new V(),1.12))o.kick=.6;
      return;
    }
    const x=objects.find(x=>real(x.body)===b);
    if(!b.isDynamic()||x&&family(links,x)===family(links,o))return;
    const now=v(b.linvel()).dot(n),add=speed-now;
    if(add<=0)return;
    b.applyImpulse(n.clone().multiplyScalar(add*b.mass()),true);
    if(o.body.isDynamic())o.body.applyImpulse(n.clone().multiplyScalar(-add*b.mass()),true);
    o.kick=.35;
  });
}
// Створка уходит вверх, и вместе с ней уходит препятствие.
// Если на пути створки что-то стоит, она ждёт, а не проходит насквозь.
function slide(world,o){
  const goal=o.active?1:0,last=o.open??0;
  if(last===goal){o.open=goal;o.stuck=false;return}
  const next=last<goal?Math.min(1,last+dt*1.4):Math.max(0,last-dt*1.1);
  const lift=k=>[{f:{shape:o.collider.shape,off:new V(0,k*2.36,0),rot:new Q()},p:v(o.body.translation()),q:q(o.body.rotation())}],mine=b=>b===real(o.body);
  o.stuck=overlap(world,lift(next),mine)>Math.max(.012,overlap(world,lift(last),mine)+.0005);
  if(o.stuck)return;
  o.open=next;
  o.collider.setTranslationWrtParent({x:0,y:o.open*2.36,z:0});
}
// Понятное название действия для робота и для меню.
export const verbs={motor:['Мотор включён','Мотор выключен'],piston:['Шток выдвинут','Шток убран'],fan:['Вентилятор дует','Вентилятор выключен'],
  magnet:['Магнит притягивает','Магнит выключен'],gate:['Ворота открыты','Ворота закрыты'],gyro:['Гироскоп включён','Гироскоп выключен'],
  lamp:['Фонарь горит','Фонарь погашен'],charger:['Зарядка включена','Зарядка выключена'],printer:['Принтер готов','Принтер выключен'],conveyor:['Лента едет','Лента стоит'],teleport:['Телепорт включён','Телепорт выключен'],drone:['Дрон летает','Дрон на земле']};
