import {availableParts,V,Q,v,q,parts,updateDrive} from './physics.js';
import {cartState} from './cart.js';
import {survey} from './navigation.js';
export const accusative={crate:'груз',beam:'балку',panel:'плиту',pillar:'опору',wheel:'колесо',motor:'мотор',gyro:'гироскоп',ball:'шар',barrel:'бочку',piston:'поршень',fan:'вентилятор',magnet:'магнит',jumper:'трамплин',button:'кнопку',gate:'ворота',solar:'панель',battery:'аккумулятор',lamp:'фонарь',charger:'зарядку',printer:'принтер',conveyor:'конвейер',teleport:'телепорт',drone:'дрон'};
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const up=new V(0,1,0);
const radius=o=>{const [w,,d]=o.size||parts[o.type][1];return Math.hypot(w,d)*.5};
export function across(a,b,p){
  const line=flat(b.clone().sub(a));
  const t=flat(p.clone().sub(a)).dot(line)/(line.lengthSq()||1);
  return flat(a.clone().addScaledVector(line,Math.max(0,Math.min(1,t))).sub(p)).length();
}
// Check the swept footprint, including the distance needed to arrest a swinging load.
export function safeDrop(robot,o,from,preferred,objects){
  const here=at(robot),r=radius(o),margin=r+.56;
  for(const angle of [0,Math.PI,-Math.PI/2,Math.PI/2,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4]){
    const p=preferred.clone().sub(from).applyAxisAngle(up,angle).add(from);
    if(Math.max(Math.abs(p.x),Math.abs(p.z))+r>13.2)continue;
    if(across(from,p,here)<Math.min(margin,flat(from.clone().sub(here)).length()-.001))continue;
    if(flat(p.clone().sub(here)).length()<margin)continue;
    if(objects.some(x=>x!==o&&x.type!=='base'&&x.type!=='deck'&&flat(at(x).sub(p)).length()<r+radius(x)))continue;
    return p;
  }
}
export function supply({objects,robot,settings,spawn,remember,say}){
  let wait=0;
  return (type,time,near)=>{
    if(!settings.create||!spawn||!availableParts(objects)||time<wait)return;
    wait=time+.55;
    const origin=near||at(robot),[w,h,d]=parts[type][1],r=Math.hypot(w,d)/2;
    for(let i=0;i<96;i++){
      const a=i*2.4,range=2.8+i*.1;
      const p=new V(origin.x+range*Math.sin(a),h*.5+.03,origin.z+range*Math.cos(a));
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>11||Math.hypot(p.x,p.z)<4.6)continue;
      if(flat(at(robot).sub(p)).length()<r+1.6)continue;
      if(objects.some(o=>flat(at(o).sub(p)).length()<radius(o)+r+.4))continue;
      remember();const item=spawn(type,p,new Q());
      say('Изготовил '+accusative[type]+'. Ставлю в работу.');
      return item;
    }
  };
}
// Водитель. Проверяет машину с земли, запрыгивает и едет по ангару: сам прокладывает
// маршрут вокруг деталей, поворачивает колёсами разных сторон, от стен отъезжает задним ходом.
export function testDrive({frame,objects,attached,robot,say,pace=2.5,length=32,tour=true,feel=()=>{}}){
  let left=0,right=0,path=null,stuck=0,dist=0,last,phase='settle',elapsed=0,start,sign=1,attempts=0,travel=0;
  let speed=0,trim=0,yaw,drove=0,backs=0,back=0,backTurn=0,visited=[],best=0,turned=0;
  const {stations}=cartState(frame,attached);
  const motors=stations.map(s=>s.motor);
  const own=new Set([frame,...motors,...stations.map(s=>s.wheel)]);
  const heading=()=>{const d=new V(0,0,1).applyQuaternion(q(frame.body.rotation()));return Math.atan2(d.x,d.z)};
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  function throttle(n){
    left=right=n;
    for(const m of motors)if(m&&objects.includes(m)){
      m.rpm=n;m.active=true;attached(m).forEach(updateDrive);
    }
  }
  function stop(){speed=trim=0;throttle(0)}
  // Сорвался - попробовать ещё раз, но не больше трёх посадок.
  function again(text){
    stop();
    if(attempts>=3)return text;
    change('approach','Сорвался. Ещё попытка.');
  }
  // Держит нужную скорость и скорость поворота. Колёса скользят боком, поэтому поправка trim
  // растёт, пока машина на самом деле не начнёт поворачивать.
  function steer(want,spin,dt){
    speed+=Math.max(-2.4*dt,Math.min(1.25*dt,want-speed));
    const now=heading(),rate=yaw===undefined?0:wrap(now-yaw)/dt;yaw=now;turned+=Math.abs(rate)*dt;
    trim=Math.max(-95,Math.min(95,trim+(spin-rate)*95*dt));
    if(Math.abs(spin)<.05)trim*=Math.exp(-dt*7);
    const turn=Math.max(-120,Math.min(120,trim+spin*16)),base=speed*18.4;
    left=base-turn;right=base+turn;
    for(const s of stations)if(s.motor&&objects.includes(s.motor)){
      const n=Math.round((s.x>0?left:right)*2)/2;
      if(s.motor.rpm===n&&s.motor.active)continue;
      s.motor.rpm=n;s.motor.active=true;attached(s.motor).forEach(updateDrive);
    }
  }
  // Куда поехать дальше: далеко, без крутого разворота и там, где ещё не был.
  function route(p){
    const origin=p.clone().setY(.5),others=objects.filter(o=>!own.has(o)),map=survey(others,origin,1.5);
    const face=heading()+(sign<0?Math.PI:0),list=[];
    for(let k=0;k<16;k++)for(const r of [9.3,6.4]){
      const a=k*Math.PI/8,to=new V(r*Math.sin(a),0,r*Math.cos(a)),d=to.clone().sub(origin).setY(0),far=d.length();
      if(far<3.2)continue;
      const fresh=Math.min(6,...visited.map(x=>x.distanceTo(to)));
      list.push({to,score:Math.min(far,9)*.5+fresh+1.6*Math.cos(wrap(Math.atan2(d.x,d.z)-face))+Math.random()*1.5});
    }
    for(const {to} of list.sort((a,b)=>b.score-a.score).slice(0,6)){
      const r=map.route(to,1.2);
      if(!r)continue;
      visited.push(to);if(visited.length>4)visited.shift();
      return r.points;
    }
  }
  function change(next,text){
    phase=next;elapsed=0;start=at(frame);if(text)say(text);
  }
  function tick(dt,move,approach){
    elapsed+=dt;
    if(!objects.includes(frame)||cartState(frame,attached).state.wheels!==4||[...own].some(o=>!objects.includes(o)||o.fixed))return 'Привод разобран. Останавливаю испытание.';
    const p=at(frame),body=at(robot),dir=flat(new V(0,0,1).applyQuaternion(q(frame.body.rotation()))).normalize();
    const delta=flat(p.clone().sub(body)),range=delta.length();
    const clear=(side,length)=>{
      const end=p.clone().addScaledVector(dir,side*length);
      return Math.max(Math.abs(end.x),Math.abs(end.z))<11.7&&
        !objects.some(o=>!own.has(o)&&across(p,end,at(o))<1.38+(o.type==='deck'?3:radius(o)));
    };
    // Стоя на платформе, всегда возвращается к её середине.
    const center=()=>{if(range>.13)move.copy(delta).normalize().multiplyScalar(Math.min(.45,range*.9))};
    if(phase==='settle'&&elapsed>.8){
      sign=[1,-1].find(s=>clear(s,1.3)&&across(p,p.clone().addScaledVector(dir,s*1.3),body)>2);
      if(!sign){sign=1;change('approach','Тесно для пробы. Осмотрел колёса, еду осторожно.')}
      else change('remote','Проверю тормоза с земли. Держись в стороне.');
    }else if(phase==='remote'){
      if(!clear(sign,.7)||range<1.85){stop();change('brake');return}
      throttle(sign*16);
      if(p.distanceTo(start)>.6){stop();change('brake')}
      else if(elapsed>3)return 'Колёса буксуют. Проверю покрытие позже.';
    }else if(phase==='brake'&&elapsed>.8){
      change('approach','Привод держит. Теперь прокачусь сам.');
    }else if(phase==='approach'){
      if(elapsed>35)return 'Не нашёл безопасного места для посадки.';
      // The short ends have room for a run-up. Avoid aiming at a tyre.
      if(range>1.95){
        const side=delta.dot(dir)>0?-1:1;
        const takeoff=p.clone().addScaledVector(dir,side*1.7);
        if(approach(takeoff,.55,dt))move.copy(delta).normalize().multiplyScalar(.32);
        // У машины идёт шагом: с разбега цепляется за край и падает.
        else if(range<3)move.multiplyScalar(range<2.7?(robot.balance.speed>.8?0:.4):.6);
      }
      else if(robot.balance.speed<.32&&robot.jump(delta.multiplyScalar(1/2.25),1.15)){
        attempts++;change('jump');
      }
    }else if(phase==='jump'&&elapsed>.5){
      if(robot.balance.contacts&&range>.1)move.copy(delta).normalize().multiplyScalar(Math.min(.4,range));
      if(elapsed<.83)return;
      if(robot.feet().y>p.y-.14&&range<.75&&robot.balance.contacts)change('ride','Я на борту! Держусь за центр.');
      else if(elapsed>1.7){
        if(attempts>=3)return 'Не удержался на платформе. Останавливаю моторы.';
        change('approach');
      }
    }else if(phase==='ride'){ // сначала поймать равновесие
      center();
      if(range>.72||robot.feet().y<p.y-.25)return again('Схожу с платформы. Торможу.');
      if(elapsed>.9&&range<.3){
        if(!tour){stop();change('park');return}
        last=p;yaw=undefined;drove=0;change('tour','Поехали! Сделаю круг по ангару.');
      }
    }else if(phase==='tour'){
      center();drove+=dt;
      const step=flat(p.clone().sub(last)).length();
      dist+=step;last=p;travel=dist;best=Math.max(best,flat(v(frame.body.linvel())).length());
      if(range>.78||robot.feet().y<p.y-.25)return dist>6?'Соскользнул на повороте. Торможу.':again('Соскользнул на повороте. Торможу.');
      const side=dir.clone().multiplyScalar(sign);
      if(back>0){ // упёрлась: назад с поворотом, потом новый маршрут
        back-=dt;steer(-sign*.9,backTurn,dt);
        if(back<=0){path=null;stuck=0;trim=0}
        return;
      }
      const wall=body=>Math.max(Math.abs(body.x),Math.abs(body.z))>11.55;
      const nose=p.clone().addScaledVector(side,1.1);
      stuck=step<.25*dt&&drove>1.5?stuck+dt:Math.max(0,stuck-dt*2);
      if(stuck>.7||wall(nose)&&side.dot(p)>0){
        if(++backs>7){stop();return change('park','Дальше тесно. Паркуюсь.')}
        back=1.5;backTurn=(Math.random()<.5?-1:1)*.8;stuck=0;
        if(backs===1||backs===4)say(['Стена. Сдам назад и развернусь.','Тупик. Задний ход!'][backs>1?1:0]);
        return;
      }
      while(path?.length&&flat(path[0].clone().sub(p)).length()<(path.length>1?1.1:1.5))path.shift();
      if(!path?.length){
        if(drove>length||!(path=route(p))){stop();return change('park')}
      }
      const d=flat(path[0].clone().sub(p));
      const angle=wrap(Math.atan2(d.x,d.z)-Math.atan2(side.x,side.z));
      const cruise=pace*Math.max(.28,1-Math.abs(angle)*.62)*(d.length()<2&&path.length>1?.8:1);
      // Пассажир ушёл от середины - ехать мягче.
      steer(sign*cruise*Math.max(.35,1.25-range*1.4),Math.max(-1.15,Math.min(1.15,angle*1.9)),dt);
    }else if(phase==='park'){
      center();
      if(elapsed>1.1){feel('ride');return 'Проехал '+travel.toFixed(0)+' м, разгонялся до '+best.toFixed(1).replace('.',',')+' м/с. Паркуюсь.'}
    }
  }
  return {tick,stop,frame,own,get phase(){return phase},get travel(){return travel},get turned(){return turned}};
}
