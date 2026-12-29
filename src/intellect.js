import {Vector3 as V,Quaternion as Q,MathUtils} from 'three';
import {cap,availableParts,techs,parts,v,q,shaftSpeed,updateDrive} from './physics.js';
import {climb} from './stairs.js';
import {designStop} from './chock.js';
import {safeDrop,supply,testDrive,across,accusative} from './fieldwork.js';
import {assembly,cartState} from './cart.js';
import {senses} from './perception.js';
import {paints,tools} from './equipment.js';
import {survey,sensor,visible} from './navigation.js';
import {throwSpeed} from './aim.js';
import {createBreakout} from './breakout.js';
import {createMood} from './mood.js';
import {createProjects,plans} from './projects.js';
import {createHeavy} from './heavy.js';
import {createInventor,kinds} from './inventor.js';
import {createGames,games} from './games.js';
import {createDream,dreams} from './dream.js';
import {real} from './rigid.js';
import {createRoutine,routines} from './routine.js';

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
import {narration,speechEvent} from './speech.js';
const defaults={verbosity:'normal',on:false,create:true,react:true,invent:true,goal:true,regen:false,talk:true,style:'auto',color:'auto',tool:'auto'};
const keyIn=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
export function validMind(m){
  return m===undefined||m&&(m.verbosity===undefined||['normal','brief','chatty'].includes(m.verbosity))&&(m.create===undefined||typeof m.create==='boolean')&&(m.react===undefined||typeof m.react==='boolean')&&(m.invent===undefined||typeof m.invent==='boolean')&&(m.goal===undefined||typeof m.goal==='boolean')&&['on','regen','talk'].every(k=>typeof m[k]==='boolean')&&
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
const warning=['Курс на столкновение. Пропущу.','Встречный груз! У меня нет бампера.','Похоже, наши маршруты пересекутся.','Минуточку. Сначала пропущу тяжёлую артиллерию.'];
const probes=['Чуть подтолкну. Узнаю, с чем имею дело.','Проверю, поддаётся ли деталь. Без размаха.','Дам короткий импульс. Лови, наука!','Осторожно проверю ход. Пол не поцарапаю.'];
const freed=['Свобода! Воздух тут вкуснее.','Выбрался. Стены теперь мои друзья.','Я снаружи. Кто это построил, признавайтесь?'];
const thanks=['Спасибо! Я уже начал обживаться.','Свобода! Засчитываю тебе доброе дело.'];
const stuck=['Не вышло. Попробую иначе.','Крепче, чем думал. Меняю план.','Так не получилось. Есть ещё идея.'];
const lost=['Никого. Либо ушло, либо хорошо прячется.','Здесь уже пусто. Обновляю карту.','След обрывается. Перехожу к осмотру.'];
const point=(x,y,z)=>new V(x,y,z);

// A bounded servo moves real dynamic bodies. Obstacles can interrupt the lift.
// Orient the mating faces before engaging the ordinary sandbox joint.
function tractor(o,target,rotation,dt,gravity){
  const b=o.body,error=target.clone().sub(b.translation());
  const dv=error.clone().multiplyScalar(5).clampLength(0,o.mass>120?Math.max(1.1,3-o.mass/260):4.6).sub(b.linvel()).multiplyScalar(14);
  dv.y+=gravity;
  // Тяжёлое поднимает медленнее, зато поднимает: запас тяги всегда больше веса.
  b.applyImpulse(dv.clampLength(0,Math.max(gravity+7,Math.min(62,5600/o.mass))).multiplyScalar(dt*b.mass()),true);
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
  forge:{forge:1.7,move:1.3,salvage:.4,cart:1.4,tidy:1.4},
  test:{test:2,paint:.6,pins:1.5,ride:1.5},
  salvage:{salvage:2.2,forge:.6}
};
const deeds={forge:'Собрать',survey:'Изучить',test:'Испытать',move:'Перенести',
  salvage:'Разобрать',paint:'Покрасить',patrol:'Обойти'};

// Какие устройства робот уже проверил в деле. Хранится в браузере.
function knowledge(storage){
  const key='kinetica_devices_v1',set=new Set();
  try{for(const x of JSON.parse(storage?.getItem(key)||'[]'))if(typeof x==='string')set.add(x)}catch{}
  return {snapshot:()=>[...set],restore(list){set.clear();for(const t of list)set.add(t)},has:x=>set.has(x),add(x){set.add(x);try{storage?.setItem(key,JSON.stringify([...set]))}catch{}}};
}
export function createMind({world,tech,spawn,drop,detach,robot,objects,links,attached,connect,remember,split,paint,kit,gravity,ground,lab,voice,released,memory,viewer,wind,storage,think,source,worth=baseWorth}){
  const settings={...defaults},move=new V(),log=[],seen=new Map(),ignored=new Map();
  const eyes=senses(robot,objects,gravity);
  let listen,alarm=0,look=0;
  let time=0,job,retry=null,style='survey',skin,tool,idle=0,cycle=0,request='',needed='',pending=null,patrol=0;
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
  // Части своей постройки и детали, которые сейчас ставит магнит, для других дел не берёт.
  const free=o=>valid(o)&&!reserved(o)&&!o.fixed&&!o.dream&&!o.inventing&&!attached(o).length;
  // Эти детали нужны для сборок. Их не бросаем, не режем и не подвешиваем.
  const useful=new Set(['motor','wheel','gyro','panel']);
  const spare=o=>!useful.has(o.type)&&!techs.includes(o.type);
  function fit(){
    const current=styles[style];
    const styled=settings.on||settings.style!=='auto';
    skin=settings.color==='auto'?(styled?current[1]:'factory'):settings.color;
    tool=settings.tool==='auto'?(styled?current[2]:'bare'):settings.tool;
    kit.fit(skin,tool);
  }
  const narrator=narration();
  let replying=false;
  function say(message,seconds=3,cue){
    if(Array.isArray(message))message=message[(serial++)%message.length];
    if(message===line&&time<spokenUntil)return;
    log.unshift(message);if(log.length>24)log.pop();
    const event=speechEvent(message,cue);
    if(replying)event.priority=Math.max(event.priority,3);
    if(!narrator.accept(message,event,settings.verbosity,time))return;
    line=message;spokenUntil=time+seconds;
    if(settings.talk)voice?.speak(message,event);
  }
  // Настроение и затеи. Подробности в mood.js и projects.js.
  let danger=null,rideAt=0,dared=new Set(),wasGrabbed=false,saidBlocked=-99,gripSaid=-99,shut=0,gather=false;
  let culprit=null;
  const mood=createMood({robot,objects,eyes,links,gravity,wind,viewer,storage,around:()=>({gust:play.gust(),
    culprit:culprit&&time-culprit.time<40&&objects.includes(culprit.o)&&culprit.o,
    treasure:inventor.built.at(-1)?.bodies.find(o=>objects.includes(o)&&pos(o).distanceTo(pos(robot))<9)})});
  const know=knowledge(storage);
  const projects=createProjects({robot,objects,free,say,remember,eyes,gravity,tractor,feel:mood.feel,
    walk:(...a)=>walkTo(...a),
    sound:p=>voice?.play('pulse',1,1,p)});
  const heavy=createHeavy({robot,objects,attached,reserved,say,eyes,gravity,remember,feel:mood.feel,
    walk:(...a)=>walkTo(...a),flash:(p,c,t)=>kit.flash(p,c,t),sound:(id,p)=>voice?.play(id,1,1,p)});
  const inventor=createInventor({robot,objects,links,attached,reserved,settings,gravity,wind,spawn,drop,detach,connect,paint,say,eyes,remember,storage,
    guarded:(p,r,from)=>dream.near(p,r,from),clock:think,source,haste:()=>settings.react?mood.look.haste:1,random:()=>Math.random(),feel:mood.feel,walk:(...a)=>walkTo(...a),
    flash:(p,c,t)=>kit.flash(p,c,t),sound:(id,p)=>voice?.play(id,1,1,p),
    mine:list=>list.forEach(o=>seen.set(o,'Моё изобретение'))});
  let inventAt=25,pendingExperiment=null;
  const towerHint='Для тарана нужна стопка из трёх свободных деталей. Сложи их друг на друга или поручи сборку мне.';
  // Берёт самую интересную из придуманных целей. Если для неё нет места, пробует следующую.
  function invention(kind,target,explicit=!!(kind||target)){
    const goals=inventor.dream(mood.mood,kind,target);
    if(kind==='topple'&&!goals.length){
      pendingExperiment={kind,target,next:time+.5};status='Жду башню · 3 детали';say(towerHint,6);return false;
    }
    let why=target?'Для этой детали задачи не нахожу. Передвинь её подальше от стенда.':'Не вижу, что бы такое придумать. Поставь ящик, шар или бочку.';
    let waiting;
    for(const goal of goals.slice(0,4)){
      const missing=inventor.shortage(goal);
      if(missing){
        waiting??={kind:goal.kind,target:goal.o,missing,next:time+.5};
        continue;
      }
      why=inventor.begin(goal);
      if(!why){doing='invent';inventAt=time+150;thoughts=goals.slice(0,3).map(x=>({title:kinds[x.kind]+(x.o?' · '+name(x.o).toLowerCase():''),score:Math.round(x.score)}));changeStyle('forge');return true}
    }
    if(explicit&&waiting){
      pendingExperiment=waiting;status='Не хватает деталей · '+waiting.missing;
      const hint=waiting.missing.includes('привод')?' Подойдёт мотор, вентилятор или поршень.':'';
      say(status+'. Дай свободные детали обычной массы или разреши создание.'+hint,6,'request');
    }else if(explicit)say(why);
    inventAt=time+40;return false;
  }
  function walkTo(goal,distance,dt,target,load){
    const key=(target?'o':'p')+(load?'l':'');
    if(!job||job.key!==key||job.o!==target||job.to2.distanceTo(goal)>.5)
      job={action:'project',key,o:target,to2:goal.clone(),ordered:true,plans:0,wait:0};
    carried=load;const done=approach(goal,distance,dt);carried=null;return done;
  }
  const dream=createDream({world,tech,robot,objects,links,attached,reserved,settings,spawn,drop,connect,detach,say,eyes,remember,inventor,storage,traits:mood.traits,feel:mood.feel,
    haste:()=>settings.react?mood.look.haste:1,walk:(...a)=>walkTo(...a),flash:(p,c,t)=>kit.flash(p,c,t),sound:(id,p)=>voice?.play(id,1,1,p),
    mine:list=>list.forEach(o=>seen.set(o,'Моя стройка')),blame:()=>time-touched<14});
  const play=createGames({tech,detach,net:()=>dream.net,robot,objects,attached,free,reserved,say,remember,eyes,gravity,tractor,know,feel:mood.feel,
    walk:(...a)=>walkTo(...a),flash:(p,c,t)=>kit.flash(p,c,t),sound:(id,p)=>voice?.play(id,1,1,p)});
  // Быт: заряд, сон, свет.
  const daily=createRoutine({robot,world,tech,objects,attached,free,reserved,say,eyes,remember,dream,feel:mood.feel,
    walk:(...a)=>walkTo(...a),flash:(p,c,t)=>kit.flash(p,c,t),sound:(id,p)=>voice?.play(id,1,1,p)});
  const busyWith=()=>daily.active||projects.active||heavy.active||inventor.active||play.active||dream.active;
  let playerProject=false;
  function dropWork(){playerProject=false;projects.cancel();heavy.cancel();dream.cancel();inventor.cancel();play.cancel();daily.cancel()}
  robot.ownLoad?.(body=>{
    const mine=o=>!!o&&real(o.body)===body;
    return mine(carried)||(job?.held||job?.lift)&&mine(job.o)||projects.run?.jobs.some(j=>j.held&&mine(j.o))||mine(projects.run?.jobBall?.o)||
      play.active==='gadget'&&mine(play.run.probe)||heavy.run?.list.some(mine)||inventor.run?.bodies.some(mine)||mine(inventor.run?.part)||
      breakout.run?.queue?.some(mine);
  });
  let cart=null,trapped=0;
  const breakout=createBreakout({robot,objects,attached,reserved,settings,gravity,remember,split,say,tractor,eyes,memory});
  // Раз в полсекунды проверяет, не заперли ли робота. Возвращает true, пока он выбирается.
  function escapeCage(dt){
    if(!breakout.active){
      if(time<trapped){
        if(!breakout.locked)return false;
        status='Обдумываю выход';return true; // взаперти другими делами не занимаемся
      }
      trapped=time+.4;
      const machine=o=>['Моя тележка','Часть машины','Моё изобретение','Моя стройка'].includes(seen.get(o));
      if(!breakout.closed(o=>projects.owns(o)||inventor.owns(o)||play.owns(o)||dream.owns(o)||daily.owns(o))){breakout.free();shut=0;return false}
      // Три проверки подряд, чтобы не паниковать зря. Рядом со своей тележкой ждёт дольше.
      if(!breakout.locked&&++shut<(breakout.closed(o=>projects.owns(o)||inventor.owns(o)||machine(o))?3:15))return false;
      shut=0;
      lab?.cancel();
      if(cart||ride)stop();
      if(busyWith()){dropWork();job=null}
      mood.cancel();if(!breakout.tried)mood.feel('caged');
      breakout.start(mood.mood);
      thoughts=breakout.run.rows.slice(0,3);
      changeStyle(['smash','shove'].includes(breakout.run.id)?'test':breakout.run.id==='cut'?'salvage':breakout.run.id==='gentle'?'forge':'survey');
      if(job){job.started=false;job.work=0;job.path=null;job.nextCheck=0;job.blockedAt=undefined}
    }
    const r=breakout.tick(dt);
    if(r.done){
      trapped=time+(r.ok?1.5:r.id==='help'?3:.2);
      if(r.ok)mood.feel(r.id==='help'?'help':'free');else mood.feel('fail');
      say(r.ok?(r.id==='help'?thanks:freed):r.id==='cut'?'Крепления сняты. Теперь раздвину.':stuck);
      return true;
    }
    move.copy(r.move);turn=r.turn;attention=r.attention;status=r.status;
    if(r.attention?.shot){kit.flash(r.attention.point,0xff7a2a,.3);voice?.play('pulse',1,1,r.attention.point)}
    return true;
  }
  // Стоит на тележке, ящике или другой детали: выбирает, куда слезть, и спрыгивает.
  // Без этого опора под ногами на карте выглядит стеной, и робот вечно ждёт прохода.
  let perch=null,wildAt=0,rageAt=0,hideAt=0,feast=0,lookAt=0;
  function descend(dt){
    const here=pos(robot),y=robot.feet().y,rim=Math.hypot(here.x,here.z);
    const steps=objects.some(o=>o.data?.step&&flat(pos(o).sub(here)).length()<1.6);
    if(y<.42||rim<4.1||steps){perch=null;return false}
    if(!robot.balance.contacts){status='Спрыгиваю';return !!perch}
    if(!perch||perch.age>6){
      const under=objects.filter(o=>o.type!=='deck'&&o.type!=='base'&&flat(pos(o).sub(here)).length()<1.5);
      const machine=new Set(under);
      for(const x of machine)for(const l of attached(x)){machine.add(l.a);machine.add(l.b)}
      const map=survey(objects.filter(o=>!machine.has(o)),here.clone().setY(.5));
      let dir,top=-Infinity;
      for(let k=0;k<16;k++){
        const d=point(Math.sin(k*Math.PI/8),0,Math.cos(k*Math.PI/8)),land=here.clone().addScaledVector(d,2.1);
        if(Math.max(Math.abs(land.x),Math.abs(land.z))>12.2||Math.hypot(land.x,land.z)<4)continue;
        if(!map.clear(here.clone().addScaledVector(d,1.2),land))continue;
        // До края опоры должно быть близко: иначе приземлится на неё же.
        let edge=.3;while(edge<1.9&&[...machine].some(o=>{const q0=pos(o).sub(here.clone().addScaledVector(d,edge)).setY(0);return q0.length()<.55}))edge+=.2;
        const score=-edge*1.4+.5*Math.cos(k*Math.PI/8-robot.yaw);
        if(score>top){top=score;dir=d}
      }
      perch={dir:dir||point(Math.sin(robot.yaw),0,Math.cos(robot.yaw)),age:0,machine};
      for(const o of machine)if(o.type==='motor'&&o.active&&o.rpm&&!o.fixed){o.rpm=0;attached(o).forEach(updateDrive)}
      say(['Приехали. Слезаю.','Спускаюсь на пол.','Дальше пешком.']);
    }
    perch.age+=dt;status='Слезаю';
    turn=Math.atan2(perch.dir.x,perch.dir.z);
    attention={point:here.clone().addScaledVector(perch.dir,2).setY(.4),work:0};
    if(perch.age<.7)return true;
    // Короткий прыжок вперёд. Просто шагнуть с края хуже: робот спотыкается о кромку.
    if(robot.balance.speed<.35&&Math.cos(turn-robot.yaw)>.9)robot.jump(perch.dir.clone().multiplyScalar(.8),.4);
    else if(perch.age>3.5)move.copy(perch.dir).multiplyScalar(.5);
    return true;
  }
  function stop(){
    if(ride){ride.stop();ride=null}
    if(cart){const old=cart;cart=null;old.stop()}
    dropWork();mood.cancel();
    doing='';job=null;move.setScalar(0);attention=null;turn=undefined;
  }
  function configure(change){
    Object.assign(settings,change);
    tech?.setAutoPrint?.(settings.create);
    if(change.create===false&&lab?.active)lab.cancel();
    if((change.create===false||change.goal===false)&&dream.active&&!dream.ready)stop();
    if(!settings.talk||!settings.on){voice?.stop();narrator.reset();line='';spokenUntil=0}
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
    lab?.reset();voice?.stop();narrator.reset();line='';spokenUntil=0;
    verify=null;catchLoad=null;brakeCheck=0;braked=new WeakSet();deferred=null;tested.clear();attempts.clear();player=null;projectAt=0;rideDistance=0;
    makePart=supply({objects,robot,settings,spawn,remember,say});
    pendingExperiment=null;retry=null;recoverySpot=null;rescues=settleAnger=pinnedFor=0;
    inventor.reset();dream.reset();play.reset();daily.reset();culprit=null;rageAt=hideAt=feast=lookAt=struckAt=snapAt=dragged=down=0;touched=-99;fellAt=-9;inventAt=25;breakout.reset();projects.reset();mood.reset();trapped=wildAt=0;perch=null;danger=null;rideAt=0;dared.clear();wasGrabbed=gather=false;shut=0;saidBlocked=gripSaid=-99;evade=null;surveyAt=0;helping='';plansKept=null;stop();eyes.reset();listen=null;alarm=look=0;seen.clear();ignored.clear();log.length=0;previous={};focus=damage=null;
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
    if(!ok)mood.feel('fail');else if(recipes[job?.action]||job?.action==='ride')mood.feel('done');
    if(msg)say(msg,3,assigned?'reply':'result');
    if(job?.o){
      const n=1+(attempts.get(job.o)||0);attempts.set(job.o,n);
      ignored.set(job.o,Math.max(time+Math.min(90,10*n),ignored.get(job.o)||0));
    }
    stop();idle=delay;status='Наблюдаю';
  }
  // Игрок толкнул робота или его задело деталью. Реакция сразу, а не через минуту.
  let recoverySpot=null,rescues=0,settleAnger=0,pinnedFor=0;
  let snapAt=0,snap='',dragged=0,down=0,fellAt=-9;
  const snaps={push:['Эй! Не толкайся!','Ещё раз, и я обижусь.','Да что ж такое!','Руки убери!'],blow:['Ай! Чем это ты в меня?','Больно, между прочим!','Кто кинул?!','По голове-то зачем?'],furious:['НУ ВСЁ!','Сам напросился!','Хватит!!!']};
  function hurt(kind,force=1,by){
    if(!settings.on||!settings.react||!robot.powered)return;
    struckAt=touched=time;mood.feel(kind,Math.max(.45,Math.min(1.6,force)));if(by)culprit={o:by,time};
    snapAt=time+.35;snap=mood.raging?'furious':kind;mood.wait(2);
  }
  function feelBody(dt,manual){
    // Быстрая чужая деталь коснулась корпуса - это удар. Свои машины и груз не считаются.
    if(!ride&&play.active!=='rage'&&time>struckAt+.7){
      const here=pos(robot);
      for(const o of objects){
        if(o.fixed||o.type==='deck'||o.type==='base'||!o.body.isDynamic())continue;
        // Важна скорость самой детали: если робот сам на неё налетел, обижаться не на кого.
        const pace=v(o.body.linvel()),speed=pace.length(),toward=here.clone().sub(pos(o)).dot(pace);
        if(speed<1.4||toward<0||pos(o).distanceTo(here)>1.1+Math.max(...(o.size||parts[o.type][1]))*.6)continue;
        if(inventor.owns(o)||projects.owns(o)||play.owns(o)||dream.owns(o)||daily.owns(o)||o.type==='drone'&&o.active!==false||heavy.owns(o)||o===job?.o||breakout.active||breakout.locked||['Моя тележка','Моё изобретение'].includes(seen.get(o))||!robot.touches(o))continue;
        hurt('blow',speed/3.6*Math.sqrt(o.mass/24),o);break;
      }
    }
    if(player===robot){if((dragged+=dt)>.8){dragged=0;mood.feel('drag')}}else dragged=0;
    if(robot.fallen){if(time>fellAt+6)mood.feel('tumble');fellAt=time}
    // При сдвиге тяжёлой машины робот иногда оказывается под её рамой.
    // Магнит разгружает корпус и отталкивает машину, пока не исчезнет контакт.
    const pad=dream.find('rocket');
    const jam=!manual&&player!==robot&&robot.fallen&&pad?.opened&&!pad.flying&&
      pad.slots.some(s=>(!s.ground||s.clamp)&&objects.includes(s.o)&&robot.touches(s.o))&&
      pad.slots.find(s=>s.clamp&&objects.includes(s.o)&&s.o.body.isDynamic());
    if(jam&&!pad.slots.some(s=>s.o&&reserved(s.o))){
      const before=pinnedFor;pinnedFor+=dt;
      if(pinnedFor>1.8&&pinnedFor<2.8){
        if(before<=1.8)say('Зажало под ракетой. Приподниму её магнитом.');
        if(robot.balance.grips)robot.releaseGrip();
        const hull=real(jam.o.body),away=flat(pos(jam.o).sub(pos(robot)));
        if(away.length()<.05)away.set(1,0,0);
        const dv=away.normalize().multiplyScalar(2.2).sub(hull.linvel());
        dv.y=clamp(gravity()+(.95+dv.y)*8,0,16);
        dv.x*=6;dv.z*=6;
        hull.applyImpulse(dv.clampLength(0,20).multiplyScalar(dt*hull.mass()),true);
      }
    }else pinnedFor=0;
    // Подъём выполняют суставы. Только при длительном застревании лежащего
    // корпуса допустима короткая тяга. Никакого сброса позы, питания или износа.
    if(!robot.fallen||manual||player===robot||robot.balance.grips||robot.state==='Нет опоры'){
      down=0;recoverySpot=null;
      if(!robot.fallen)rescues=0;
    }else{
      const here=pos(robot);
      if(!recoverySpot||here.distanceToSquared(recoverySpot)>.25){
        down=0;recoverySpot=here;
      }
      if(rescues<2&&(down+=dt)>10&&here.y<1.1&&v(robot.body.linvel()).length()<.6){
        down=0;rescues++;let best,top=-Infinity;
        for(let k=0;k<16;k++){
          const dir=point(Math.sin(k*Math.PI/8),0,Math.cos(k*Math.PI/8)),p=here.clone().addScaledVector(dir,1.35);
          if(Math.max(Math.abs(p.x),Math.abs(p.z))>12.3)continue;
          const gap=Math.min(1.6,...objects.filter(o=>o.type!=='deck'&&o.type!=='base').map(o=>flat(pos(o).sub(p)).length()-Math.hypot(...(o.size||parts[o.type][1]))*.4));
          if(gap>.55&&gap>top){top=gap;best=dir}
        }
        if(best){robot.push(best.setY(.28),1.25);say('Меня зажало. Попробую сдвинуться вбок.')}
        else say('Нет места для подъёма. Освободи проход.');
      }
    }
    if(snapAt&&time>snapAt&&!robot.fallen){snapAt=0;say(snaps[snap]||snaps.push,2.6)}
  }
  let struckAt=0,touched=-99,surveyAt=0; // когда игрок в последний раз трогал робота или его постройку
  function notice(o){
    if(!settings.on||!valid(o))return;
    mood.feel('news');
    if(cart||ride||pendingExperiment||lab?.active||busyWith()||breakout.active)return;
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
    say(name(o)+'! '+noticeLines[serial++%noticeLines.length],3,'arrival');
  }
  function forget(o){
    tested.delete(o);attempts.delete(o);eyes.forget(o);
    if(retry?.target===o)retry.target=null;
    if(job?.o===o||job?.base===o){
      // A replacement may look identical but belong to another assembly.
      // Keep the verb only. Never transfer an order to it without a click.
      if(job.ordered&&job.o===o&&!job.target&&job.action!=='break'&&Object.hasOwn(jobs,job.action)){
        retry={action:job.action,type:o.type,target:null};
        say('Деталь убрали. Выбери замену и открой «Задание К-01», чтобы повторить.',5,'reply');
      }
      stop();
    }
    if(focus===o)focus=null;
    if(pending===o)pending=null;
    seen.delete(o);ignored.delete(o);
  }
  function order(action,o){
    replying=true;
    try{return handleOrder(action,o)}finally{replying=false}
  }
  function handleOrder(action,o){
    // Похвала не меняет ни режим управления, ни текущую задачу.
    if(action==='praise'){
      mood.feel('praise');dream.praised();
      say(['Спасибо! Приятно слышать.','Ого. Запишу в журнал достижений.','Стараюсь.']);
      return;
    }
    if(action==='dismissRetry'){retry=null;return true}
    if(action==='cancelTower'){pendingExperiment=null;stop();idle=1;say('Задание на изобретение отменено.');return true}
    const id=action.split(':')[1],rebuild=action.startsWith('rebuild:'),building=action==='dream'||action.startsWith('dream:');
    if(rebuild&&(!dream.find(id)||!settings.create||availableParts(objects)<20)){
      say(!settings.create?'Для перестройки включи создание деталей.':'Для перестройки нужно свободное место в ангаре.');
      return false;
    }
    if(building&&id&&!Object.hasOwn(dreams,id))return false;
    breakout.cancel();gather=false;
    lab?.cancel();
    if(!settings.on)configure({on:true});
    // Злой робот поручения не слушает. Ломать и бросать - пожалуйста, а строить не станет.
    if(settings.react&&mood.raging&&!['break','throw','pulse'].includes(action)){
      if(valid(o)&&Object.hasOwn(jobs,action)){
        retry={action,type:o.type,target:o};
        say('Сейчас я злюсь. Когда остыну, повтори задание в мастерской.',5,'reply');
      }else say(['Не сейчас! Я злюсь.','Сначала перестань толкаться.','Сам делай!']);
      return false;
    }
    pendingExperiment=null;retry=null;
    if(settings.react&&mood.ruling==='anger')say(['Ладно. Но без удовольствия.','Сделаю. Ворчать не запрещено.']);
    if(rebuild||building||action.startsWith('visit:')){
      // Панель уже запомнила сцену до команды. Между сносом и новым проектом снимок не нужен.
      if(building&&id){
        dream.choose(id);
        if(dream.active&&!dream.ready&&!dream.has(id))return true;
      }
      const visit=action.startsWith('visit:')||building&&(id?dream.has(id):dream.ready);
      if(!visit&&!settings.create){say('Запомнил цель. Для стройки включи создание деталей.');return false}
      verify=null;stop();pending=null;request=needed='';assigned=false;idle=.4;
      if(rebuild&&!dream.rebuild(id))return false;
      if(!visit&&dream.ready)dream.next();
      if(visit?dream.use(undefined,id,true):dream.begin(time,false)){playerProject=true;doing='dream';return true}
      if(!visit)say('Не хватает места для стройки. Освободи часть ангара.');
      return false;
    }
    verify=null;stop();pending=null;request=needed='';idle=0;
    assigned=!!recipes[action];
    if(games[action]||action==='domino'||action==='pyramid'){
      const ok=games[action]?play.begin(action,time,valid(o)?o:undefined):projects.begin(action,time);
      if(ok){playerProject=true;doing=action}
      else say({football:'Мяча нет. Поставь шар с полки «Устройства».',domino:'Для домино нужны хотя бы четыре свободные опоры и ровная полоса.',pyramid:'Для пирамиды нужны хотя бы три ящика.',gadget:'Все устройства, которые вижу, мне уже знакомы.',vent:'Злиться не на что.'}[action]||'Сейчас не получится.');
      assigned=false;return;
    }
    if(action==='tidy'||action==='pins'){
      if(action==='pins'&&settings.create&&spawn&&projects.lack()){
        gather=true;say('Для игры не хватает деталей. Сейчас сделаю.');assigned=false;return;
      }
      if(projects.begin(action,time)){playerProject=true;doing=action}
      else say(action==='pins'?'Для кеглей нужны две опоры или мотора и ящик.':'Всё уже на местах. Убирать нечего.');
      assigned=false;return;
    }
    if(action==='invent'||action.startsWith('invent:')){assigned=false;playerProject=invention(action.split(':')[1],valid(o)?o:undefined,true);return}
    if(action==='rideTest'){
      const ready=objects.find(o=>o.type==='panel'&&!o.fixed&&cartState(o,attached).state.wheels===4);
      if(ready){board(ready);return}
      say('Сначала нужна тележка. Соберу её и проверю на ходу.');action='cart';
    }
    if(action==='cart'||action==='stack'||action==='stackTopple'){
      thoughts=[];
      if(action==='stackTopple'){
        if(inventor.towers().length){playerProject=invention('topple');return true}
        pendingExperiment={kind:'topple',next:time+.5};say('Сложу три ящика без сварки. Потом проверю таран.');
      }
      cart=assembly({robot,detach,make,allowed:()=>settings.create,reserved,tower:action!=='cart',towerSize:action==='stackTopple'?3:4,gravity,objects,links,attached,connect,spawn,drop,remember,say});
      changeStyle('forge');return;
    }
    if(valid(o)&&['move','throw','pulse','magnet'].includes(action)&&heavy.needs(o)){
      const no=heavy.begin(action,o);
      say(no||'Принял. Возьму всю машину целиком.');if(!no){playerProject=true;doing='heavy';changeStyle('forge')}
      return;
    }
    if(assigned){request=action;askedAt=-100}
    else if(valid(o)){begin(action,o);job.ordered=true;say('Принял. Задача — '+jobs[action].toLowerCase()+'.')}
  }
  function board(frame){
    tested.add(frame);rideAt=time+100;rideDistance=0;
    const m=mood.mood;
    ride=testDrive({frame,objects,attached,robot,say,feel:mood.feel,
      pace:clamp(2.3+1.5*m.joy+1.1*m.anger-1.1*m.fear,1.5,3.8),length:26+22*m.joy+10*m.bored});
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
  // Что из построенного сейчас по душе: ракета смелому, стадион игривому, телепорт и маяк любопытному.
  function favourite(){
    const ready=dream.town.filter(b=>b.finished&&!b.flying&&!b.restartHold),t=mood.traits;if(!ready.length)return;
    if(ready.includes(dream.goal)&&dream.goal.used<1)return dream.goal.id;
    const like={rocket:t.bold+.55,stadium:t.playful,pads:t.inventive,beacon:.4+(tech?.light<.5?.6:0),home:.3+mood.mood.fear,power:.2,workshop:.35};
    return ready.map(b=>[b.id,like[b.id]-(b.used||0)*.12+Math.random()*.5]).sort((a,b)=>b[1]-a[1])[0][0];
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
      // Привод, гироплатформу и сварку собирает только «Инженер» или по поручению.
      forge:ready&&settings.style==='forge'?0:undefined,
      survey:near(o=>!seen.has(o)&&!o.dream),
      test:settings.goal&&(dream.town.length||dream.goal)&&settings.style!=='test'?undefined:near(o=>loose(o)&&!tested.has(o)&&(settings.style==='test'||!dared.has(o.type))),
      move:undefined, // просто перекладывать вещи незачем
      salvage:settings.style==='salvage'?near(o=>!o.fragment&&loose(o)):undefined,
      paint:undefined,
      patrol:0
    };
    const love=taste[settings.style]||{};
    return ideas().concat(Object.keys(worth).filter(id=>way[id]!==undefined).map(id=>{
      const ago=time-(lastDone.get(id)??-999);
      const bored=45*Math.exp(-ago/30); // только что делал: минус 45
      const score=worth[id]*(love[id]??1)*(id==='survey'&&dream.goal&&!dream.ready?.45:1)-2*way[id]-bored+
        30*((memory?.trust(id)??.5)-.5);
      return {id,title:deeds[id],score:Math.round(score)};
    })).sort((a,b)=>b.score-a.score);
  }
  // Готовую машину, которая стоит посреди ангара, робот отодвигает к стене.
  const parked=new WeakSet();
  function machineToPark(){
    for(const {bodies} of inventor.built){
      const o=bodies.find(x=>objects.includes(x));
      if(!o||parked.has(bodies)||reserved(o)||bodies.some(x=>objects.includes(x)&&x.fixed&&x!==bodies[0]))continue;
      const p=pos(o);if(Math.max(Math.abs(p.x),Math.abs(p.z))<8.6)return {o,bodies};
    }
  }
  // Затеи, для которых сейчас есть повод.
  function ideas(){
    const love=taste[settings.style]||{},list=[],m=mood.mood;
    // Пока мечта не построена, на пустяки не отвлекается: перерыв бывает, когда действительно заскучал.
    const minor=settings.goal&&spawn&&settings.create&&(!dream.ready||dream.more())&&!request?44:0;
    const add=(id,score)=>{if(score>(['gadget','quiet','shelter','park'].includes(id)||id==='invent'&&inventor.ripe?0:minor))list.push({id,title:plans[id]||games[id]||'Убрать машину к стене',
      score:Math.round(score*(love[id]??1)+30*((memory?.trust(id)??.5)-.5))})};
    if(!spawn||request)return list;
    // Характер решает, что робот делает чаще. От 0,7 до 1,3 к очкам.
    const t=mood.traits,lean={pyramid:t.neat,pins:t.playful,domino:t.playful,football:t.playful,invent:t.inventive,gadget:t.inventive};
    const bias=id=>lean[id]===undefined?1:.7+.6*lean[id];
    // Главное дело жизни. Остальное - перерывы: чем скучнее, тем сильнее хочется отвлечься.
    const step=settings.goal?dream.need(m,time):0,calling=settings.goal&&(!dream.ready||dream.more());
    if(step)list.push({id:'dream',title:dream.goal&&!dream.goal.finished?'База · '+dream.goal.title.toLowerCase():'Придумать, что строить',score:Math.round(step)});
    for(const id of Object.keys(routines)){const n=daily.need(id,m,time);if(n>0)list.push({id,title:routines[id],score:Math.round(n)})}
    const play2=calling?.35+m.bored*.95+m.joy*.15:1;
    if(settings.goal&&dream.ready){
      if(time-feast>22&&dream.more())list.push({id:'next',title:'Следующая глава базы',score:88});
      else if(dream.goal.used<1||!dream.more()&&time-feast>90&&(feast=time))list.push({id:'enjoy',title:dream.goal.title,score:Math.round(46+m.fear*50+m.proud*14)});
    }
    for(const id of ['pins','shelter','domino','pyramid'])add(id,projects.need(id,m,time)*bias(id)*(id==='shelter'?1:play2));
    for(const id of ['football','gadget','quiet'])add(id,play.need(id,m,time)*(id==='football'?bias(id)*play2:1));
    if(machineToPark())add('park',64);
    if(settings.invent&&inventor.ripe)add('invent',130);
    else if(settings.invent&&time>inventAt&&scans>=1)add('invent',(44+m.bored*26+m.joy*14+m.curious*16+m.proud*8-m.fear*20)*bias('invent')*play2);
    const frames=objects.filter(o=>o.type==='panel'&&!o.fixed&&!o.dream&&!reserved(o));
    const cars=frames.filter(o=>cartState(o,attached).state.wheels===4);
    if(cars.length){
      if(cars.some(o=>eyes.memory.has(o)&&!tested.has(o)))add('ride',85);
      else if(time>rideAt)add('ride',(30+m.bored*34+m.joy*16)*play2);
      return list;
    }
    if(time<projectAt||!availableParts(objects))return list;
    const count=type=>objects.filter(o=>o.type===type&&free(o)).length;
    const reusable=links.filter(l=>l.kind==='hinge'&&l.drive&&[l.a,l.b].every(o=>!o.fixed&&!reserved(o)&&attached(o).length===1)).length;
    const complete=count('panel')&&count('wheel')+reusable>=4&&count('motor')+reusable>=4;
    const far=objects.some(o=>eyes.memory.has(o)&&pos(o).distanceTo(pos(robot))>5);
    if(complete&&!calling)add('cart',68);
    else if(settings.create&&!calling&&time>18&&(scans>=2||!eyes.inView.size))add('cart',30+(far?8:0)+m.bored*24);
    return list;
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
    const available=objects.filter(o=>!reserved(o)&&eyes.inView.has(o)&&!o.prototypePart&&!o.dream&&!(ignored.get(o)>time));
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
    if(settings.create&&(auto&&scans>0||style==='forge'&&builds>0)&&!request&&lab?.auto(say,[...eyes.inView].filter(o=>!reserved(o)&&seen.has(o)&&spare(o)))){
      changeStyle('forge');return;
    }
    thoughts=weigh(ranked);
    const mode=auto&&!scans&&ranked.length?'survey':thoughts[0].id;
    lastDone.set(mode,time);
    doing=mode;
    if(mode==='cart'){
      const why=thoughts[0].score;projectAt=time+240;const keep=thoughts;
      order('cart');thoughts=keep;changeStyle('forge');
      say(why>60?'Деталей хватает на тележку. Соберу и прокачусь.':'Пешком долго. Соберу себе транспорт.');return;
    }
    if(mode==='ride'){
      const frame=objects.filter(o=>o.type==='panel'&&!o.fixed&&!reserved(o)&&cartState(o,attached).state.wheels===4)
        .sort((a,b)=>tested.has(a)-tested.has(b))[0];
      const fresh=!tested.has(frame);
      board(frame);say(fresh?'Нашёл готовую машину. Проверю, выдержит ли она мой вес.':'Ноги отдыхают. Поеду.');return;
    }
    if(mode==='invent'){const keep=thoughts;if(invention())return;thoughts=keep.filter(t=>t.id!=='invent')}
    if(mode==='dream'){const keep=thoughts;if(dream.begin(time)){doing='dream';changeStyle('forge');thoughts=keep;feast=0;return}projectAt=Math.max(projectAt,time+20)}
    if(routines[mode]){const keep=thoughts,go=daily.begin(mode,time);if(go){doing=go==='dream'?'dream':mode;changeStyle('survey');thoughts=keep;return}}
    if(mode==='enjoy'&&dream.use(undefined,favourite())){doing='dream';changeStyle('survey');return}
    if(mode==='next'){const old=dream.goal.title;dream.next();feast=0;idle=1;say([old+' есть. Что дальше?','База растёт. Придумаю следующую постройку.']);idle=1;return}
    if(mode==='park'){
      const {o,bodies}=machineToPark();parked.add(bodies);
      for(const x of bodies)if(objects.includes(x)&&x.fixed){x.fixed=false;x.body.setBodyType(0,true)}
      if(!heavy.begin('park',o)){doing='tidy';changeStyle('forge');say(['Машина сделала своё. Отодвину к стене.','Освобожу место для следующей идеи.']);return}
    }
    if(games[mode]){
      const keep=thoughts;
      if(play.begin(mode,time)){changeStyle(mode==='football'?'test':'survey');doing=mode;thoughts=keep;return}
    }
    if(plans[mode]&&mode!=='invent'){
      const keep=thoughts;
      if(projects.begin(mode,time,danger)){
        changeStyle(mode==='pins'||mode==='domino'?'test':mode==='shelter'?'salvage':'forge');doing=mode;thoughts=keep;return;
      }
    }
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
        dared.add(target.type);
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
    const ascent=climb({objects,robot,job:j,origin,goal,settings,time,spawn,reserved,say,remember});
    if(ascent){
      status=ascent.status;
      if(ascent.dir){
        turn=Math.atan2(ascent.dir.x,ascent.dir.z);
        move.copy(ascent.dir).multiplyScalar(ascent.speed*clamp((Math.cos(turn-robot.yaw)-.5)*2,0,1));
      }
      return false;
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
    if(j.pad){ // дошёл до площадки: встать в середину и подождать прыжка
      const o=j.pad.o,d=flat(pos(o).sub(origin));
      if(!objects.includes(o)||(o.jumps||0)>j.pad.jumps||time-j.pad.since>18||o.busy&&d.length()<.5){j.ported=time+(o.jumps>j.pad.jumps?12:25);j.pad=null;j.path=null;j.nextCheck=0;j.wait=0;return false}
      if(d.length()<2.4&&!(j.pad.look>time)){j.pad.look=time+.25;j.pad.open=survey(objects,origin,.4).clear(origin,pos(o))}
      if(d.length()<1.15||d.length()<2.4&&j.pad.open){
        status='Прыгаю через телепорт';turn=Math.atan2(d.x,d.z);j.wait=0;
        if(d.length()>.14)move.copy(d).normalize().multiplyScalar(Math.min(.42,.14+d.length()*.5));else turn=robot.yaw;
        return false;
      }
    }
    const open=canSee(j);
    if(range<distance+(j.slack||0)&&open){
      if(range>.2)turn=Math.atan2(delta.x,delta.z);
      j.path=null;j.blocked=false;return true;
    }
    const gap=p=>Math.hypot(p.x-origin.x,p.z-origin.z);
    while(j.path?.length&&gap(j.path[0])<.24){
      j.path.shift();j.best=Infinity;j.wait=0;
    }
    if(!j.nextCheck||time>=j.nextCheck||j.path&&!j.path.length||!j.path&&!j.blocked){
      const map=survey(carried?objects.filter(o=>o!==carried&&o!==job.to):objects,origin);
      const stale=!j.path?.length||j.wait>1.45||!j.pad&&flat(goal.clone().sub(j.goal)).length()>.42||
        j.path.some((p,i)=>!map.clear(i?j.path[i-1]:origin,p));
      if(stale){
        let route=map.route(goal,distance,j.o,j.base);
        // Точка внутри крупного предмета: подходит настолько близко, насколько пускают.
        j.slack=0;if(!route&&!j.o&&!j.pad)for(const more of [.9,1.8])if(route=map.route(goal,distance+more)){j.slack=more;break}
        // Две площадки телепорта: если через них заметно короче, идёт к ближней.
        const pads=tech&&!carried&&!j.lift&&know.has('teleport')&&time>(j.ported||0)?tech.pads():[];
        if(pads.length>1&&(!route||route.length>8.5)){
          let top=(route?.length??40)-3.2,via;
          for(const o of pads){
            const to=tech.pair(o),a=pos(o),b=pos(to);if(Math.hypot(a.x-goal.x,a.z-goal.z)<1.2)continue;
            const first=map.route(a,.62)||map.route(a,2);if(!first)continue;
            const sum=first.length+Math.hypot(b.x-goal.x,b.z-goal.z)*1.15;if(sum<top){top=sum;via={o,first}}
          }
          if(via){j.pad={o:via.o,jumps:via.o.jumps||0,since:time};route=via.first}
        }
        j.plans++;j.goal=goal.clone();j.best=Infinity;
        j.stalls=j.wait>1.45?(j.stalls||0)+1:0;j.wait=0;
        j.path=route?.points;
        if(!route){ // путь перекрыт воротами: открыть, а не ждать
          const gate=objects.find(o=>o.type==='gate'&&!o.active&&!reserved(o)&&survey(objects.filter(x=>x!==o),origin).route(goal,distance,j.o,j.base));
          if(gate&&!j.gate){j.gate=gate;say(['Закрыто. Открою ворота.','Ворота! Сейчас подниму створку.'])}
        }
        if(j.gate){
          const g=j.gate,d=flat(pos(g).sub(origin));
          if(!objects.includes(g)||g.active)j.gate=null;
          else if(d.length()<1.9){
            turn=Math.atan2(d.x,d.z);attention={point:pos(g),work:1};status='Открываю ворота';j.pull=(j.pull||0)+.2;j.nextCheck=time+.2;
            if(j.pull>.9){remember();g.active=true;j.gate=null;j.pull=0;kit.flash(pos(g),0x36ffdc,.25);voice?.play('latch',1,1,pos(g));j.nextCheck=time+.9}
            j.path=null;j.blocked=true;return false;
          }else{const near=map.route(pos(g),1.8);if(near){j.path=near.points;j.goal=goal.clone();j.blockedAt=undefined;j.blocked=false;j.best=Infinity;j.nextCheck=time+.6}else j.gate=null}
        }else if(!route||j.stalls>=2){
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
              say('Если сдвину '+(accusative[o.type]||'профиль')+', смогу пройти.');return false;
            }
          }
          if(!j.ordered&&!assigned&&time-j.blockedAt>5){
            if(j.o)deferred={o:j.o,action:j.action,base:j.base,after:time+8};
            return end('Проверю другой подход и вернусь.',2.2,false);
          }
          // Говорит, только если путь закрыт дольше секунды, и не чаще раза в 15 с.
          if(time-j.blockedAt>1&&time-saidBlocked>15){say(['Проход перекрыт. Ищу другой путь.','В этот зазор пройду только по частям. Обойду.','Проверю, свободно ли с другой стороны.'],3,'reroute');saidBlocked=time;j.told=true}
          j.blocked=true;j.nextCheck=time+.6;j.path=null;
        }else{
          if(j.told){say('Путь свободен. Продолжаю.',3,'resume');j.told=false}
          j.blockedAt=undefined;j.blocked=false;j.detour=!open||j.path.length>1;
          j.nextCheck=time+.2;
        }
      }else j.nextCheck=time+.2;
    }
    if(j.blocked){status='Жду открытия прохода';return false}
    if(!j.path?.length)return false;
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
      assigned&&j.action==='axle'&&remaining<1.8 ? .5 : walkSpeed[style]*(settings.react?mood.look.pace:1)*(daily.cell<.16?.75:1));
    const facing=Math.cos(turn-robot.yaw);
    // С края стенда прыгает, а не шагает: с шага он спотыкался о кромку.
    if(descending&&!j.stairs&&rim>2.7&&rim<2.95&&facing>.94&&robot.balance.speed<1.4){
      const d=move.clone().normalize();if(robot.jump(d.multiplyScalar(.6),.3))return false;
    }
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
    // Соединённые детали - одна машина. Изучать каждую отдельно незачем.
    const group=[o];
    for(const x of group)for(const l of attached(x))for(const y of [l.a,l.b])if(!group.includes(y)){group.push(y);seen.set(y,'Часть машины')}
    if(group.length>4)info='Машина из '+group.length+' деталей. '+(cartState(group.find(x=>x.type==='panel'),attached).state.wheels===4?'Знаю такую, она ездит.':'Разбирать без просьбы не буду.');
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
      released?.(o);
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
      if(approach(j.waypoint,j.noise?1.45:j.search?1.3+Math.hypot(...(j.search.size||parts[j.search.type][1]))*.5:.8,dt)){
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
      say('Захват включён. Поднимаю '+o.mass+' кг.',3,'weigh');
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
    if(links.length>=cap.links)return end('Достигнут предел соединений.',2.2,false);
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
      if(time>alarm){say(warning,3,'collision');alarm=time+2.6;if(play.active!=='rage')mood.feel('hit');culprit={o:risk.o,time}}
      danger=risk.point.clone();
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
    const match=[...eyes.inView].filter(o=>!o.fixed&&!o.prototypePart&&!o.dream&&!(ignored.get(o)>time)&&pos(o).distanceTo(source)<2.4)
      .sort((a,b)=>pos(a).distanceTo(source)-pos(b).distanceTo(source))[0];
    if(!job&&!request){
      if(match){pending=match;idle=0;say(name(match)+'! '+noticeLines[serial++%noticeLines.length],3,'arrival')}
      else{
        begin('walk',null);job.waypoint=source;job.noise=true;
        say('Проверю место удара. Пока вижу только препятствия.',3,'reroute');
      }
    }
    return false;
  }
  // Сторож: если робот хочет идти, но три секунды топчется на месте, отходит туда, где свободно, и пробует снова.
  let spot=null,stale=0,nudge=null,nudged=0,helping='';
  // Совместная миссия: ждёт детали игрока и собирает из них узел. Сам в это время ничего не затевает.
  let plansKept=null;
  function assist(id){
    if(id===false){
      if(plansKept)Object.assign(settings,plansKept);
      plansKept=null;helping='';
    }else{
      plansKept??={goal:settings.goal,invent:settings.invent,create:settings.create};
      settings.goal=settings.invent=false;if(id)settings.create=false;helping=id||'';
    }
    tech?.setAutoPrint?.(settings.create);
  }
  function guard(dt,manual){
    const here=pos(robot);
    if(manual||!settings.on||robot.fallen||!robot.powered||player===robot||ride||move.lengthSq()<.03){
      if(move.lengthSq()<.03&&!nudge){stale=Math.max(0,stale-dt*2)}if(manual||robot.fallen)nudge=null;if(!nudge)return;
    }
    const climb=job?.stairs;
    if(climb?.aligned&&!climb.crossed){
      nudge=null;
      if(!spot||flat(here.clone().sub(spot)).length()>.24){spot=here;stale=0}
      // На узкой лестнице нельзя выходить боком. Если носок упёрся в
      // кромку, оттолкнуться от реальной опоры по оси пролёта.
      if((stale+=dt)>1.3&&here.dot(climb.dir)<3.32&&!climb.missing.length&&
         move.dot(climb.dir)<-.15&&robot.balance.contacts&&robot.balance.speed<.6){
        if(robot.jump(climb.dir.clone().multiplyScalar(-.54),.37))stale=0;
      }
      return;
    }
    if(nudge){
      if(time>nudge.until||flat(here.clone().sub(nudge.from)).length()>1){nudge=null;stale=0;spot=here;if(job){job.path=null;job.nextCheck=0;job.blockedAt=undefined}return}
      move.copy(nudge.dir).multiplyScalar(.62);turn=Math.atan2(nudge.dir.x,nudge.dir.z);return;
    }
    if(!spot||flat(here.clone().sub(spot)).length()>.3){spot=here;stale=0;return}
    if((stale+=dt)<2.6)return;
    const map=survey(objects,here,.5),want=Math.atan2(move.x,move.z);let best,top=-Infinity;
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8,d=point(Math.sin(a),0,Math.cos(a));let r=0;while(r<1.6&&map.clear(here,here.clone().addScaledVector(d,r+.3)))r+=.3;
      const score=r-.35*Math.abs(Math.cos(a-want))+Math.random()*.3;if(r>.5&&score>top){top=score;best=d}
    }
    stale=0;spot=here;nudged++;if(best)nudge={dir:best,from:here,until:time+1.5};
  }
  function step(dt,manual,grab,driving=false){act(dt,manual,grab,driving);guard(dt,manual);return move}
  function experimentStep(dt,observeOnly=false){
    const r=inventor.step(dt);
    if(r.done){
      if(r.retryTower&&playerProject){pendingExperiment={kind:'topple',next:time+.65};doing='';stop();say(r.text);return move}
      if(r.interrupted)doing='';
      end(r.text,1.8,r.ok);
      if(r.ok)mood.grow('inventive');
      inventAt=time+(r.ok?70:12);return move;
    }
    if(!observeOnly){
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;
    }
    status=r.status;return move;
  }
  function act(dt,manual,grab,driving=false){
    player=grab&&grab!==true?grab:null;if(player&&(player===robot||player.dream))touched=time;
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
    dream.pilot(dt);
    if(settings.on&&robot.powered&&!robot.fault&&time>=surveyAt){surveyAt=time+1.5;if(!['right','freight'].includes(dream.run?.phase))dream.inspect()}
    if(!settings.on||!settings.react||!robot.powered||robot.fault){
      pinnedFor=down=dragged=snapAt=0;recoverySpot=null;
    }else feelBody(dt,manual||grab===true);
    if(!settings.on)return move;
    daily.drain(dt,!!(busyWith()||cart||ride||job?.started));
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
    if(now.fault&&!previous.fault)say(now.fault+(settings.regen?' · восстанавливаю узлы.':' · нужен ремонт.'),4,'fault');
    else if(!now.power&&previous.power)say('Отключаю приводы.');
    else if(now.power&&previous.power===false)say('Питание восстановлено.');
    else if(now.manual!==previous.manual&&previous.manual!==undefined)say(manual?'Управление у тебя.':'Возвращаюсь к работе.');
    else if(b.guard&&!previous.guard){say('Прикрываю голову!');if(play.active!=='rage')mood.feel('hit');if(eyes.threat)culprit={o:eyes.threat.o,time}}
    else if(b.dodge&&!previous.dodge){say(evadeLines,3,'evade');if(play.active!=='rage')mood.feel('hit')}
    else if(b.grips&&!previous.grip&&time-gripSaid>20){say('Есть зацеп! Подтянусь.');gripSaid=time}
    else if(now.fall&&!previous.fall&&now.power)say('Теряю опору. Группируюсь!');
    else if(previous.fall&&!now.fall)say(['Снова на ногах.','Пол на месте. Проверил лично.','Гравитация исправна. Продолжаю.']);
    previous=now;
    const grabbed=player===robot;
    if(grabbed&&!wasGrabbed)mood.feel('grab');
    wasGrabbed=grabbed;
    // Настроение видно по глазам и походке, а причину робот называет вслух.
    robot.glow?.(settings.react?mood.look.color:0x5dfff8);
    if(settings.react&&time>spokenUntil+.6){const t=mood.tell();if(t)say(t,3.4)}
    mood.update(dt,dream.active&&!dream.run?.o?.fixed&&dream.run?.phase!=='enjoy'?'work':!!(busyWith()||cart||ride||job?.started));
    if(ride&&(manual||driving||busy||now.fall||now.fault||!now.power||now.guard||now.dodge))ride.stop();
    if(busy&&!held)say(['Эта деталь у тебя. Подожду, пока отпустишь.','Захват уступаю. Дай знать, когда отпустишь деталь.'],3,'request');
    held=busy;
    if(busy&&player!==robot&&!manual&&now.power&&!now.fault&&!now.fall){
      status='Жду освобождения детали';attention=player?{point:pos(player),work:0}:null;return move;
    }
    // Once the machine is released, its clock and emergency brake must
    // keep running while the robot regains balance. Never drive its legs here.
    const measuring=!!inventor.run&&['launch','judge'].includes(inventor.run.phase)&&!dream.active;
    if(measuring&&!manual&&!busy&&now.power&&!now.fault&&(now.fall||now.guard||now.dodge))return experimentStep(dt,true);
    if(manual||busy||!now.power||now.fall||now.fault||now.guard||now.dodge){
      listen=null;breakout.cancel();mood.cancel();
      if(busyWith()&&(manual||busy||!now.power||now.fault)){dropWork();job=null}
      if(lab?.active&&(manual||busy||!now.power||now.fault||lab.report().stage!=='Подготовка'))lab.cancel();
      if(job?.started&&job.ordered&&job.lift){
        const {action,o,base,target,to}=job;
        begin(action,o,base);Object.assign(job,{ordered:true,target,to});
      }else if(job?.started&&!job.ordered&&job.action!=='scan')stop();
      if(job){job.started=false;job.work=0;job.path=null;job.nextCheck=0;job.wait=0}
      status=manual?'Ручное управление':busy?'Пауза задания':robot.state;
      return move;
    }
    if(!inventor.active)inventor.simmer();
    if(!ride&&!job?.lift&&descend(dt))return move;
    if(!(ride&&ride.phase!=='approach'&&ride.phase!=='settle')&&!job?.lift&&!job?.held&&escapeCage(dt))return move;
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
    if(pendingExperiment&&!cart&&!eyes.threat){
      const task=pendingExperiment;
      status=task.missing?'Не хватает деталей · '+task.missing:'Жду башню · 3 детали';
      if(time<task.next)return move;
      task.next=time+.55;
      if(task.target&&!valid(task.target)){
        if(task.kind==='topple')task.target=null;
        else{pendingExperiment=null;say('Груз убрали. Остановил подготовку к опыту.',4,'reply');return move}
      }
      if(task.target&&reserved(task.target)){status='Жду освобождения груза';return move}
      const tower=task.kind==='topple'?inventor.towers().find(c=>!task.target||c.includes(task.target)):null;
      if(task.kind==='topple'&&!tower){task.missing='';return move}
      const target=tower?.[0]||task.target;
      const missing=inventor.shortage({kind:task.kind,o:target,tower:tower||[]});
      if(missing&&missing===task.missing)return move;
      pendingExperiment=null;pending=null;listen=null;
      playerProject=invention(task.kind,target);
      return move;
    }
    if(ride){
      const done=ride.tick(dt,move,approach);
      status=({settle:'Осмотр шасси',remote:'Пробный заезд',brake:'Проверяю тормоза',approach:'Подхожу к тележке',jump:'Запрыгиваю',ride:'Еду на тележке',tour:'Еду по ангару',park:'Паркуюсь'})[ride.phase];
      rideDistance=ride.travel;
      if(done)end(done,5);
      return move;
    }
    if(cart){
      const done=cart.tick(dt);
      status=cart.tower?'Проверка башни':'Сборка тележки';
      if(done){
        const {finished:frame,complete}=cart;cart=null;
        if(complete)builds++;
        if(frame){seen.set(frame,'Моя тележка');for(const l of attached(frame)){const m=l.a===frame?l.b:l.a;seen.set(m,'Моя тележка');for(const k of attached(m))seen.set(k.a===m?k.b:k.a,'Моя тележка')}}
        end(done,6,complete);if(frame)board(frame);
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
    if(settings.create&&spawn&&time>=brakeCheck&&availableParts(objects)>0&&!assigned&&!request&&!eyes.threat&&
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
    if(gather){ // изготовить недостающие кегли и начать игру
      const type=projects.lack();status='Готовлю кегли';
      if(!type||!availableParts(objects)){gather=false;if(projects.begin('pins',time))doing='pins'}
      else make(type);
      return move;
    }
    // Обещанное игроку дело важнее вспышки злости. С грузом на весу
    // продолжаем удержание, в пути можно остановиться и заново оценить путь.
    const committed=job?.ordered&&job.action!=='project'||assigned||helping||playerProject||pendingExperiment||cart||ride;
    if(settings.react&&mood.raging&&play.active!=='rage'&&committed){
      if(time>=settleAnger){
        if(time>rageAt)say('Злюсь, но задание помню. Дай мне секунду.');
        settleAnger=time+.55;mood.feel('vent');
      }
      rageAt=time+5;
      if(job?.ordered&&job.action!=='project'&&!job.started&&!eyes.threat){
        job.path=null;job.nextCheck=0;job.blockedAt=undefined;stale=0;nudge=null;
        status='Успокаиваюсь · '+taskNames[job.action];return move;
      }
    }else if(settings.react&&mood.raging&&play.active!=='rage'&&!committed&&time>rageAt){
      stop();request=needed='';assigned=false;pending=null;listen=null;
      if(play.begin('rage',time,()=>mood.mood.anger)){doing='rage';changeStyle('salvage');thoughts=[{title:'Крушить всё подряд',score:Math.round(mood.mood.anger*100)}]}
      rageAt=time+5;
    }
    // Напуган: бежит прятаться домой, если дом построен.
    if(settings.react&&mood.ruling==='fear'&&mood.mood.fear>.5&&dream.refuge&&!committed&&time>hideAt){
      stop();hideAt=time+45;if(dream.use({hide:true},'home')){doing='dream';say(['Домой! Там не достанут.','Прячусь. Не ищите.'])}
    }
    if(dream.active&&(!eyes.threat||dream.owns(eyes.threat.o))){
      const r=dream.tick(dt);
      if(r.done){end(r.text,1.2,r.ok);if(dream.goal&&dream.ready)feast=feast||time;return move}
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;status=r.status;return move;
    }
    if(daily.active&&(!eyes.threat||daily.owns(eyes.threat.o))){
      const r=daily.tick(dt);
      if(r.done){end(r.text,1.2,r.ok);return move}
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;status=r.status;return move;
    }
    if(heavy.active&&(!eyes.threat||heavy.owns(eyes.threat.o))){
      const r=heavy.tick(dt);
      if(r.done){end(r.text,1.4,r.ok);ignored.set(r.o,time+40);tested.add(r.o);return move}
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;status=r.status;return move;
    }
    if(inventor.active&&(measuring||!eyes.threat||inventor.owns(eyes.threat.o)))return experimentStep(dt);
    if(play.active&&(!eyes.threat||play.owns(eyes.threat.o))){
      const r=play.tick(dt);
      if(r.done){end(r.text,1.5,r.ok);if(r.ok)mood.grow('playful');return move}
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;status=r.status;return move;
    }
    // Затея идёт до конца, если к роботу не летит чужой предмет.
    if(projects.active&&(!eyes.threat||projects.owns(eyes.threat.o))){
      const r=projects.tick(dt);
      if(r.done){const id=doing;end(r.text,1.6,r.ok);if(r.ok)mood.grow(['tidy','pyramid'].includes(id)?'neat':'playful');return move}
      if(r.slow)move.multiplyScalar(r.slow);
      move.add(r.move);if(r.turn!==undefined)turn=r.turn;
      if(r.attention)attention=r.attention;status=r.status;return move;
    }
    // Дикая машина в поле зрения: не убегать от неё вечно, а подойти и заглушить.
    if(time>wildAt&&!helping&&!verify&&!assigned&&!job?.ordered&&!breakout.active){
      wildAt=time+.5;
      const o=heavy.wild(eyes.inView,x=>['Моя тележка','Моё изобретение'].includes(seen.get(x))||seen.get(x)==='Сборка'&&ignored.get(x)>time);
      if(o){
        wildAt=time+6;stop();listen=null;
        if(!heavy.begin('calm',o)){doing='heavy';changeStyle('test');say(['Кто-то забыл выключить мотор. Займусь.','Эта штука гоняет без водителя. Сейчас успокою.','Не бегать же от неё. Подойду и заглушу.']);return move}
      }
    }
    if(helping&&!job&&builds&&links.some(l=>l.drive&&seen.get(l.drive)==='Сборка')){
      status='Проверяю вращение колеса';return move;
    }
    if(orient())return move;
    // Спонтанная реакция: только когда робот не занят важным делом.
    const spare=!assigned&&!request&&!listen&&!pending&&!job?.ordered&&(!job||!job.started&&['walk','scan'].includes(job.action));
    if(mood.active&&!spare)mood.cancel();
    if(!mood.active&&spare&&settings.react){
      const text=mood.choose();
      if(text){job=null;doing='';say(text)}
    }
    if(mood.active){
      const r=mood.tick(dt);
      move.copy(r.move);turn=r.turn;attention=r.attention;status='Настроение · '+mood.word();return move;
    }
    if(helping&&!job&&idle<=0){if(!request){request=helping;assigned=true;needed='';askedAt=-100}}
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
    pendingExperiment=null;retry=null;
    if(!settings.on)configure({on:true});
    stop();request=needed='';assigned=false;pending=null;idle=2;
    changeStyle('forge');return lab.start(goal,say,true,options);
  }
  return {settings,configure,assist,mood,daily,breakout,projects,heavy,inventor,play,dream,hurt,reset,notice,forget,step,order,throwTo,invent,fire,say,log,seen,eyes,
    // Вне миссии К-01 снова следует настройкам игрока.
    profile(){
      return {actions:memory?.snapshot?.()||{},character:{bond:mood.bond,traits:mood.traits},
        taste:dream.architect.snapshot(),buildings:dream.built,devices:know.snapshot()};
    },
    applyProfile(p){
      memory?.restore?.(p.actions);mood.restore(p.character);dream.architect.restore(p.taste);
      dream.built.splice(0,dream.built.length,...p.buildings);know.restore(p.devices);
    },
    get retry(){return retry},
    get sceneSettings(){return {...settings,...plansKept}},
    cancelCart(){if(cart||ride)stop()},
    get show(){return dream.active?dream.show:null},
    get worksite(){
      if(inventor.active)return inventor.view;
      if(dream.active)return dream.view;
      const item=cart?.anchor||ride?.frame;
      return valid(item)?pos(item):null;
    },
    get path(){return job?.started?null:job?.path},
    get yaw(){return turn},get attention(){return attention},
    pauseAfterUndo(){if(settings.on){idle=4;say('Отменено. Сделаю паузу.',4)}},
    report:()=>({status,waitingTower:pendingExperiment?.kind==='topple',waitingParts:pendingExperiment?.missing||'',ride:ride?.phase,rideDistance,mood:mood.word(),ruling:mood.raging?'rage':mood.ruling,effect:mood.effect,calmIn:mood.calmIn,dream:dream.report(),cell:daily.cell,nudged,daily:daily.active,temper:mood.temper,bond:mood.bond,diary:mood.diary.map(d=>({text:d.text,n:d.n,sign:d.sign,ago:Math.round(time-d.time)})),play:play.active,feelings:{...mood.mood},reaction:mood.active,project:projects.active,escape:breakout.run?.id,invention:inventor.report(),heavy:heavy.active,style,tool,skin,scans,builds,request,needed,thoughts:cart?[{title:cart.tower?'Проверить устойчивость':'Собрать шасси',score:cart.progress}]:
      ride?[{title:status,score:ride.phase==='ride'||ride.phase==='park'?rideDistance.toFixed(1)+' м':undefined}]:
      thoughts.slice(0,3),action:job?.action,regen,senses:eyes.report(),
      plans:job?.plans,blocked:!!job?.blocked,reason:job?.reason,
      lastScan:seen.get(focus),line:settings.talk&&time<spokenUntil?line:''})};
}
