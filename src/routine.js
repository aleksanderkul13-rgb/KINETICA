import {V,Q,q,v,parts} from './physics.js';
import {untangle} from './placement.js';

// Быт К-01: заряд, сон, свет, солнечные панели. Мелкие дела, без которых база мертва.
const at=o=>v(o.body.translation());
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const pick=l=>l[Math.floor(Math.random()*l.length)];
const up=new V(0,1,0);
export const routines={charge:'Зарядиться',sleep:'Поспать до утра',lights:'Включить свет',douse:'Погасить фонари',sunny:'Поправить панель',lift:'Поднять упавшее'};
const heavy=new Set(['battery','lamp','charger','printer','solar','conveyor','teleport']);
export function createRoutine({robot,world,tech,objects,attached,free,reserved,say,walk,feel,flash,sound,eyes,remember,dream}){
  let run=null,cell=1,warned=0;const rested=new Map();
  const here=()=>at(robot);
  const upright=o=>new V(0,1,0).applyQuaternion(o.body.rotation()).y;
  const near=l=>l.sort((a,b)=>flat(at(a),here())-flat(at(b),here()))[0];
  const chargers=()=>objects.filter(o=>o.type==='charger'&&o.active!==false&&!reserved(o)&&!o.inventing&&upright(o)>.85);
  const front=(o,d)=>at(o).add(new V(0,0,d).applyQuaternion(o.body.rotation())).setY(0);
  const outdoors=()=>chargers().filter(o=>!dream.town.some(b=>b.id==='home'&&b.slots?.some(s=>s.o===o)));
  const lamps=on=>objects.filter(o=>o.type==='lamp'&&!reserved(o)&&!o.inventing&&upright(o)>.8&&(o.active!==false)!==on&&!(o.channel>0));
  const crooked=()=>objects.find(o=>o.type==='solar'&&free(o)&&eyes.memory.has(o)&&Math.max(Math.abs(at(o).x),Math.abs(at(o).z))<12&&(upright(o)<.8||new V(0,0,1).applyQuaternion(o.body.rotation()).dot(new V(tech.sun.x,0,tech.sun.z).normalize())<.35));
  const fallen=()=>objects.find(o=>heavy.has(o.type)&&o.type!=='solar'&&free(o)&&eyes.memory.has(o)&&upright(o)<.7&&v(o.body.linvel()).length()<.2);
  // Работа тратит заряд. Ниже четверти робот идёт к зарядке, но никогда не выключается совсем.
  function drain(dt,busy){
    cell=Math.max(.04,cell-dt/(busy?520:1500));
    if(cell<.16&&!warned){warned=1;say(['Заряда мало. Пора к розетке.','Батарея садится. Двигаюсь экономно.'])}
    if(cell>.4)warned=0;
  }
  function plug(dt,o){ // контакт с зарядкой: сила зависит от того, есть ли энергия в сети
    const k=tech?.draw(2.4*dt)??.5;cell=Math.min(1,cell+dt*(k<1?.05:.11));
    if(o&&(run?.time*3|0)%2===0)flash?.(at(o).setY(at(o).y+.3),0x4bf9e7,.1);
  }
  function need(id,mood,time){
    if(time<(rested.get(id)??0))return 0;
    if(id==='charge')return cell<.28?90+(.28-cell)*260:0;
    if(id==='sleep')return dream.refuge&&tech?.clock.run&&tech.light<.12&&tech.clock.t<.86?96:0;
    if(id==='lights')return tech&&tech.light<.5&&lamps(true).length?92:0;
    if(id==='douse')return tech&&tech.light>.9&&tech.clock.run&&lamps(false).length>1?58:0;
    if(id==='sunny')return tech&&tech.light>.6&&crooked()?82:0;
    if(id==='lift')return fallen()?84:0;
    return 0;
  }
  function begin(id,time){
    rested.set(id,time+({charge:20,sleep:150,lights:25,douse:120,sunny:30,lift:12})[id]);
    if((id==='charge'||id==='sleep')&&dream.refuge&&(id==='sleep'||!outdoors().length)){ // домой: там и кровать, и розетка
      const until=()=>tech.light>.85||!tech.clock.run;
      return dream.use(id==='sleep'?{sleep:t=>until()||t>75,charge:plug}:{sleep:t=>cell>.97||t>22,charge:plug},'home')?'dream':false;
    }
    run={id,time:0,wait:0,phase:'go',count:0};
    if(id==='charge'){
      run.o=near(outdoors());
      if(run.o)run.at=front(run.o,.95);
      else{const p=here().setY(0);if(p.length()<.5)p.set(0,0,1);run.at=p.normalize().multiplyScalar(3.95);run.stand=true} // розетки нет: питается от стенда в центре
      say(run.o?['Иду на зарядку.','Пора перекусить током.']:['Подзаряжусь от стенда. Своя розетка бы не помешала.']);
    }else if(id==='lights'||id==='douse'){run.on=id==='lights';run.o=near(lamps(run.on));say(run.on?['Темнеет. Включу свет.','Вечер. Зажигаю фонари.']:['Уже светло. Берегу заряд.'])}
    else if(id==='sunny'){run.o=crooked();say(['Панель смотрит не туда. Поверну к солнцу.','Так она света не увидит. Поправлю.'])}
    else{run.o=fallen();say(['Упало. Поставлю как было.','Непорядок. Подниму.'])}
    if(!run.o&&!run.stand){run=null;return false}
    return true;
  }
  function finish(text,ok=true){feel(ok?'done':'fail');run=null;return {done:true,text,ok}}
  function tick(dt){
    const r=run,o=r.o,out={move:new V(),turn:undefined,attention:null,status:routines[r.id]},p=here();
    r.time+=dt;r.wait+=dt;
    if(o&&!objects.includes(o)||r.time>60)return finish('Ладно, потом.',false);
    const c=r.stand?new V(0,.7,0):at(o),face=(a,work=0)=>{const d=a.clone().sub(p);out.turn=Math.atan2(d.x,d.z);out.attention={point:a.clone(),work}};
    if(r.id==='charge'){
      if(r.phase==='go'){if(flat(p,r.at)<.5||walk(r.at,.72,dt,null,null)||r.wait>22){r.phase='plug';r.wait=0}return out}
      if(flat(p,r.at)>1.4){r.phase='go';r.wait=0;return out}
      face(c.clone().setY(c.y+(o?.3:0)),.85);out.status='Заряжается · '+Math.round(cell*100)+'%';plug(dt*(r.stand?.6:1),o);
      if(cell>=.98||r.wait>34)return finish(cell>.9?['Полный заряд!','Сто процентов. Поехали.'][Math.random()*2|0]:'Хватит пока.');
      return out;
    }
    if(o&&reserved(o))return finish('Забирай, я потом.');
    const far=(r.id==='lights'||r.id==='douse')&&(o.dream||c.y>1.6); // свой фонарь включает издали, даже на башне
    if(r.phase==='go'){if((far?walk(c.clone().setY(0),4.4,dt,null,null):walk(c,2.1,dt,o,null))||r.wait>16){r.phase='act';r.wait=0}return out}
    face(c,1);
    if(r.id==='lights'||r.id==='douse'){
      if(r.wait<.55)return out;
      o.active=r.on;sound?.('latch',c);flash?.(c.setY(c.y+.8),0xffd9a0,.2);
      const next=near(lamps(r.on));r.count++;
      if(next&&r.count<6){r.o=next;r.phase='go';r.wait=0;return out}
      return finish(r.on?['Да будет свет.','Светло. Работаем дальше.'][Math.random()*2|0]:'Погасил лишнее.');
    }
    // Поднять магнитом, развернуть правильно и поставить на то же место.
    if(!r.held){r.held=true;r.rest=c.clone();r.turn=new Q().setFromAxisAngle(up,r.id==='sunny'?Math.atan2(tech.sun.x,tech.sun.z):Math.atan2(p.x-c.x,p.z-c.z));remember?.()}
    const high=r.rest.clone().setY(Math.max(r.rest.y,parts[o.type][1][1]*.5)+.7),b=o.body,now=q(b.rotation());
    eyes.expectImpact(o,3);
    if(r.wait<2.6){
      const e=high.sub(c),dv=e.multiplyScalar(5).clampLength(0,3).sub(v(b.linvel())).multiplyScalar(12);dv.y+=-world.gravity.y;
      b.applyImpulse(dv.clampLength(0,60).multiplyScalar(b.mass()*dt),true);
      const d=r.turn.clone().multiply(now.invert()).normalize();b.setAngvel(v(b.angvel()).lerp(new V(d.x,d.y,d.z).multiplyScalar(Math.sign(d.w)*8),.3),true);
      return out;
    }
    if(!r.set){r.set=true;b.setRotation(r.turn,true);b.setAngvel(new V(),true);b.setLinvel(new V(0,-.3,0),true);untangle(world,[o])}
    if(r.wait<3.6)return out;
    return finish(r.id==='sunny'?'Теперь ловит свет.':'Стоит. Как и должно.');
  }
  return {need,begin,tick,drain,plug,cancel(){run=null},reset(){run=null;cell=1;warned=0;rested.clear()},
    get cell(){return cell},set cell(n){cell=n},get active(){return run?.id},get run(){return run},owns:o=>!!o&&run?.o===o};
}
