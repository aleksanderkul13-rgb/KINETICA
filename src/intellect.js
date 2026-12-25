import {Vector3 as V,Quaternion as Q,MathUtils} from 'three';
import {parts,v,q,shaftSpeed} from './physics.js';
import {designStop} from './chock.js';
import {safeDrop,supply,testDrive,across} from './fieldwork.js';
import {assembly,cartState} from './cart.js';
import {senses} from './perception.js';
import {paints,tools} from './equipment.js';
import {survey,sensor,visible} from './navigation.js';
import {throwSpeed} from './aim.js';

export const styles={
  survey:['Разведчик','ocean','magnet'],
  forge:['Инженер','sun','magnet'],
  test:['Испытатель','red','pulse'],
  salvage:['Разборщик','iris','cutter']
};
export const jobs={scan:'Изучить',paint:'Покрасить',move:'Перенести',throw:'Бросить',break:'Разобрать',pulse:'Оттолкнуть',magnet:'Притянуть'};
const recipes={
  tower:['crate','crate','башню', [0,.91,0],'Сварил два груза в башню.'],
  axle:['motor','wheel','привод', [.49,0,0],'Колесо на валу. Мотор можно включать.'],
  stabilizer:['panel','gyro','гироплатформу', [0,.4,0],'Гироскоп приварен. Попробуй наклонить плиту!']
};
const taskNames={...jobs,carry:'Несу деталь',tower:'Сборка башни',axle:'Монтаж колеса',stabilizer:'Монтаж гироскопа',walk:'Обход'};
const defaults={on:false,create:true,regen:false,talk:true,style:'auto',color:'auto',tool:'auto'};
const keyIn=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
export function validMind(m){
  return m===undefined||m&&(m.create===undefined||typeof m.create==='boolean')&&['on','regen','talk'].every(k=>typeof m[k]==='boolean')&&
    [['style',styles],['color',paints],['tool',tools]].every(([k,list])=>m[k]==='auto'||keyIn(list,m[k]));
}
const pos=o=>v(o.body.translation());
const flat=d=>d.setY(0);
const {clamp}=MathUtils;
const walkSpeed={survey:.87,forge:.68,test:.94,salvage:.76};
const colors=Object.keys(paints).slice(1);
const name=o=>parts[o.type]?.[0]||'Профиль';
const scanLines=['Проверяю, что здесь можно собрать.','Взвешиваю детали. Лишних болтов пока не обнаружено.','Осмотрю площадку с другой стороны.'];
const noticeLines=['Новинка! Подойду поближе.','Вижу пополнение. Проверю свойства.','Такого здесь ещё не было. Изучу.'];
const evadeLines=['Слишком быстро! Ухожу с линии.','Вижу траекторию. Шаг вбок!','Доставка без предупреждения!'];
const noises=['За спиной что-то грохнуло. Повернусь, пока есть чем.','Стук по металлу. Проверю, чей болт улетел.','Так звучит внеплановая разборка. Где источник?','Это был удар. Надеюсь, по расписанию.'];
const muffled=['Глухой стук за преградой. Посмотрю с края.','Слышу удар, но отсюда ничего не видно.','Что-то гремит за стеной. Проверю обход.','Любопытно. Звук есть, а виновника не видно.'];
const searching=['Здесь точно что-то было. Проверю за углом.','Иду по памяти. Могло укатиться.','Метка устарела. Осмотрюсь ещё раз.'];
const danger=['Курс на столкновение. Пропущу.','Встречный груз! У меня нет бампера.','Похоже, наши маршруты пересекутся.','Минуточку. Сначала пропущу тяжёлую артиллерию.'];
const probes=['Чуть подтолкну. Узнаю, с чем имею дело.','Проверю, поддаётся ли деталь. Без размаха.','Дам короткий импульс. Лови, наука!','Осторожно проверю ход. Пол не поцарапаю.'];
const lost=['Никого. Либо ушло, либо хорошо прячется.','Здесь уже пусто. Обновляю карту.','След обрывается. Перехожу к осмотру.'];
const point=(x,y,z)=>new V(x,y,z);

// A bounded servo moves real dynamic bodies. Obstacles can interrupt the lift.
// Orient the mating faces before engaging the ordinary sandbox joint.
function tractor(o,target,rotation,dt,gravity){
  const b=o.body,error=target.clone().sub(b.translation());
  const dv=error.clone().multiplyScalar(5).clampLength(0,4.6).sub(b.linvel()).multiplyScalar(14);
  dv.y+=gravity;
  b.applyImpulse(dv.clampLength(0,Math.min(62,5600/o.mass)).multiplyScalar(dt*b.mass()),true);
  const delta=rotation.clone().multiply(q(b.rotation()).invert()).normalize();
  const axis=point(delta.x,delta.y,delta.z).multiplyScalar(Math.sign(delta.w)*12);
  b.setAngvel(v(b.angvel()).lerp(axis,Math.min(1,dt*13)).clampLength(0,5),true);
  return error.length()<.083&&Math.abs(delta.w)>.998&&v(b.linvel()).length()<.7;
}

// Сколько стоит каждое дело.
export const baseWorth={forge:60,survey:45,test:28,move:22,salvage:20,paint:18,patrol:12};
// Что любит каждый характер. Чего нет в списке, то умножаем на 1.
const taste={
  auto:{},
  survey:{survey:1.6,patrol:1.5,salvage:.5},
  forge:{forge:1.7,move:1.3,salvage:.4},
  test:{test:2,paint:.6},
  salvage:{salvage:2.2,forge:.6}
};
const deeds={forge:'Собрать',survey:'Изучить',test:'Испытать',move:'Перенести',
  salvage:'Разобрать',paint:'Покрасить',patrol:'Обойти'};

