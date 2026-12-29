import {V,v,fix} from './physics.js';
import {real} from './rigid.js';

const at=o=>v(o.body.translation());
const up=new V(0,1,0);
const onShip=s=>!s.ground||s.clamp;
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
export const rocketOf=b=>({
  body:b.slots.find(s=>s.clamp)?.o,
  fans:b.slots.filter(s=>s.type==='fan').map(s=>s.o),
  pad:b.slots.find(s=>s.type==='panel'&&s.ground)?.o,
  gyro:b.slots.find(s=>s.type==='gyro')?.o
});
export function validPilot(p){
  const range=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
  const vec=(a,k)=>Array.isArray(a)&&a.length===3&&a.every(x=>range(x,-k,k));
  return !!p&&vec(p.home,18)&&range(p.home[1],0,11)&&vec(p.speed,100)&&vec(p.spin,150)&&
    range(p.t,0,20)&&range(p.top,0,24)&&range(p.impact,0,100)&&typeof p.coast==='boolean';
}

// Владелец полёта — бортовой контроллер. Задача К-01 только даёт команду
// старта и может быть прервана, пока машина в воздухе.
export function flightController({space,objects,reserved,eyes,note}){
  let active=null;
  const live=o=>o&&objects.includes(o);
  const mute=f=>{for(const x of f.fans)if(live(x)){x.active=false;x.rpm=240}};
  const thrust=f=>420*f.fans.length;
  const gravity=()=>-space.gravity.y;
  function fault(f,starting=false){
    const {body,gyro,fans,b}=f;
    if(!live(body))return 'потерян корпус';
    const hull=real(body.body);
    if(!live(gyro)||!gyro.active||real(gyro.body)!==hull)return 'нет связи с гироскопом';
    if(fans.length<2||new Set(fans).size!==fans.length||fans.some(x=>!live(x)||x.type!=='fan'||real(x.body)!==hull))
      return 'двигатель отсоединён';
    if(b.slots.some(s=>onShip(s)&&(!live(s.o)||real(s.o.body)!==hull)))return 'нарушена целостность корпуса';
    if(b.slots.some(s=>onShip(s)&&reserved(s.o)))return 'ручной захват';
    if(!starting&&!hull.isDynamic())return 'корпус зафиксирован';
    if(!starting&&!f.coast&&fans.some(x=>!x.active||x.rpm<=0))return 'двигатель остановлен вручную';
    if(gravity()<.2)return 'нужна направленная вниз гравитация';
    const need=gravity()*hull.mass()*1.025;
    if(!f.coast&&thrust(f)<need)return 'недостаточно тяги для этой гравитации. При массе '+Math.round(hull.mass())+
      ' кг доступно '+thrust(f)+' Н, с запасом не хватает '+Math.ceil(need-thrust(f))+' Н';
    return '';
  }
  function finish(f,reason=''){
    const {b,body,top,home,pad}=f;
    mute(f);active=null;b.flying=false;
    // Отделившийся привод не должен снова включиться от кнопки или
    // при знакомстве К-01 с механизмом, даже когда его уже списали со стройки.
    if(reason)for(const fan of f.fans)if(live(fan)&&fan.type==='fan'&&
      (!live(body)||real(fan.body)!==real(body.body)))fan.cutout=true;
    const c=live(body)?at(body):home;
    const drift=distance(home,c),onPad=live(pad)&&distance(c,at(pad))<.45&&Math.abs(c.y-home.y)<.085;
    const tilt=live(body)?up.clone().applyQuaternion(body.body.rotation()).angleTo(up):Math.PI;
    const crash=!!reason||tilt>.16||f.impact>2.6;
    const height=top.toFixed(1).replace('.',',');
    let text;
    if(reason||top<.45){
      text=(top<.45?'Пуск отменён':'Аварийное отключение')+' — '+(reason||'нет отрыва от стола')+'.';
    }else{
      b.best=Math.max(b.best||0,top);b.flights=(b.flights||0)+1;
      text='Полёт № '+b.flights+' · '+height+' м. '+(crash?'Жёсткая посадка.':onPad?'Посадка на стол.':'Посадка вне стола.');
    }
    if(reason)b.restartHold=reason==='двигатель остановлен вручную'||reason==='ручной захват'||reason.includes('гравитаци');
    note(text);
    for(const s of b.slots)if(onShip(s))delete s.landed;
    return b.flight={text,top,drift,tilt,impact:f.impact,crash,reason,onPad,ok:!crash&&onPad&&top>=.45};
  }
  function safety(){
    if(!active)return;
    const reason=fault(active);
    if(reason)finish(active,reason);
  }
  function touching(f){
    let hit=false;
    const hull=real(f.body.body);
    for(const o of [f.body,...f.fans])space.contactPairsWith(o.collider,c=>{
      if(c.parent()===hull||c.isSensor()||c.translation().y>at(f.body).y)return;
      space.contactPair(o.collider,c,m=>{
        for(let i=0;i<m.numContacts();i++)if(m.contactDist(i)<.008)hit=true;
      });
    });
    return hit;
  }
  function step(dt){
    safety();
    const f=active;if(!f)return;
    const {body,fans,home}=f,hull=real(body.body);
    const c=at(body),vel=v(body.body.linvel()),spin=v(body.body.angvel());
    const lean=up.clone().applyQuaternion(body.body.rotation()).y;
    f.t+=dt;f.top=Math.max(f.top,c.y-home.y);
    if(lean<.55)return finish(f,'предельный наклон');
    if(f.t>14)return finish(f,'посадка не подтверждена');
    if(f.t>2.5&&f.top<.45)return finish(f,'нет отрыва от стола');
    if(f.t>4.5&&(c.y<home.y+.07||f.t>11||touching(f)))f.coast=true;
    if(f.coast){
      mute(f);
      const contact=touching(f);
      if(contact)f.impact=Math.max(f.impact,-(f.lastY||0));
      f.lastY=vel.y;
      f.stable=contact&&vel.length()<.24&&spin.length()<.24?(f.stable||0)+dt:0;
      if(f.stable>=.3)finish(f);
      return;
    }
    f.lastY=vel.y;
    const hover=hull.mass()*gravity()/thrust(f)*240;
    const want=f.t<4.2?5:Math.max(home.y-.3,5-(f.t-4.2)*.95);
    const rpm=Math.max(0,Math.min(240,hover+(want-c.y)*42-vel.y*34));
    const drift=new V((home.x-c.x)*.25-vel.x*.9,0,(home.z-c.z)*.25-vel.z*.9).clampLength(0,1);
    for(const x of fans){
      const offset=at(x).sub(c),sway=spin.clone().cross(offset).y*60;
      const extra=(c.y>home.y+.3?-offset.setY(0).normalize().dot(drift)*20:0)-sway;
      x.rpm=Math.max(1,Math.min(240,rpm+extra));x.active=true;
      eyes.expectImpact(x,3);x.body.wakeUp();
    }
  }
  function launch(b){
    if(active)return false;
    delete b.restartHold;
    const ship=rocketOf(b),{body,pad}=ship;
    const home=live(body)?at(body):b.at.clone();
    const f={b,...ship,home,t:0,top:0,impact:0,coast:false};
    const reason=fault(f,true);
    if(reason||!live(pad)||distance(home,at(pad))>.28||Math.abs(home.y-at(pad).y-.568)>.08){
      finish(f,reason||'проверь стартовый стол');return false;
    }
    fix(body,false);
    active=f;b.flying=true;b.flight=null;
    for(const x of f.fans){delete x.cutout;x.active=true;x.rpm=240}
    step(0);return !!active;
  }
  function save(b){
    const f=active;
    if(!f||f.b!==b||!live(f.body))return;
    const hull=real(f.body.body);
    return {t:f.t,top:f.top,home:f.home.toArray(),coast:f.coast,impact:f.impact,
      speed:v(hull.linvel()).toArray(),spin:v(hull.angvel()).toArray()};
  }
  function load(b,p){
    const ship=rocketOf(b),{body,pad,fans}=ship;
    if(!p&&!fans.some(x=>live(x)&&x.active))return;
    const c=live(body)?at(body):b.at.clone();
    const home=p?new V(...p.home):live(pad)?at(pad).add(new V(0,.568,0)):c.clone();
    // Старые чертежи не хранили фазу. Если ещё есть машина над
    // столом, только сажаем её. Из неподтверждённого старта удачу не создаём.
    const f={b,...ship,home,t:p?.t??8.7,top:p?.top??0,impact:p?.impact??0,coast:p?.coast??false};
    const reason=fault(f);
    if(reason||!p&&(!live(pad)||c.y<home.y+.2||distance(c,home)>2)){
      finish(f,reason||'старый чертёж без автопилота');return;
    }
    if(p){
      const hull=real(body.body);
      hull.setLinvel(new V(...p.speed),true);hull.setAngvel(new V(...p.spin),true);
    }
    active=f;b.flying=true;step(0);
  }
  return {launch,step,save,load,safety,reset(){if(active){mute(active);active.b.flying=false;active=null}}};
}
