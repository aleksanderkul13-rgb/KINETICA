import {V,Q,v,q,parts,updateDrive} from './physics.js';
import {across} from './fieldwork.js';

// Тяжёлые детали и собранные машины. Робот берёт их целиком: сначала глушит моторы,
// ждёт, пока всё остановится, и только потом поднимает, толкает или бросает.
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const up=new V(0,1,0);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const s=size(o);return Math.hypot(s[0],s[2])*.5};
const titles={move:'Переставить',carry:'Переставить',throw:'Бросить',pulse:'Оттолкнуть',magnet:'Притянуть',calm:'Заглушить',park:'Убрать к стене'};
const heft=m=>m>900?['Больше тонны! Приводы на максимум.','Тонна с лишним. Поднимаю на палец от пола.']:
  m>400?['Тяжело. Включаю усилители.','Полтонны? Гидравлика ворчит, но держит.']:['Беру целиком, ничего не разбирая.','Подниму всё сразу.'];

export function assemblyOf(o,attached){
  const list=[o];
  for(const x of list)for(const l of attached(x))for(const y of [l.a,l.b])if(!list.includes(y))list.push(y);
  return list;
}
// Одинаковое ускорение для всех частей: соединения при этом не нагружаются.
export function hoist(group,shift,speed,dt,gravity){
  const total=group.reduce((n,o)=>n+o.body.mass(),0),mean=new V();
  for(const o of group)mean.addScaledVector(v(o.body.linvel()),o.body.mass()/total);
  const want=shift.clone().multiplyScalar(3.2).clampLength(0,speed).sub(mean).multiplyScalar(11);
  want.y+=gravity;
  const add=want.clampLength(0,gravity+16).multiplyScalar(dt);
  for(const o of group){
    o.body.applyImpulse(add.clone().multiplyScalar(o.body.mass()),true);
    o.body.setAngvel(v(o.body.angvel()).multiplyScalar(Math.exp(-dt*9)),true);
  }
  return shift.length()<.09&&mean.length()<.35;
}

