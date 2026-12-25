import {V,Q,v,q,parts,updateDrive} from './physics.js';
import {cartState} from './cart.js';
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
    if(!settings.create||!spawn||objects.length>=152||time<wait)return;
    wait=time+.55;
    const origin=near||at(robot),[w,h,d]=parts[type][1],r=Math.hypot(w,d)/2;
    for(let i=0;i<96;i++){
      const a=i*2.4,range=2.8+i*.1;
      const p=new V(origin.x+range*Math.sin(a),h*.5+.03,origin.z+range*Math.cos(a));
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>11||Math.hypot(p.x,p.z)<4.6)continue;
      if(flat(at(robot).sub(p)).length()<r+1.6)continue;
      if(objects.some(o=>flat(at(o).sub(p)).length()<radius(o)+r+.4))continue;
      remember();const item=spawn(type,p,new Q());
      say('Изготовил '+parts[type][0].toLowerCase()+'. Ставлю в работу.');
      return item;
    }
  };
}
export function testDrive({frame,objects,attached,robot,say}){
  let phase='settle',elapsed=0,start,sign=1,attempts=0,travel=0;
  const {stations}=cartState(frame,attached);
  const motors=stations.map(s=>s.motor);
  const own=new Set([frame,...motors,...stations.map(s=>s.wheel)]);
  function throttle(n){
    for(const m of motors)if(m&&objects.includes(m)){
      m.rpm=n;m.active=true;attached(m).forEach(updateDrive);
    }
  }
  function stop(){throttle(0)}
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
    if(phase==='settle'&&elapsed>1){
      sign=[1,-1].find(s=>clear(s,1.3)&&across(p,p.clone().addScaledVector(dir,s*1.3),body)>2);
      if(!sign)return 'Для пробного заезда нужен свободный проход.';
      change('remote','Проверю тормоза с земли. Держись в стороне.');
    }else if(phase==='remote'){
      if(!clear(sign,.7)||range<1.85)return 'На пути препятствие. Торможу.';
      throttle(sign*12);
      if(p.distanceTo(start)>.6){stop();change('brake')}
      else if(elapsed>3)return 'Колёса буксуют. Проверю покрытие позже.';
    }else if(phase==='brake'&&elapsed>.9){
      change('approach','Привод держит. Теперь прокачусь сам.');
    }else if(phase==='approach'){
      if(elapsed>35)return 'Не нашёл безопасного места для посадки.';
      // The short ends have room for a run-up. Avoid aiming at a tyre.
      if(range>2.05){
        const side=delta.dot(dir)>0?-1:1;
        const takeoff=p.clone().addScaledVector(dir,side*1.72);
        if(approach(takeoff,.55,dt))move.copy(delta).normalize().multiplyScalar(.32);
      }
      else if(robot.balance.speed<.32&&robot.jump(delta.multiplyScalar(1/2.06))){
        attempts++;change('jump');
      }
    }else if(phase==='jump'&&elapsed>.83){
      if(robot.feet().y>p.y-.14&&range<.75&&robot.balance.contacts)change('ride','Я на борту! Проверяю ход под нагрузкой.');
      else if(elapsed>1.7){
        if(attempts>=3)return 'Не удержался на платформе. Останавливаю моторы.';
        change('approach');
      }
    }else if(phase==='ride'){
      travel=p.distanceTo(start);
      if(range>.68||robot.feet().y<p.y-.2)return 'Схожу с платформы. Торможу.';
      if(!clear(sign,1.25)||travel>2.5||elapsed>7){
        stop();change('park');
      }else throttle(sign*Math.min(11,elapsed*6));
    }else if(phase==='park'&&elapsed>1.2)return 'Под нагрузкой пройдено '+travel.toFixed(1)+' м. Паркуюсь.';
  }
  return {tick,stop,frame,own,get phase(){return phase},get travel(){return travel}};
}