export function createMind({spawn,drop,detach,robot,objects,links,attached,connect,remember,split,paint,kit,gravity,ground,lab,voice,memory,worth=baseWorth}){
  const settings={...defaults},move=new V(),log=[],seen=new Map(),ignored=new Map();
  const eyes=senses(robot,objects,gravity);
  let listen,alarm=0,look=0;
  let time=0,job,style='survey',skin,tool,idle=0,cycle=0,request='',needed='',pending=null,patrol=0;
  let previous={},regen=0,damage=null,cool=0,spokenUntil=0,status='Ожидание',line='',serial=0;
  let turn,attention,scans=0,builds=0,focus=null,askedAt=-100,held=false,assigned=false;
  const nagged=new Map(); // какую деталь и когда уже просил
  let carried=null,carryAt=0; // что несу и когда можно нести снова
  const valid=o=>!!o&&objects.includes(o)&&o.type!=='deck'&&o.type!=='base';
  const tested=new Set(),attempts=new Map();
  let verify=null,catchLoad=null,brakeCheck=0,braked=new WeakSet();
  let deferred=null,player=null,ride=null,makePart,projectAt=0,rideDistance=0;
  const reserved=o=>!!player&&!!o&&(o===player||attached(o).some(l=>l.a===player||l.b===player));
  const make=(type,near)=>makePart(type,time,near);
  const free=o=>valid(o)&&!reserved(o)&&!o.fixed&&!attached(o).length;
  // Эти детали нужны для сборок. Их не бросаем, не режем и не подвешиваем.
  const useful=new Set(['motor','wheel','gyro','panel']);
  const spare=o=>!useful.has(o.type);
  function fit(){
    const current=styles[style];
    const styled=settings.on||settings.style!=='auto';
    skin=settings.color==='auto'?(styled?current[1]:'factory'):settings.color;
    tool=settings.tool==='auto'?(styled?current[2]:'bare'):settings.tool;
    kit.fit(skin,tool);
  }
  function say(message,seconds=3){
    if(Array.isArray(message))message=message[(serial++)%message.length];
    if(message===line&&time<spokenUntil)return;
    line=message;spokenUntil=time+seconds;
    log.unshift(message);if(log.length>24)log.pop();
    if(settings.talk)voice?.speak(message);
  }
  let cart=null;
  function stop(){
    if(ride){ride.stop();ride=null}
    if(cart){const old=cart;cart=null;old.stop()}
    doing='';job=null;move.setScalar(0);attention=null;turn=undefined;
  }
  function configure(change){
    Object.assign(settings,change);
    if(change.create===false&&lab?.active)lab.cancel();
    if(!settings.talk||!settings.on)voice?.stop();
    if(!settings.on)verify=null;
    if('on' in change||'style' in change){
      lab?.cancel();
      stop();request=needed='';assigned=false;pending=null;idle=.2;listen=null;
      style=settings.style==='auto'?'survey':settings.style;
      if(settings.on){voice?.play('boot',.6);say('Системы готовы. Начинаю обход ангара.')}
      else line='';
    }
    fit();
  }
  function reset(saved){
    lab?.reset();voice?.stop();
    verify=null;catchLoad=null;brakeCheck=0;braked=new WeakSet();deferred=null;tested.clear();attempts.clear();player=null;projectAt=0;rideDistance=0;
    makePart=supply({objects,robot,settings,spawn,remember,say});
    evade=null;stop();eyes.reset();listen=null;alarm=look=0;seen.clear();ignored.clear();log.length=0;previous={};focus=damage=null;
    time=cycle=patrol=cool=regen=scans=builds=serial=carryAt=0;nagged.clear();lastDone.clear();thoughts=[];askedAt=-100;held=false;
    configure({...defaults,...saved});status='Ожидание';
  }
  function changeStyle(next){
    const target=settings.style==='auto'?next:settings.style;
    if(target!==style){style=target;fit()}
  }
  function begin(action,o,base=null){
    changeStyle(recipes[action]?'forge':action==='break'?'salvage':
      ['throw','pulse'].includes(action)?'test':'survey');
    job={action,o,base,age:0,work:0,stage:0,wait:0,plans:0};
    status=taskNames[action];
  }
  function end(msg,delay=2.2,ok=true){
    if(doing&&msg)memory?.note(doing,ok);
    if(msg)say(msg);
    if(job?.o){
      const n=1+(attempts.get(job.o)||0);attempts.set(job.o,n);
      ignored.set(job.o,Math.max(time+Math.min(90,10*n),ignored.get(job.o)||0));
    }
    stop();idle=delay;status='Наблюдаю';
  }
  function notice(o){
    if(!settings.on||!valid(o))return;
    if(cart||ride||lab?.active)return;
    if(job?.ordered||assigned&&job?.base){
      job.nextCheck=0;
      seen.delete(o);ignored.delete(o);
      return;
    }
    eyes.hear(pos(o),18,'place',o);
    if(!eyes.inView.has(o))return;
    if(!job?.started||job.action==='scan')stop();
    if(o.type===needed)needed='';
    pending=o;idle=.12;seen.delete(o);ignored.delete(o);
    say(name(o)+'! '+noticeLines[serial++%noticeLines.length]);
  }
  function forget(o){
    tested.delete(o);attempts.delete(o);eyes.forget(o);
    if(job?.o===o||job?.base===o)stop();
    if(focus===o)focus=null;
    if(pending===o)pending=null;
    seen.delete(o);ignored.delete(o);
  }
  function order(action,o){
    lab?.cancel();
    if(!settings.on)configure({on:true});
    verify=null;stop();pending=null;request=needed='';idle=0;
    assigned=!!recipes[action];
    if(action==='rideTest'){
      const ready=objects.find(o=>o.type==='panel'&&!o.fixed&&cartState(o,attached).state.wheels===4);
      if(ready){board(ready);return}
      say('Сначала нужна тележка. Соберу её и проверю на ходу.');action='cart';
    }
    if(action==='cart'||action==='stack'){
      thoughts=[];
      cart=assembly({robot,detach,make,allowed:()=>settings.create,reserved,tower:action==='stack',gravity,objects,links,attached,connect,spawn,drop,remember,say});
      changeStyle('forge');return;
    }
    if(assigned){request=action;askedAt=-100}
    else if(valid(o)){begin(action,o);job.ordered=true;say('Принял. Задача — '+jobs[action].toLowerCase()+'.')}
  }
  function board(frame){
    tested.add(frame);projectAt=time+90;rideDistance=0;
    ride=testDrive({frame,objects,attached,robot,say});
    job={action:'ride',ordered:true,plans:0,wait:0};
    thoughts=[];
  }
  function throwTo(o,x,z){
    order('throw',o);
    if(job)job.target=point(x,.46,z);
  }
  function recipe(id,asked){
    const [a,b,title]=recipes[id];
    const known=o=>assigned||eyes.memory.has(o)||seen.has(o);
    const anchors=objects.filter(o=>known(o)&&!reserved(o)&&!o.prototypePart&&o.type===a&&!attached(o).length);
    const pieces=objects.filter(o=>known(o)&&o.type===b&&free(o)&&o.mass<=120);
    let anchor=anchors[0],piece,best=Infinity;
    for(const base of anchors){
      const start=pos(base);
      for(const part of pieces){
        if(part===base)continue;
        const to=pos(part),gap=start.distanceTo(to);
        const cost=gap+Math.max(0,start.y-to.y)+(gap>7.7?100:0);
        if(cost<best){best=cost;anchor=base;piece=part}
      }
    }
    if(anchor&&piece&&pos(piece).distanceTo(pos(anchor))<7.7){
      begin(id,piece,anchor);
      needed='';if(!assigned)request='';
      say('Соберу '+title+'. Сначала совмещу детали.');return true;
    }
    // Обе детали есть, но лежат далеко. Принесу сам.
    if(anchor&&piece&&(assigned||time>carryAt)){
      if(!assigned){request=id;carryAt=time+45}
      begin('carry',piece);job.ordered=true;job.to=anchor;
      say('Далеко лежит. Принесу деталь сам.');return true;
    }
    if(!asked)return false;
    const missing=!anchor?a:b;
    if(assigned&&!(anchor&&piece)&&!objects.some(o=>o.type===missing&&reserved(o))&&make(missing,anchor&&pos(anchor))){
      idle=.65;return true;
    }
    if(!assigned){
      if(time-(nagged.get(missing)??-99)<60){request='';return false}
      nagged.set(missing,time);
    }
    needed=anchor&&piece?'':missing;
    const msg=anchor&&piece?'Положи детали ближе друг к другу.':'Хочу собрать '+title+'. Нужна свободная деталь «'+parts[missing][0]+'».';
    if(time-askedAt>10){
      say(msg,5);askedAt=time;status='Жду деталь';idle=3.5;return true;
    }
    return false;
  }
  // Очки = ценность * характер - путь - скука. Побеждает самое большое число.
  const lastDone=new Map();let thoughts=[],doing='';
  function weigh(ranked){
    const near=test=>ranked.find(row=>test(row.o))?.cost;
    const loose=o=>free(o)&&spare(o)&&o.mass<=120;
    const known=o=>free(o)&&!o.prototypePart&&(eyes.memory.has(o)||seen.has(o));
    const count=type=>objects.filter(o=>o.type===type&&known(o)).length;
    const ready=Object.values(recipes).some(([a,b])=>
      a===b?count(a)>1:count(a)&&count(b));
    // Сколько идти до дела. undefined значит, что сейчас его сделать нельзя.
    const way={
      forge:ready?0:undefined,
      survey:near(o=>!seen.has(o)),
      test:near(o=>loose(o)&&!tested.has(o)),
      move:near(o=>loose(o)&&across(pos(robot),point(0,0,0),pos(o))<.8),
      salvage:near(o=>!o.fragment&&loose(o)),
      paint:undefined,
      patrol:0
    };
    const love=taste[settings.style]||{};
    return Object.keys(worth).filter(id=>way[id]!==undefined).map(id=>{
      const ago=time-(lastDone.get(id)??-999);
      const bored=45*Math.exp(-ago/30); // только что делал: минус 45
      const score=worth[id]*(love[id]??1)-2*way[id]-bored+
        30*((memory?.trust(id)??.5)-.5);
      return {id,title:deeds[id],score:Math.round(score)};
    }).sort((a,b)=>b.score-a.score);
  }
  function plan(){
    // Catch a newly supplied wheel before it rolls off a tilted workbench.
    if(request&&recipe(request,false)){pending=null;return}
    if(!assigned&&deferred&&time>deferred.after){
      const {o,action,base}=deferred;deferred=null;
      if(valid(o)&&!reserved(o)&&(!base||valid(base)&&free(base))&&
          survey(objects,pos(robot)).route(pos(o),2.45,o,base)){
        begin(action,o,base);say('Путь открылся. Возвращаюсь к делу.');return;
      }
    }
    if(valid(pending)&&!reserved(pending)){begin('scan',pending);pending=null;return}
    if(request&&recipe(request,true))return;
    const available=objects.filter(o=>!reserved(o)&&eyes.inView.has(o)&&!o.prototypePart&&!(ignored.get(o)>time));
    const here=pos(robot);
    const map=survey(objects,here),eye=sensor(robot);
    const ranked=available.map(o=>{
      const goal=pos(o),inView=map.sight(eye,o),gap=flat(goal.clone().sub(here)).length();
      const cost=inView&&gap<2.45?0:map.route(goal,2.45,o)?.length;
      return {o,cost:cost===undefined?Infinity:cost+(inView?0:2)+gap*.08};
    }).filter(row=>Number.isFinite(row.cost)).sort((a,b)=>a.cost-b.cost);
    const candidates=ranked.map(row=>row.o);
    const unknown=candidates.find(o=>!seen.has(o));
    // Keep an explicit order while scouting. Never recycle its parts or
    // replace it with a different blueprint when the player takes a while.
    if(assigned){
      if(unknown){begin('scan',unknown);return}
      status='Жду деталь';idle=.55;return;
    }
    const auto=settings.style==='auto';
    if(auto&&time>projectAt&&spawn&&!request){
      const frames=objects.filter(o=>o.type==='panel'&&!o.fixed&&!reserved(o));
      const vehicles=frames.filter(o=>cartState(o,attached).state.wheels===4);
      const ready=vehicles.find(o=>!tested.has(o)&&eyes.memory.has(o));
      const count=type=>objects.filter(o=>o.type===type&&free(o)).length;
      const reusable=links.filter(l=>l.kind==='hinge'&&l.drive&&[l.a,l.b].every(o=>!o.fixed&&!reserved(o)&&attached(o).length===1)).length;
      const complete=count('panel')&&count('wheel')+reusable>=4&&count('motor')+reusable>=4;
      const far=objects.some(o=>eyes.memory.has(o)&&pos(o).distanceTo(here)>5);
      const explore=settings.create&&time>18&&(!objects.some(o=>o.type==='motor')||count('motor')+reusable>=2)&&
        (far||scans>=2||!available.length);
      if(ready){board(ready);say('Нашёл готовую машину. Проверю, выдержит ли она мой вес.');return}
      if(!vehicles.length&&(complete||explore)&&objects.length<152){
        projectAt=time+90;
        order('cart');
        say(far?'До дальних деталей пешком долго. Нужен транспорт.':'Проверю, смогу ли объехать мастерскую на колёсах.');
        return;
      }
    }
    if(settings.create&&(auto&&scans>0||style==='forge'&&builds>0)&&!request&&lab?.auto(say,[...eyes.inView].filter(o=>!reserved(o)&&seen.has(o)&&spare(o)))){
      changeStyle('forge');return;
    }
    thoughts=weigh(ranked);
    const mode=auto&&!scans?'survey':thoughts[0].id;
    lastDone.set(mode,time);
    doing=mode;
    if(mode==='move'){
      const piece=candidates.find(o=>free(o)&&spare(o)&&o.mass<=120&&across(here,point(0,0,0),pos(o))<.8);
      if(piece){begin('move',piece);job.reason='Освобождаю проход к центру';return}
    }
    if(mode==='forge'){
      if(recipe('axle',false)||recipe('stabilizer',false)||recipe('tower',false))return;
      request=available.some(o=>o.type==='panel'||o.type==='gyro')?'stabilizer':'axle';
      if(recipe(request,true))return;
    }
    if(mode==='salvage'){
      const target=candidates.find(o=>!o.fragment&&spare(o)&&!attached(o).length);
      if(target){begin('break',target);say('Разберу узел и проверю крепления.');return}
    }
    if(mode==='test'){
      const target=candidates.filter(o=>free(o)&&spare(o)&&o.mass<=120&&!tested.has(o))
        .sort((a,b)=>b.collider.restitution()-a.collider.restitution())[0];
      if(target){
        const bounce=target.collider.restitution()>.2;
        begin(bounce?'pulse':'throw',target);
        job.reason='Доступная цель';
        say(bounce?'Упругое покрытие! Проверю отскок импульсом.':'Выбрал доступный груз. Проверю дальность броска.');return;
      }
    }
    if(mode!=='patrol'&&unknown){begin('scan',unknown);job.reason='Ближайший подход';say(scanLines);return}
    if(mode!=='patrol'&&scans&&candidates.length&&patrol++%3!==0){
      const o=candidates.find(o=>free(o)&&spare(o)&&!seen.has(o));
      if(o){begin('scan',o);return}
    }
    const remembered=[...eyes.memory].find(([o,m])=>!seen.has(o)&&!eyes.inView.has(o)&&!o.prototypePart&&eyes.time-m.time<12);
    if(remembered){
      begin('walk',null);job.waypoint=remembered[1].center.clone();job.search=remembered[0];
      say(searching);return;
    }
    if(!available.length&&look<3){
      look++;begin('walk',null);job.sweep=robot.yaw+1.6;return;
    }
    look=0;begin('walk',null);
    const a=++patrol*2.4;
    job.waypoint=point(6*Math.cos(a),0,6*Math.sin(a));
    say(scanLines);
  }
  function canSee(j){
    if(!j.o)return true;
    const eye=sensor(robot);
    return visible(objects,eye,j.o,j.base)&&(!j.base||visible(objects,eye,j.base,j.o));
  }
  function approach(goal,distance,dt){
    const j=job,origin=pos(robot),delta=flat(goal.clone().sub(origin)),range=delta.length();
    if(settings.create&&j.ordered&&spawn&&goal.y>1&&Math.hypot(goal.x,goal.z)<2.8&&
       objects.some(o=>o.type==='deck')&&Math.hypot(origin.x,origin.z)>7.1&&
       !j.stairs&&!objects.some(o=>o.data?.step)&&objects.length<=144){
      const dir=flat(origin.clone()).normalize();
      const sites=Array.from({length:8},(_,i)=>dir.clone().multiplyScalar(6.75-.5*i).setY(.05+i*.1));
      if(sites.every(p=>objects.every(o=>o.type==='deck'||pos(o).distanceTo(p)>1.3))){
        remember();say('На стенд не запрыгнуть. Соберу лестницу.');
        j.stairs={sites,dir,rot:new Q().setFromAxisAngle(point(0,1,0),Math.atan2(dir.x,dir.z)),next:time};
      }
    }
    if(j.stairs?.sites.length&&(!settings.create||objects.length>=152)){
      status='Не хватает ступеней';return false;
    }
    if(j.stairs?.sites.length){
      if(time>=j.stairs.next){
        const p=j.stairs.sites.shift(),h=p.y;
        // A bevel on the leading edge prevents a swinging toe from catching a vertical riser.
        const data={step:true,depth:1,points:[[-.25,-h],[.25,-h],...h>.06?[[.25,h-.1]]:[],[-.05,h],[-.25,h]]};
        spawn('custom',p,j.stairs.rot.clone().multiply(new Q().setFromAxisAngle(point(0,1,0),-Math.PI/2)),{data,fixed:true,paint:'sun'});
        j.stairs.next=time+.25;
      }
      status='Ставлю ступени';return false;
    }
    if(j.clearing){
      const c=j.clearing;
      if(!free(c.o)||time>c.until){j.clearing=null;j.nextCheck=0;return false}
      attention={point:pos(c.o),work:1};status='Освобождаю проход';
      if(tractor(c.o,c.target,c.rot,dt,gravity())){
        eyes.expectImpact(c.o,1.5);j.clearing=null;j.nextCheck=0;j.stalls=0;
        say('Проход шире. Пересчитаю путь.');
      }
      return false;
    }
    if(j.stairs&&!j.stairs.crossed){
      const along=origin.dot(j.stairs.dir);
      if(along>2.42&&objects.filter(o=>o.fixed&&o.data?.step).length===8){
        const next=j.stairs.dir.clone().multiplyScalar(along-1.25);
        move.copy(next).sub(origin).setY(0).normalize();
        turn=Math.atan2(move.x,move.z);
        move.multiplyScalar(.5*clamp((Math.cos(turn-robot.yaw)-.5)*2,0,1));
        status='Иду по центру ступеней';return false;
      }
      j.stairs.crossed=true;
    }
    const open=canSee(j);
    if(range<distance&&open){
      if(range>.2)turn=Math.atan2(delta.x,delta.z);
      j.path=null;j.blocked=false;return true;
    }
    const gap=p=>Math.hypot(p.x-origin.x,p.z-origin.z);
    while(j.path?.length&&gap(j.path[0])<.24){
      j.path.shift();j.best=Infinity;j.wait=0;
    }
    if(!j.nextCheck||time>=j.nextCheck||j.path&&!j.path.length){
      const map=survey(carried?objects.filter(o=>o!==carried&&o!==job.to):objects,origin);
      const stale=!j.path?.length||j.wait>1.45||flat(goal.clone().sub(j.goal)).length()>.42||
        j.path.some((p,i)=>!map.clear(i?j.path[i-1]:origin,p));
      if(stale){
        const route=map.route(goal,distance,j.o,j.base);
        j.plans++;j.goal=goal.clone();j.best=Infinity;
        j.stalls=j.wait>1.45?(j.stalls||0)+1:0;j.wait=0;
        j.path=route?.points;
        if(!route||j.stalls>=2){
          j.blockedAt??=time;
          if(time-j.blockedAt>.5&&j.o&&!j.held&&!j.lift&&time>=(j.retryAt||0)){
            j.retryAt=time+3;
            // Prove that removing a specific obstruction opens a route before moving it.
            const candidates=objects.filter(o=>free(o)&&o!==j.o&&o!==j.base&&o.mass<=120&&
              pos(o).distanceTo(origin)<4.2&&visible(objects,sensor(robot),o)).sort((a,b)=>gap(pos(a))-gap(pos(b)));
            for(const o of candidates.slice(0,4)){
              const trial=survey(objects.filter(x=>x!==o),origin).route(goal,distance,j.o,j.base);
              if(!trial)continue;
              const from=pos(o),side=point(-delta.z,0,delta.x).normalize().multiplyScalar(2.2);
              const target=safeDrop(robot,o,from,from.clone().add(side).add(point(0,.35,0)),objects);
              if(!target||across(origin,trial.points[0],target)<1.15)continue;
              remember();j.clearing={o,target,rot:q(o.body.rotation()),until:time+3};
              say('Если сдвину '+name(o).toLowerCase()+', смогу пройти.');return false;
            }
          }
          if(!j.ordered&&!assigned&&time-j.blockedAt>5){
            if(j.o)deferred={o:j.o,action:j.action,base:j.base,after:time+8};
            return end('Проверю другой подход и вернусь.',2.2,false);
          }
          if(!j.blocked)say('Проход перекрыт. Подожду, пока откроется путь.');
          j.blocked=true;j.nextCheck=time+.6;j.path=null;
        }else{
          if(j.blocked)say('Путь свободен. Продолжаю задание.');
          j.blockedAt=undefined;j.blocked=false;j.detour=!open||j.path.length>1;
          j.nextCheck=time+.2;
        }
      }else j.nextCheck=time+.2;
    }
    if(j.blocked){status='Жду открытия прохода';return false}
    const next=j.path[0],remaining=gap(next);
    if(j.detour&&!j.noise&&!j.search)status=(j.plans>1?'Новый путь':'Обход')+(j.o?' · '+name(j.o).toLowerCase():'');
    if(remaining<j.best-.09){j.best=remaining;j.wait=0}
    else j.wait+=dt;
    move.copy(next).sub(origin).setY(0).normalize();
    turn=Math.atan2(move.x,move.z);
    if(!open)attention={point:next.clone().setY(origin.y+.5),work:0};
    const rim=Math.hypot(origin.x,origin.z);
    const descending=origin.y>1.46&&rim>2.12&&rim<3.36&&origin.x*move.x+origin.z*move.z>0;
    const speed=clamp(remaining*1.35,.27,descending ? .47 : j.stairs ? .5 :
      j.action==='scan'&&origin.y<1.5 ? .78 : j.ordered&&j.action==='carry' ? .64 :
      assigned&&j.action==='axle'&&remaining<1.8 ? .5 : walkSpeed[style]);
    const facing=Math.cos(turn-robot.yaw);
    move.multiplyScalar(speed*clamp(.65+.4*facing,.32,1));
    return false;
  }
  function inspect(o){
    let info;
    if(!job.probe)info=o.fixed?'Опора закреплена. Пригодится для растяжки.':'Есть соединение. Тянуть одну деталь рискованно.';
    else{
      const {peak,impulse,response}=job.probe;
      const distance=Math.round(peak*100);
      const estimate=response>.08?Math.round(impulse/response):0;
      const advice=estimate>80?'Понадобится несколько тяг.':distance>14?'Легко уходит с места. Нужен упор.':'Можно брать манипулятором.';
      info=estimate?name(o)+' · около '+estimate+' кг, ход '+distance+' см. '+advice:'Почти не сдвинулось. Проверю крепления.';
      if(estimate>120)ignored.set(o,time+30);
    }
    seen.set(o,info);scans++;focus=o;
    const reason=job.reason;
    end(info,2.7);
    if(reason)status='Изучено · '+reason.toLowerCase();
  }
  function launch(o,kind){
    tested.add(o);eyes.expectImpact(o,3);
    if(kind==='throw'&&job?.target){
      o.body.setAngvel(new V(),true);
      const from=pos(o),landing=job.target.clone();
      // Оставить место для пробега после первого удара о пол.
      landing.lerp(from.clone().setY(landing.y),.015);
      o.body.setLinvel(throwSpeed(from,landing,gravity(),1.65),true);
      return;
    }
    const from=pos(robot),to=pos(o);
    voice?.play(kind==='magnet'?'magnet':'pulse',1,1,from);
    const dir=flat(to.clone().sub(from)).normalize();
    if(kind==='magnet'){
      dir.negate();
      if(job?.action==='magnet')catchLoad={o,until:time+2.6};
    }
    dir.y=kind==='throw'?.64:.23;
    const power=kind==='throw'?11:kind==='pulse'?9:5;
    o.body.applyImpulse(dir.normalize().multiplyScalar(Math.min(o.mass*power,560)),true);
    if(kind==='throw')o.body.applyTorqueImpulse(point(1.6,.65,-1.2),true);
  }
  // Держу деталь перед грудью и иду с ней ко второй детали.
  function haul(j,dt){
    const o=j.o,here=pos(robot);
    if(!valid(j.to)||j.age>40)return end('Не смог донести.',2.2,false);
    if(j.work>60||pos(o).distanceTo(here)>4.2){
      j.started=false;j.held=false;j.work=0;return;
    }
    const front=point(Math.sin(robot.yaw)*1.25,.55,Math.cos(robot.yaw)*1.25);
    if(across(pos(o),here.clone().add(front),here)<.95){
      const radial=flat(pos(o).sub(here)).normalize();
      const angle=Math.atan2(radial.x,radial.z);
      const step=clamp(Math.atan2(Math.sin(robot.yaw-angle),Math.cos(robot.yaw-angle)),-.5,.5);
      front.copy(radial.applyAxisAngle(point(0,1,0),step)).multiplyScalar(1.48).setY(.55);
    }
    const hold=here.clone().add(front);
    tractor(o,hold,q(robot.body.rotation()),dt,gravity());
    if(!j.secured){
      j.secured=pos(o).distanceTo(hold)<.27;
      if(!j.secured&&j.work<4){status='Стабилизирую груз';return}
    }
    if(flat(pos(j.to).sub(here)).length()<3.4){
      eyes.expectImpact(o,2);end('Донёс. Теперь соберу.',.6);return;
    }
    j.o=null;carried=o;
    approach(pos(j.to),3.2,dt);
    carried=null;if(job===j)j.o=o;
  }
  function task(dt){
    const j=job,{action,o,base}=j;
    j.age+=dt;
    status=taskNames[action]+(j.reason?' · '+j.reason:'');
    if(action==='walk'){
      if(j.sweep!==undefined){
        turn=j.sweep;status='Осматриваюсь';
        attention={point:hereAhead(turn),work:0};
        if(j.age>.82||eyes.inView.size&&j.age>.35)end('',.04);
        return;
      }
      if(j.noise){
        status='Ищу источник звука';
        const found=[...eyes.inView].find(o=>!o.fixed&&!o.prototypePart&&pos(o).distanceTo(j.waypoint)<2.7);
        if(found){
          begin('scan',found);say(['А вот и виновник. Проверю, цел ли.','Нашёл! Грохота было на целую тележку.','Вижу источник. Сверю догадку.']);return;
        }
      }
      if(j.search&&eyes.inView.has(j.search)){stop();idle=0;return}
      if(j.search)status='Иду по памяти';
      if(approach(j.waypoint,j.noise?1.45:j.search?1.55:.8,dt)){
        if(j.noise){
          const d=j.waypoint.clone().sub(pos(robot));
          turn=Math.atan2(d.x,d.z);attention={point:j.waypoint,work:0};
          if(!j.arrived)j.arrived=time;
          if(time-j.arrived<.75)return;
        }
        if(j.search)eyes.memory.delete(j.search);
        end(j.search?lost:'Участок свободен.',.45,!j.search);
      }
      return;
    }
    if(!valid(o)||base&&!valid(base))return end('Деталь исчезла.',2.2,false);
    if(action==='carry'&&j.held)return haul(j,dt);
    if(!j.ordered&&!assigned&&!j.started&&!eyes.inView.has(o)){
      const last=eyes.memory.get(o);
      if(!last)return end('Потерял цель. Осмотрюсь.',.35,false);
      status='Иду по памяти';attention={point:last.center,work:0};
      if(j.lostAt===undefined){j.lostAt=time;j.path=null;j.nextCheck=0}
      if(flat(last.center.clone().sub(pos(robot))).length()<2.4){
        const d=last.center.clone().sub(pos(robot));turn=Math.atan2(d.x,d.z);
        if(time-j.lostAt>2){eyes.memory.delete(o);end(lost,.4,false)}
      }else{
        const saved=j.o;j.o=null;
        approach(last.center,1.8,dt);j.o=saved;
      }
      return;
    }
    j.lostAt=undefined;
    const here=pos(robot),dest=base?pos(base).lerp(pos(o),.5):pos(o);
    if(j.started&&!j.lift&&(!canSee(j)||flat(dest.clone().sub(here)).length()>(base?3.2:2.8))){
      j.started=false;j.work=0;j.path=null;j.nextCheck=0;
    }
    attention={point:pos(o),work:j.work};
    if(j.started){
      const direction=dest.clone().sub(here);
      if(direction.lengthSq()>.15)turn=Math.atan2(direction.x,direction.z);
    }
    if(!j.started&&!approach(dest,base?2.8:2.45,dt))return;
    if(!job)return;
    const at=pos(o);
    if(at.distanceTo(here)>8||base&&pos(base).distanceTo(here)>8)return end('Слишком далеко для захвата.',2.2,false);
    if(!j.started){
      j.started=true;
      if(action==='scan'){
        voice?.play('scan',.82,1,at);
        if(free(o)&&v(o.body.linvel()).length()<.7){
          const impulse=Math.min(24,o.mass*1.1),before=o.body.linvel().y;
          eyes.expectImpact(o);o.body.applyImpulse(point(0,impulse,0),true);
          j.probe={start:at,peak:0,impulse,response:o.body.linvel().y-before};
          say(probes);
        }
      }
      if(action!=='scan'&&!j.saved){remember();j.saved=true}
    }
    j.work+=dt;
    if(j.probe)j.probe.peak=Math.max(j.probe.peak,at.distanceTo(j.probe.start));
    kit.flash(at,action==='break'?0xff392a:action==='scan'?0x36ffdc:0xffaf39,.11);
    if(action==='axle'&&free(base)){
      // Suspend the motor just clear of the bench and level the shaft while
      // bringing the wheel in. Both bodies keep contacts and inertia.
      if(!j.motor){
        const forward=point(0,0,1).applyQuaternion(base.body.rotation());
        j.motor=pos(base).add(point(0,.35,0));
        j.level=new Q().setFromAxisAngle(point(0,1,0),Math.atan2(forward.x,forward.z));
      }
      tractor(base,j.motor,j.level,dt,gravity());
    }
    if(j.work<(base ? .12 : action==='scan'?1.12:.62))return;
    if(action==='scan')return inspect(o);
    if(action==='paint'){
      const chosen=colors[(colors.indexOf(o.paint)+1)%colors.length];
      paint(o,chosen);return end('Новая окраска — '+paints[chosen][0]+'.');
    }
    if(action==='break'){
      eyes.quietFor(1.5);
      const result=split(o);
      return end(result,2.2,!result.includes("нельзя"));
    }
    if(!free(o)||base&&attached(base).length)return end('Деталь закреплена. Сначала разберу крепление по команде.',2.2,false);
    if(o.mass>120)return end('Больше 120 кг. Не хватает тяги манипулятора.',2.2,false);
    if(action==='pulse'||action==='magnet'){
      launch(o,action);return end(action==='pulse'?'Импульс отправлен.':'Притягиваю деталь.');
    }
    if(action==='carry'){
      j.held=true;j.path=null;j.nextCheck=0;evade=null;return;
    }
    if(!j.lift){
      voice?.play('magnet',.75,.9,at);
      j.lift=at.clone();j.lift.y=Math.min(9.8,Math.max(at.y+.65,here.y+.4,base?pos(base).y+1.48:0));
      j.rot=q(o.body.rotation());
      j.drop=j.lift.clone().add(point(1.45,0,0).applyAxisAngle(point(0,1,0),robot.yaw));
      if(action==='move'){
        j.drop=safeDrop(robot,o,j.lift,j.drop,objects);
        if(!j.drop)return end('Тесно. Здесь я задену себя грузом.',2.2,false);
      }
      say('Захват включён. Поднимаю '+o.mass+' кг.');
    }
    if(j.work>8)return end('Что-то мешает захвату. Отпускаю.',2.2,false);
    if(!j.stage){
      if(tractor(o,j.lift,j.rot,dt,gravity()))j.stage++;
      return;
    }
    if(action==='throw'){
      launch(o,'throw');return end('Бросок! Посмотрим, куда приземлится.');
    }
    if(action==='move'){
      if(across(pos(o),j.drop,here)<.92&&flat(pos(o).sub(here)).length()>.92){
        o.body.setLinvel(new V(),true);return end('Останавливаю груз. Я оказался на его пути.',2.2,false);
      }
      if(tractor(o,j.drop,j.rot,dt,gravity())){
        eyes.expectImpact(o,2);return end('Перенёс. Освобождаю захват.');
      }
      return;
    }
    const rot=q(base.body.rotation());
    const seat=pos(base).add(new V(...recipes[action][3]).applyQuaternion(rot));
    const aim=seat.clone();
    if(j.stage>1&&flat(seat.clone().sub(here)).length()<.83){
      move.copy(here).sub(seat).setY(0).normalize().multiplyScalar(.45);
      tractor(o,pos(o).setY(here.y+1.93),rot,dt,gravity());return;
    }
    if(j.stage===1&&across(j.lift,seat,here)<.92){
      const high=here.y+1.93;
      if(!j.overhead){
        if(tractor(o,j.lift.clone().setY(high),rot,dt,gravity()))j.overhead=true;
        return;
      }
      aim.y=high;
    }
    if(j.stage===1)aim.y=Math.max(aim.y,seat.y+.34,j.lift.y);
    if(!tractor(o,aim,rot,dt,gravity()))return;
    if(j.stage++===1)return;
    if(links.length>=300)return end('Достигнут предел соединений.',2.2,false);
    connect(base,o,action==='axle'?'hinge':'weld',seat,'x');
    request=needed='';assigned=false;
    builds++;seen.set(o,'Сборка');seen.set(base,'Сборка');ignored.set(base,time+15);
    if(action==='axle'||action==='stabilizer'){
      verify={action,base,o,until:time+1.6};
    }
    end(recipes[action][4]);
  }
  function fire(o){
    if(!robot.powered||robot.fault||cool>0)return;
    if(tool==='bare')return say('Установи модуль в меню К-01.');
    if(!valid(o)||pos(o).distanceTo(pos(robot))>14)return say('Нужна деталь не дальше 14 м.');
    if(tool!=='cutter'&&o.fixed)return say('Цель закреплена.');
    remember();cool=.48;
    kit.flash(pos(o),tools[tool][2],.29);
    if(tool==='cutter')say(split(o));
    else{launch(o,tool);say(tool==='pulse'?'Импульс!':'Включаю магнит.')}
  }
  function repair(dt){
    const m=robot.mechanics;
    if(!m.enabled||!settings.regen){regen=0;return}
    const broken=m.broken||m.parts.some(p=>p.debris)||robot.fault;
    const hurt=broken||m.oil<1||m.parts.some(p=>p.health.wear>0||p.health.strain>0||p.health.leak>0);
    if(!hurt){regen=0;return}
    regen+=dt;
    if(regen<1)return;
    for(const p of m.parts){
      const h=p.health;
      if(!p.loose&&h.strain<1)h.strain=Math.max(0,h.strain-dt*.42);
      h.wear=Math.max(0,h.wear-dt*.49);
      h.leak=Math.max(0,h.leak-dt*.63);
      h.temp=Math.max(22,h.temp-dt*42);
    }
    m.oil=Math.min(1,m.oil+dt*.55);
    if(broken&&regen>=3.3){
      const power=robot.powered;
      if(m.broken||robot.fault)robot.reset(ground(),robot.yaw);
      else m.service();
      if(!power)robot.setPower(false);
      regen=0;stop();say('Сборка завершена. Все узлы восстановлены.');
      voice?.play('repair');
    }
  }
  function hereAhead(angle){
    return pos(robot).add(point(3*Math.sin(angle),.65,3*Math.cos(angle)));
  }
  // Сравнивает «стоять» и 12 направлений, выбирает то, где предмет пройдёт дальше.
  function escape(o){
    const a=pos(robot),b=pos(o),s=o.body.linvel(),now=robot.body.linvel();
    const map=survey(objects.filter(x=>x!==o),a);
    let best=-Infinity;
    for(let k=-1;k<12;k++){
      const ang=k*Math.PI/6,vx=k<0?0:Math.sin(ang)*2.1,vz=k<0?0:Math.cos(ang)*2.1;
      if(k>=0&&!map.clear(a,point(a.x+vx*.7,0,a.z+vz*.7)))continue;
      let miss=9;
      for(let t=.05;t<=1.5;t+=.05){
        const f=t<.35?t*t/.7:t-.175; // телу нужно время на разгон
        const lag=t-f;
        miss=Math.min(miss,Math.hypot(a.x+now.x*lag*.5+vx*f-b.x-s.x*t,a.z+now.z*lag*.5+vz*f-b.z-s.z*t));
      }
      const score=Math.min(miss,1.9)-(k<0?0:.05);
      if(score>best){best=score;move.set(vx/2.1,0,vz/2.1)}
    }
  }
  let evade;
  function orient(){
    if(evade&&time<evade.until&&objects.includes(evade.o)&&(!eyes.threat||eyes.threat.o===evade.o)){
      move.copy(evade.direction);
      attention={point:pos(evade.o),work:0};
      status='Пропускаю движущийся предмет';
      return true;
    }
    evade=null;
    const risk=eyes.threat;
    if(risk&&!job?.lift&&!(job?.held&&job.o===risk.o)){
      attention={point:risk.point,work:0};
      status='Пересечение через '+risk.eta.toFixed(1).replace('.',',')+' с';
      if(time>alarm){say(danger);alarm=time+2.6}
      if(job){job.path=null;job.nextCheck=0}
      escape(risk.o);
      evade={o:risk.o,direction:move.clone(),until:time+Math.min(1.35,risk.eta+.31)};
      return true;
    }
    const noise=eyes.heard;
    if(noise&&!noise.used&&(!job?.started||job.action==='scan')&&!job?.ordered&&!assigned){
      noise.used=true;
      if(!listen&&eyes.time-noise.time<1.2){
        const d=noise.location.clone().sub(pos(robot));
        listen={at:noise.location,angle:Math.atan2(d.x,d.z),start:time};
        if(job?.action==='walk'||job?.action==='scan')stop();
        say(noise.blocked?muffled:noise.kind==='place'?['Новый звук. Что там поставили?','Слышу щелчок. Кажется, у нас пополнение.']:noises);
      }
    }
    if(!listen||job?.ordered||assigned){listen=null;return false}
    const delay=time-listen.start;
    const side=Math.sign(Math.sin(listen.angle-robot.yaw))||1;
    attention={point:listen.at,work:0,listen:side*.19*Math.sin(delay*3)};status='Прислушиваюсь';
    if(delay>.14)turn=listen.angle;
    if(delay<1.04)return true;
    const source=listen.at;listen=null;
    const match=[...eyes.inView].filter(o=>!o.fixed&&!o.prototypePart&&!(ignored.get(o)>time)&&pos(o).distanceTo(source)<2.4)
      .sort((a,b)=>pos(a).distanceTo(source)-pos(b).distanceTo(source))[0];
    if(!job&&!request){
      if(match){pending=match;idle=0;say(name(match)+'! '+noticeLines[serial++%noticeLines.length])}
      else{
        begin('walk',null);job.waypoint=source;job.noise=true;
        say('Проверю место удара. Пока вижу только препятствия.');
      }
    }
    return false;
  }
  function step(dt,manual,grab,driving=false){
    player=grab&&grab!==true?grab:null;
    const busy=grab===true||player===robot||cart?.busy()||reserved(job?.o)||reserved(job?.base)||reserved(job?.to)||ride?.own.has(player);
    time+=dt;cool-=dt;idle-=dt;move.setScalar(0);turn=undefined;attention=null;
    const b=robot.balance,m=robot.mechanics;
    if(m.last&&damage!==m.last){
      damage=m.last;regen=0;
      if(settings.on||settings.regen)say('Удар по узлу «'+m.parts[m.last.index].node.name+'» · '+m.last.energy+' Дж.');
    }
    repair(dt);
    if(catchLoad){
      const {o,until}=catchLoad;
      if(!free(o)||time>=until||manual||!settings.on||!robot.powered||robot.fault)catchLoad=null;
      else{
        const radial=flat(pos(o).sub(pos(robot))),range=radial.length();
        const [w,,d]=o.size||parts[o.type][1];
        const safe=.7+Math.hypot(w,d)*.5;
        const inward=-v(o.body.linvel()).sub(robot.body.linvel()).dot(radial.normalize());
        if(inward>0&&range<safe+.08+inward*inward/36){
          o.body.applyImpulse(radial.multiplyScalar(Math.min(inward,24*dt)*o.body.mass()),true);
        }
      }
    }
    if(!settings.on)return move;
    if(robot.powered&&!robot.fault)eyes.update(dt);
    if(verify&&time>=verify.until){
      const {action,base,o}=verify;verify=null;
      const link=valid(o)&&valid(base)&&attached(base).find(l=>l.a===o||l.b===o);
      if(link&&!manual&&!job&&!cart&&!ride&&!reserved(o)&&robot.powered&&!robot.fault){
        if(action==='axle'){
          const rpm=Math.round(Math.abs(shaftSpeed(link))*30/Math.PI);
          say(rpm>2?'Привод под нагрузкой даёт '+rpm+' об/мин. Подойдёт для шасси.':'Вал стоит. Проверю питание и зазор колеса.');
        }else{
          const up=point(0,1,0).applyQuaternion(base.body.rotation());
          const tilt=Math.round(Math.acos(clamp(up.y,-1,1))*180/Math.PI);
          say(tilt<6?'Платформа выровнена. Наклон '+tilt+'°.' : 'Крен '+tilt+'°. На такой плите груз не оставлю.');
        }
      }
    }
    const now={power:robot.powered,manual,fault:robot.fault,fall:robot.fallen,guard:b.guard,dodge:b.dodge,grip:b.grips};
    if(now.fault&&!previous.fault)say(now.fault+(settings.regen?' · восстанавливаю узлы.':' · нужен ремонт.'));
    else if(!now.power&&previous.power)say('Отключаю приводы.');
    else if(now.power&&previous.power===false)say('Питание восстановлено.');
    else if(now.manual!==previous.manual&&previous.manual!==undefined)say(manual?'Управление у тебя.':'Возвращаюсь к работе.');
    else if(b.guard&&!previous.guard)say('Прикрываю голову!');
    else if(b.dodge&&!previous.dodge)say(evadeLines);
    else if(b.grips&&!previous.grip)say('Есть зацеп! Подтянусь.');
    else if(now.fall&&!previous.fall&&now.power)say('Теряю опору. Группируюсь!');
    else if(previous.fall&&!now.fall)say(['Снова на ногах.','Пол на месте. Проверил лично.','Гравитация исправна. Продолжаю.']);
    previous=now;
    if(ride&&(manual||driving||busy||now.fall||now.fault||!now.power||now.guard||now.dodge))ride.stop();
    if(busy&&!held)say('Эта деталь у тебя. Подожду, пока отпустишь.');
    held=busy;
    if(busy&&player!==robot&&!manual&&now.power&&!now.fault&&!now.fall){
      status='Жду освобождения детали';attention=player?{point:pos(player),work:0}:null;return move;
    }
    if(manual||busy||!now.power||now.fall||now.fault||now.guard||now.dodge){
      listen=null;
      if(lab?.active&&(manual||busy||!now.power||now.fault||lab.report().stage!=='Подготовка'))lab.cancel();
      if(job?.started&&job.ordered&&job.lift){
        const {action,o,base,target,to}=job;
        begin(action,o,base);Object.assign(job,{ordered:true,target,to});
      }else if(job?.started&&!job.ordered&&job.action!=='scan')stop();
      if(job){job.started=false;job.work=0;job.path=null;job.nextCheck=0;job.wait=0}
      status=manual?'Ручное управление':busy?'Пауза задания':robot.state;
      return move;
    }
    if(lab?.active){
      if(player&&(lab.owns(player)||player===lab.target)){status='Освобождаю захват';return move}
      const state=lab.tick(dt);
      if(state){
        turn=state.yaw;attention=state.attention;status=state.status;
        if(!lab.active){idle=5;builds++}
        return state.move;
      }
      idle=3;
    }
    if(ride){
      const done=ride.tick(dt,move,approach);
      status=({settle:'Осмотр шасси',remote:'Пробный заезд',brake:'Проверяю тормоза',approach:'Подхожу к тележке',jump:'Запрыгиваю',ride:'Еду на тележке',park:'Паркуюсь'})[ride.phase];
      rideDistance=ride.travel;
      if(done)end(done,5);
      return move;
    }
    if(cart){
      const done=cart.tick(dt);
      status=cart.tower?'Проверка башни':'Сборка тележки';
      if(done){
        const frame=cart.finished;cart=null;
        if(frame||done.startsWith('Башня готова'))builds++;
        end(done,6);if(frame)board(frame);
      }
      else if(cart.avoid){
        const here=pos(robot),away=flat(here.clone().sub(cart.avoid)).normalize();
        if(!away.lengthSq())away.z=1;
        const map=survey(objects.filter(o=>o!==cart.target),here);
        for(const a of [0,.68,-.68,1.3,-1.3]){
          const dir=away.clone().applyAxisAngle(point(0,1,0),a);
          if(map.clear(here,here.clone().addScaledVector(dir,.72))){move.copy(dir).multiplyScalar(.45);break}
        }
        status='Отхожу от груза';
      }else if(cart.target)attention={point:pos(cart.target),work:1};
      return move;
    }
    if(settings.create&&spawn&&time>=brakeCheck&&objects.length<152&&!assigned&&!request&&!eyes.threat&&
       !job?.ordered&&(!job||job.action==='walk'||job.action==='scan')){
      brakeCheck=time+.25;
      const wheel=[...eyes.inView].find(o=>o.type==='wheel'&&free(o)&&!braked.has(o)&&
        !o.prototypePart&&v(o.body.linvel()).length()>.7);
      if(wheel){
        const plan=designStop(wheel,objects,robot,gravity());
        if(plan){
          remember();braked.add(wheel);
          const stop=spawn('custom',plan.p,plan.rot,{data:plan.data,fixed:true,paint:'sun'});
          seen.set(stop,'Упор');ignored.set(stop,Infinity);
          say('Колесо укатывается. Подобрал упор под его скорость.');
          attention={point:plan.p,work:1};return move;
        }
      }
    }
    if(orient())return move;
    if(!job&&idle<=0&&(assigned||pending||eyes.inView.size||eyes.time>.95))plan();
    if(job)task(dt);
    else if(!attention){
      const gaze=robot.yaw+.37*Math.sin(time*1.72)+.16*Math.sin(time*3.1);
      attention={point:hereAhead(gaze).add(point(0,.24*Math.sin(time*2.35),0)),work:0,
        nod:time<spokenUntil?.048*Math.sin(time*10):0};
    }
    return move;
  }
  reset();
  function invent(goal,options){
    if(!settings.on)configure({on:true});
    stop();request=needed='';assigned=false;pending=null;idle=2;
    changeStyle('forge');return lab.start(goal,say,true,options);
  }
  return {settings,configure,reset,notice,forget,step,order,throwTo,invent,fire,say,log,seen,eyes,
    cancelCart(){if(cart||ride)stop()},
    get worksite(){
      const item=cart?.anchor||ride?.frame;
      return valid(item)?pos(item):null;
    },
    get path(){return job?.started?null:job?.path},
    get yaw(){return turn},get attention(){return attention},
    pauseAfterUndo(){if(settings.on){idle=4;say('Отменено. Сделаю паузу.',4)}},
    report:()=>({status,ride:ride?.phase,rideDistance,style,tool,skin,scans,builds,request,needed,thoughts:cart?[{title:cart.tower?'Проверить устойчивость':'Собрать шасси',score:cart.progress}]:
      ride?[{title:status,score:ride.phase==='ride'||ride.phase==='park'?rideDistance.toFixed(1)+' м':undefined}]:
      thoughts.slice(0,3),action:job?.action,regen,senses:eyes.report(),
      plans:job?.plans,blocked:!!job?.blocked,reason:job?.reason,
      lastScan:seen.get(focus),line:settings.talk&&time<spokenUntil?line:''})};
}
