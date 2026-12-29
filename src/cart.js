import R from '@dimforge/rapier3d-compat';
import {cap,availableParts,V,Q,q,v,parts,createWorld,addBody} from './physics.js';
import {makePlan,cartGoal,cartActions} from './planner.js';

const at=o=>v(o.body.translation());
const slots=[[-1,-1],[1,1],[1,-1],[-1,1]];
const other=(l,o)=>l.a===o?l.b:l.a;
// Верхняя часть стопки может сдвинуться уже после отпускания магнита.
// Одинаково проверяем фактическую опору при сборке и выборе цели для тарана.
export function columnHeight(col){
  if(!col.length)return 0;
  const base=at(col[0]);
  let n=1;
  for(;n<col.length;n++){
    const p=at(col[n]),under=col[n-1];
    if(Math.hypot(p.x-base.x,p.z-base.z)>=.5||p.y<at(under).y+.08||
       !col[n].collider.contactCollider(under.collider,.05))break;
  }
  return n;
}
export function cartState(frame,attached){
  const stations=slots.map(([x,z])=>({x,z}));
  if(frame)for(const l of attached(frame)){
    const m=other(l,frame);
    if(l.kind!=='weld'||m.type!=='motor')continue;
    const d=at(m).sub(at(frame)).applyQuaternion(q(frame.body.rotation()).invert());
    const seat=stations.find(s=>s.x*d.x>0&&s.z*d.z>0);
    if(!seat)continue;
    seat.motor=m;
    const h=attached(m).find(j=>j.kind==='hinge'&&other(j,m).type==='wheel');
    if(h)seat.wheel=other(h,m);
  }
  const state={frame:!!frame,motors:stations.filter(s=>s.motor).length,wheels:stations.filter(s=>s.wheel).length};
  return {stations,state,plan:makePlan(state,cartGoal,cartActions)};
}
export function assembly({objects,links,attached,connect,spawn,drop,remember,say,tower,towerSize=4,gravity,make,allowed,reserved,robot,detach}){
  let progress=0,avoid,finished,frame,part,stand,center,phase=0,delay=0,snapshot=false;
  const flip=new Q().setFromAxisAngle(new V(1,0,0),Math.PI);
  const loose=type=>objects.filter(o=>o.type===type&&!o.fixed&&!o.dream&&!o.inventing&&o.mass<=80&&!reserved(o)&&!o.prototypePart&&!attached(o).length);
  function release(o){
    if(!o||o.fixed||!objects.includes(o))return;
    o.body.setBodyType(R.RigidBodyType.Dynamic,true);
    o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true);
  }
  function stop(){
    release(part);release(frame);
    if(stand&&objects.includes(stand))drop(stand);
    stand=frame=part=null;
  }
  function guide(o,target,rot,dt){
    const b=o.body;
    const here=at(robot),p=at(o);
    const clearance=o.type==='panel'?1.68:1.04;
    const d=p.clone().sub(here).setY(0).length();
    if(d<clearance&&Math.abs(p.y-here.y)<1.55&&
        target.clone().sub(here).setY(0).length()<=d+.01&&target.y<=p.y+.01){
      if(delay<=0){say('Отойду от траектории груза.');delay=4}
      avoid=p;return false;
    }
    if(b.isDynamic())b.setBodyType(R.RigidBodyType.KinematicPositionBased,true);
    const delta=target.clone().sub(at(o)),r=q(b.rotation());
    const ready=delta.length()<.006&&r.angleTo(rot)<.01;
    b.setNextKinematicTranslation(at(o).add(delta.clampLength(0,dt*4)));
    b.setNextKinematicRotation(r.rotateTowards(rot,dt*5));
    return ready;
  }
  const stack=[];
  let settle=0,retries=0,complete=false;
  function buildTower(dt){
    if((settle-=dt)>0)return;
    const lost=stack.findIndex(o=>!objects.includes(o)||o.fixed||attached(o).length);
    const intact=columnHeight(lost<0?stack:stack.slice(0,lost));
    if(intact<stack.length){
      stack.length=intact;phase=0;settle=.45;
      if(!intact){release(part);part=null}
      if(++retries>3){stop();return 'Башня не держится. Освободи ровное место для основания.'}
      say('Стопка сдвинулась. Проверю, какие ящики ещё на месте.');return;
    }
    if(stack.length===towerSize){
      if(stack.some(o=>v(o.body.linvel()).length()>=.3)){
        if(++retries>3)return 'Башня ещё движется. Дождись устойчивой опоры.';
        settle=.45;return;
      }
      complete=true;
      return towerSize===3?'Башня готова. Теперь испытаю таран.':'Башня готова. Четыре груза без сварки!';
    }
    if(part&&(!objects.includes(part)||attached(part).length||part.fixed)){
      if(!part.fixed)release(part);
      part=null;
    }
    if(!part){
      const crates=loose('crate').filter(o=>!stack.includes(o)&&!o.prototypePart);
      crates.sort((a,b)=>at(a).y-at(b).y);
      if(crates.length+stack.length<towerSize){
        if(make('crate'))return;
        if(delay<=0){say('Не хватает грузов — '+(towerSize-stack.length-crates.length));delay=8}
        return;
      }
      if(!stack.length){remember();stack.push(crates.shift())}
      part=crates.pop();phase=0;
    }
    const seat=at(stack[0]);seat.y+=.9*stack.length+.015;
    const dest=phase===0?at(part).setY(4.6):phase===1?seat.clone().setY(4.6):seat;
    if(!guide(part,dest,new Q(),dt))return;
    if(phase++<2)return;
    if(!stable(stack,part,seat,gravity())){
      phase=0;guide(part,at(part).setY(4.6),new Q(),dt);
      // Отвести магнит в сторону перед отпусканием.
      rejected=at(stack[0]).add(new V(2,0,0));return;
    }
    release(part);stack.push(part);part=null;settle=.65;
  }
  // Под рамой должны поместиться приводы, а по бокам нужен путь для колёс.
  // Обмеряем соседей один раз, до первого движения магнитом.
  function findBay(origin){
    const mounted=new Set([frame]);
    for(const o of mounted)for(const l of attached(o))mounted.add(other(l,o));
    const obstacles=[];
    for(const o of objects){
      if(mounted.has(o)||o.type==='base'||o.type==='deck')continue;
      const p=at(o),r=Math.hypot(...(o.size||parts[o.type][1]))*.5+(o.type==='motor'?.14:0);
      if(p.y-r<3.8)obstacles.push({p,r});
    }
    function clear(p){
      if(Math.abs(p.x)>10.4||Math.abs(p.z)>11.8)return false;
      return obstacles.every(({p:b,r})=>{
        const dz=Math.max(0,Math.abs(b.z-p.z)-1.12),dx=Math.max(0,Math.abs(b.x-p.x)-2.74);
        return dx*dx+dz*dz>(r+.06)**2;
      });
    }
    if(clear(origin))return origin;
    const here=at(robot);
    for(let d=.65;d<=9.8;d+=.65)for(let k=0;k<16;k++){
      const p=origin.clone().add(new V(Math.sin(k*Math.PI/8)*d,0,Math.cos(k*Math.PI/8)*d));
      if(Math.hypot(p.x,p.z)<4.8||Math.hypot(p.x-here.x,p.z-here.z)<2.4||!clear(p))continue;
      p.y=1.5;return p;
    }
  }
  let rejected,ferry;
  function tick(dt){
    avoid=null;delay-=dt;
    if(tower){
      if(!rejected)return buildTower(dt);
      if(!objects.includes(part)||guide(part,rejected,new Q(),dt)){
        stop();return 'Башня неустойчива. Выровняй основание.';
      }
      return;
    }
    if(frame&&!objects.includes(frame)){stop();return 'Плита исчезла. Повтори заказ.'}
    if(part&&(part.fixed||!objects.includes(part)||attached(part).length)){release(part);part=null}
    if(!frame){
      frame=objects.find(o=>{
        if(o.type!=='panel'||o.fixed||o.dream||o.inventing||reserved(o))return false;
        const joints=attached(o);
        if(!joints.length||joints.length>=4&&joints.every(l=>attached(other(l,o)).some(j=>j.kind==='hinge')))return false;
        return joints.every(l=>l.kind==='weld'&&other(l,o).type==='motor'&&!other(l,o).fixed&&
          attached(other(l,o)).every(j=>j===l||j.kind==='hinge'&&other(j,other(l,o)).type==='wheel'));
      })||loose('panel')[0];
      if(!frame){if(make('panel'))return;if(delay<=0){say('Для рамы нужна свободная плита.');delay=10}return}
      const origin=at(frame);origin.y=Math.hypot(origin.x,origin.z)<4.5?2.4:1.5;
      center=findBay(origin);
      if(!center){frame=null;return 'Негде подвести колёса к раме. Освободи площадку для сборки.'}
      remember();snapshot=true;
      if(center!==origin){
        ferry=[origin.clone().setY(3.55),center.clone().setY(3.55)];
        say('Под рамой занято. Перенесу сборку на свободное место.');
      }
    }
    const {stations,state,plan}=cartState(frame,attached);
    progress=state.motors+state.wheels;
    if(!plan){stop();return 'Не удалось подобрать порядок сборки. Проверь крепления рамы.'}
    if(!plan.length){complete=true;finished=frame;stop();return 'Тележка готова! Выбери плиту и нажми V.'}
    if(links.length>=cap.links||frame.fixed){stop();return 'Сборка остановлена. Проверь плиту и лимит соединений.'}
    if(ferry?.length){
      if(guide(frame,ferry[0],new Q(),dt))ferry.shift();
      return;
    }
    if(!stand&&!guide(frame,center,new Q(),dt))return;
    if(snapshot){
      snapshot=false;
      const room=allowed()&&spawn&&drop&&center.y===1.5&&availableParts(objects)>0&&objects.every(o=>o===frame||at(o).setY(0).distanceTo(center.clone().setY(0))>1.7);
      if(room){
        const data={points:[[-.2,-.7],[.2,-.7],[.2,.7],[-.2,.7]],depth:.4};
        stand=spawn('custom',center.clone().setY(.7),new Q(),{fixed:true,data,paint:'sun'});
        release(frame);say('Под плитой свободно. Поставлю сборочную опору.');
      }else say('Тесно. Подержу плиту магнитом.');
    }
    if(stand){
      if(!objects.includes(stand)||!stand.fixed||at(frame).distanceTo(center)>.055||q(frame.body.rotation()).angleTo(new Q())>.04){
        if(objects.includes(stand))drop(stand);stand=null;return;
      }
    }
    const motor=plan[0]==='приварить мотор',type=motor?'motor':'wheel';
    const slot=stations.find(s=>motor?!s.motor:s.motor&&!s.wheel);
    if(part&&part.type!==type){release(part);part=null}
    if(!part){
      part=loose(type)[0];phase=0;
      if(!part){
        if(objects.some(o=>o.type===type&&reserved(o)&&!attached(o).length))return;
        const axle=detach&&links.find(l=>l.kind==='hinge'&&l.drive&&
          [l.a,l.b].some(o=>o.type===type)&&[l.a,l.b].some(o=>o.type==='wheel')&&
          [l.a,l.b].every(o=>!o.fixed&&o.mass<=80&&!(o.type==='motor'&&o.active&&Math.abs(o.rpm)>60)&&!reserved(o)&&!o.prototypePart&&attached(o).length===1));
        if(axle){
          detach(axle);say('Переставлю готовый привод на шасси.');return;
        }
        if(make(type,center))return;
        if(delay<=0){
          say('Ещё нужно моторов — '+Math.max(0,4-state.motors-loose('motor').length)+', колёс — '+Math.max(0,4-state.wheels-loose('wheel').length)+'.',5);delay=12;
        }
        return;
      }
    }
    const {x,z}=slot,base=at(frame);
    const seat=base.clone().add(new V(x*(motor?.74:1.21),-.66,z*.57));
    const side=seat.clone().add(new V(x*1.35,0,0));
    const height=Math.max(3.6,at(robot).y+1.95);
    const target=phase===0?at(part).setY(height):phase===1?side.setY(height):phase===2?side:seat;
    if(!guide(part,target,motor?flip:new Q(),dt))return;
    if(phase++<3)return;
    release(part);
    if(motor){
      part.rpm=0;part.active=true;
      connect(frame,part,'weld',base.add(new V(x*.74,-.08,z*.57)),'x');
    }else connect(slot.motor,part,'hinge',seat.add(new V(-x*.17,0,0)),'x');
    part=null;
  }
  return {tick,stop,tower,get finished(){return finished},get complete(){return complete},
    get progress(){return tower?stack.length+' / '+towerSize:progress+' / 8'},
    get anchor(){return tower?stack[0]:frame},
    get avoid(){return avoid},
    busy:()=>{
      const blocked=[frame,part,stand,...stack].some(o=>o&&reserved(o));
      if(blocked){
        for(const o of [part,frame])if(o&&objects.includes(o)&&!o.body.isDynamic())release(o);
      }
      return blocked;
    },get target(){return part||frame}};
}

export function stable(stack,part,seat,gravity){
  const world=createWorld();
  try{
    world.gravity=new V(0,-gravity,0);
    const copies=stack.map(o=>{
      const b=addBody(world,'crate',at(o),q(o.body.rotation()),o.mass).body;
      b.setLinvel(o.body.linvel(),true);b.setAngvel(o.body.angvel(),true);return b;
    });
    copies.push(addBody(world,'crate',seat,new Q(),part.mass).body);
    for(let i=0;i<120;i++)world.step();
    return copies.every((b,i)=>v(b.translation()).distanceTo(at(stack[0]).add(new V(0,.9*i,0)))<.14);
  }finally{world.free()}
}