export function createHeavy({robot,objects,attached,reserved,say,eyes,gravity,remember,walk,feel,flash,sound}){
  let run=null;
  const group=o=>assemblyOf(o,attached);
  const massOf=list=>list.reduce((n,o)=>n+o.mass,0);
  const centre=list=>{
    const m=massOf(list),p=new V();
    for(const o of list)p.addScaledVector(at(o),o.mass/m);
    return p;
  };
  const reachOf=(list,c)=>Math.max(...list.map(o=>flat(at(o).sub(c)).length()+wide(o)));
  const spinning=list=>list.some(o=>o.type==='motor'&&o.active&&Math.abs(o.rpm)>2&&attached(o).some(l=>l.drive===o));
  const restless=list=>Math.max(...list.map(o=>v(o.body.linvel()).length()+v(o.body.angvel()).length()*.25));
  const needs=o=>o.mass>120||attached(o).length>0;
  function begin(action,o){
    const list=group(o);
    if(list.some(x=>x.type==='deck'||x.type==='base'))return 'Это часть стенда. Не трогаю.';
    if(list.some(x=>x.fixed))return 'Прикручено к полу. Сначала сними крепление.';
    if(list.some(reserved))return 'Она у тебя. Отпусти, и возьмусь.';
    remember?.();
    run={action,o,list,mass:massOf(list),phase:'go',time:0,wait:0};
    return '';
  }
  function finish(text,ok=true){feel(ok?'done':'fail');const r=run;run=null;return {done:true,text,ok,o:r.o}}
  // Место рядом, куда машина встанет целиком и не заденет робота по дороге.
  function spot(c,r){
    const here=at(robot);let best,top=-Infinity;
    for(const range of run.action==='park'?[2.5,4,5.5,7]:[2.3,3.1,4])for(let k=0;k<12;k++){
      const p=c.clone().addScaledVector(new V(Math.sin(k*Math.PI/6),0,Math.cos(k*Math.PI/6)),range);
      if(Math.max(Math.abs(p.x),Math.abs(p.z))+r>13||Math.hypot(p.x,p.z)<3.3+r)continue;
      if(flat(p.clone().sub(here)).length()<r+1||across(c,p,here)<Math.min(r+.6,flat(c.clone().sub(here)).length()-.02))continue;
      const gap=Math.min(4,...objects.filter(o=>!run.list.includes(o)&&o.type!=='base'&&o.type!=='deck').map(o=>flat(at(o).sub(p)).length()-r-wide(o)));
      if(gap<.12)continue;
      // Лучше ближе к стене: там машина никому не мешает.
      const score=Math.min(gap,1.5)-range*.25+Math.max(Math.abs(p.x),Math.abs(p.z))*(run.action==='park'?.9:.12);
      if(score>top){top=score;best=p}
    }
    return best;
  }
  function tick(dt){
    const r=run,out={move:new V(),turn:undefined,attention:null,status:titles[r.action]+' · '+Math.round(r.mass)+' кг'};
    r.time+=dt;r.wait+=dt;
    r.list=r.list.filter(o=>objects.includes(o));
    if(!r.list.includes(r.o)||r.list.some(o=>o.fixed))return finish('Машину изменили. Останавливаюсь.',false);
    if(r.time>42)return finish('Долго вожусь. Оставлю пока так.',false);
    const c=centre(r.list),here=at(robot),d=flat(c.clone().sub(here)),range=d.length(),radius=reachOf(r.list,c);
    const face=()=>{out.turn=Math.atan2(d.x,d.z);out.attention={point:c.clone(),work:1}};
    const next=(phase,text)=>{r.phase=phase;r.wait=0;if(text)say(text)};
    r.list.forEach(o=>eyes.expectImpact(o,2.5));
    if(r.phase==='go'){
      if(spinning(r.list)&&range<5.2){next('switch',['Обороты бешеные. Сначала заглушу мотор.','Подожди крутиться. Выключаю.'][Math.floor(Math.random()*2)]);return out}
      const reach=r.action==='magnet'?Math.max(4.4,radius+3):Math.max(2.5,radius+1.35);
      if(range<reach||range<reach+1&&r.wait>9){next(r.action==='calm'?'calm':'steady');return out}
      out.status='Подхожу · '+Math.round(r.mass)+' кг';
      walk(c,reach-.1,dt,null,null);
      return out;
    }
    if(r.phase==='switch'){
      face();out.status='Глушу мотор';
      if(r.wait>.75){
        for(const o of r.list)if(o.type==='motor'&&o.active){o.active=false;attached(o).forEach(updateDrive);r.stopped=true}
        flash?.(c,0x36ffdc,.3);sound?.('latch',c);next(r.action==='calm'?'calm':'steady');
      }
      return out;
    }
    if(r.phase==='steady'||r.phase==='calm'){ // магнит гасит остатки движения
      face();out.status='Жду, пока остановится';
      for(const o of r.list){
        const w=v(o.body.angvel()),s=v(o.body.linvel()),k=1-Math.exp(-dt*3);
        o.body.setAngvel(w.multiplyScalar(1-k),true);
        o.body.setLinvel(new V(s.x*(1-k),s.y,s.z*(1-k)),true);
      }
      if(restless(r.list)>.3&&r.wait<5)return out;
      if(r.phase==='calm')return finish(r.stopped?'Заглушил. Теперь к ней можно подойти.':'Стоит спокойно.');
      if(range>Math.max(r.action==='magnet'?4.4:2.5,radius+1.35)+1.4){next('go');return out}
      const list=heft(r.mass);next('charge',list[Math.floor(Math.random()*list.length)]);
      return out;
    }
    if(r.phase==='charge'){
      face();out.status='Набираю мощность';
      if(r.wait>Math.min(1.7,.5+r.mass/900)){
        if(['move','carry','park'].includes(r.action)){
          r.home=c.clone();r.drop=spot(c,radius);
          if(!r.drop)return finish('Тесно. Некуда поставить.',false);
          r.high=r.mass>400?.14:.4;
          next('lift');
        }else if(r.action==='magnet'){ // ровная тяга к себе, остановка на расстоянии вытянутой руки
          r.from=c.clone();r.home=c.clone();next('pull');
        }else{
          // Одинаковая энергия: тяжёлое летит медленнее, но сдвигается обязательно.
          const energy={pulse:3400,throw:5200}[r.action],dir=d.clone().normalize();
          const speed=Math.min(9,Math.sqrt(2*energy/r.mass));
          dir.y=r.action==='throw'?.75:.16;dir.normalize();
          for(const o of r.list){
            eyes.expectImpact(o,6);o.body.applyImpulse(dir.clone().multiplyScalar(speed*o.body.mass()),true);
          }
          eyes.quietFor(1.6);flash?.(c,0xffaf39,.35);sound?.('pulse',c);
          r.from=c.clone();next('watch');
        }
      }
      return out;
    }
    if(r.phase==='pull'){
      face();out.status='Тяну к себе · '+Math.round(r.mass)+' кг';
      if(r.wait<.05)sound?.('magnet',c);
      const stop=here.clone().addScaledVector(d.clone().normalize(),radius+1.2).setY(r.home.y+.07);
      if(!hoist(r.list,stop.sub(c),Math.max(.8,2.4-r.mass/600),dt,gravity())&&r.wait<7)return out;
      for(const o of r.list){o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true)}
      const gone=flat(c.clone().sub(r.from)).length();
      return finish(gone>.3?'Подтянул '+Math.round(r.mass)+' кг на '+gone.toFixed(1).replace('.',',')+' м.':'Она и так рядом.',true);
    }
    if(r.phase==='watch'){
      face();out.attention.work=.3;out.status='Смотрю, далеко ли ушло';
      if(r.wait<1.6)return out;
      const gone=flat(c.clone().sub(r.from)).length();
      return finish(gone>.25?'Сдвинул '+Math.round(r.mass)+' кг на '+gone.toFixed(1).replace('.',',')+' м.':'Почти не поддалось. Нужен механизм посильнее.',gone>.25);
    }
    // Подъём, перенос и мягкая постановка.
    face();
    const speed=Math.max(.75,2.6-r.mass/520);
    const lift=r.home.y+r.high,goal=r.phase==='lift'?r.home.clone().setY(lift):r.phase==='shift'?r.drop.clone().setY(lift):r.drop.clone().setY(r.home.y+.015);
    if(range<radius+.75)out.move.copy(d).normalize().multiplyScalar(-.45);
    const there=hoist(r.list,goal.sub(c),r.phase==='set'?.5:speed,dt,gravity());
    if(there||r.wait>(r.phase==='shift'?9:3)){
      if(r.phase==='lift')next('shift');
      else if(r.phase==='shift')next('set');
      else{
        for(const o of r.list){o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true)}
        const ok=flat(c.clone().sub(r.drop)).length()<.7;
        return finish(ok?'Переставил '+Math.round(r.mass)+' кг одним куском.'+(r.stopped?' Мотор выключен.':''):'Задел что-то. Поставил, где получилось.',ok);
      }
    }
    return out;
  }
  // Ничья машина, которая носится по ангару сама по себе. Закреплённую не трогаем: она на своём месте.
  function wild(seenBy,mine){
    for(const o of seenBy){
      if(o.type!=='motor'&&o.type!=='wheel'||o.prototypePart||o.experiment||mine(o))continue;
      const list=group(o);
      if(list.some(x=>x.fixed||reserved(x)||mine(x)||x.type==='deck'||x.type==='base')||!spinning(list))continue;
      const s=list.reduce((n,x)=>Math.max(n,v(x.body.linvel()).length()),0);
      if(s>.45)return list.find(x=>x.type==='motor')||o;
    }
  }
  return {begin,tick,needs,wild,group,spinning,massOf,centre,cancel(){run=null},get active(){return run?.action},get run(){return run},
    owns:o=>!!run?.list.includes(o)};
}
