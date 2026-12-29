import R from '@dimforge/rapier3d-compat';
import {cap,availableParts,V,Q,q,v,parts,ghost,fix} from './physics.js';
import {createArchitect,footprint,palettes,HEAVY,boxOf,dress} from './architect.js';
import {validateSketch} from './sketch.js';
import {real} from './rigid.js';
import {flightController,rocketOf,validPilot} from './flight.js';
import {paints} from './equipment.js';
import {survey} from './navigation.js';
import {fitting,fittingOf,overlap,settle,untangle} from './placement.js';

// База К-01. Каждая мечта - глава одной истории: дом, энергия, мастерская, маяк, стадион, телепорт, космодром.
// Вид постройки придумывает architect.js, здесь - зачем она нужна, как строится, чинится и чем полезна.
const at=o=>v(o.body.translation());
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const up=new V(0,1,0);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const s=size(o);return Math.hypot(s[0],s[2])*.5};
const pick=l=>l[Math.floor(Math.random()*l.length)];
export {HEAVY};
// needs - что должно быть построено раньше. gives - чем постройка полезна базе.
export const dreams={
  home:{title:'Дом',needs:[],trait:'neat',gives:'сон, зарядка и укрытие',why:['Хочу свой угол: чтобы было где отдохнуть и спрятаться.','С дома начинается любая база.'],done:'Дом готов! С него начнётся моя база.'},
  power:{title:'Энергостанция',needs:['home'],trait:'inventive',gives:'энергия для всей базы',why:['Ночью темно, а зарядка еле тянет. Нужна своя энергия.','Поймаю солнце и запасу его на ночь.'],done:'Ток пошёл! Теперь база живёт сама.'},
  workshop:{title:'Мастерская',needs:['power'],trait:'inventive',gives:'детали печатает принтер, стройка быстрее',why:['Устал делать каждую деталь руками. Построю мастерскую.','Энергия есть. Пора завести принтер.'],done:'Мастерская работает! Стройка пойдёт быстрее.'},
  beacon:{title:'Маяк',needs:['power'],trait:'bold',gives:'свет на весь ангар и дрон-помощник',why:['Построю маяк. С него видно всё, и там поселится дрон.','Нужен помощник с крыльями. И маяк, чтобы он не заблудился.'],done:'Маяк горит! Дрон, взлёт!'},
  stadium:{title:'Стадион',needs:['home'],trait:'playful',gives:'место для футбола',why:['Работа работой, а базе нужен стадион.','Мечтаю о настоящих воротах. Хватит бить в стену.'],done:'Стадион открыт! Первый матч сегодня.'},
  pads:{title:'Телепорт',needs:['workshop'],trait:'inventive',gives:'короткая дорога через ангар',why:['База разрослась, далеко ходить. Сделаю телепорт.'],done:'Телепорт настроен! Шаг - и я на другом конце.'},
  rocket:{title:'Космодром',needs:['workshop','beacon'],trait:'bold',gives:'полёты',why:['Всё готово для главного. Строю ракету!','Дом есть, энергия есть. Пора в небо.'],done:'Ракета собрана. Все от винтов!'}
};
const whose={home:'мой дом',power:'мою энергостанцию',workshop:'мою мастерскую',beacon:'мой маяк',stadium:'мой стадион',pads:'мой телепорт',rocket:'мою ракету'};
export const order=Object.keys(dreams);
// Один порядок для принятия решений и маршрута в летописи. Общие этапы встречаются один раз.
const routes=Object.fromEntries(order.map(id=>{
  const needed=new Set([id]);
  for(const key of needed)for(const step of dreams[key].needs)needed.add(step);
  return [id,order.filter(k=>needed.has(k))];
}));
const leads=(k,target)=>k!==target&&routes[target].includes(k);
const keep=['stage','type','data','mass','free','loose','ground','clamp','active','rpm','gain','charge','paint','far','extra'];
const num=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
// Проверка сохранённой базы перед загрузкой.
export function validTown(t,count){
  if(t===undefined)return true;
  const vec=(a,n,m)=>Array.isArray(a)&&a.length===n&&a.every(k=>num(k,-m,m)),word=(w,n)=>typeof w==='string'&&w.length<n;
  const slot=s=>s&&(s.type==='custom'?validateSketch(s.data):Object.hasOwn(parts,s.type)&&!s.data)&&word(s.stage,30)&&vec(s.p,3,26)&&vec(s.rot,4,1.01)&&
    Number.isInteger(s.o)&&s.o>=-1&&s.o<count&&(s.mass===undefined||num(s.mass,1,500))&&(s.rpm===undefined||num(s.rpm,-240,240))&&(s.paint===undefined||Object.hasOwn(paints,s.paint));
  const house=b=>b&&Object.hasOwn(dreams,b.id)&&word(b.name,90)&&vec(b.at,3,13)&&num(b.yaw,-7,7)&&(b.palette===undefined||Object.hasOwn(palettes,b.palette))&&Array.isArray(b.slots)&&b.slots.length<=60&&b.slots.every(slot)&&
    (b.restartHold===undefined||typeof b.restartHold==='boolean')&&
    (b.pilot===undefined||b.id==='rocket'&&!b.planning&&validPilot(b.pilot))&&
    (b.flights===undefined||Number.isSafeInteger(b.flights)&&b.flights>=0)&&(b.best===undefined||num(b.best,0,24))&&
    (b.planning===undefined||b.planning===true&&!b.finished&&!b.slots.length)&&
    (b.tags===undefined||Array.isArray(b.tags)&&b.tags.length<30&&b.tags.every(x=>word(x,40)));
  const line=l=>l&&word(l.text,200)&&num(l.day,0,9999);
  return !!t&&(t.choice===undefined||t.choice==='auto'||Object.hasOwn(dreams,t.choice))&&
    Array.isArray(t.list)&&t.list.length<=8&&t.list.every(house)&&new Set(t.list.map(b=>b.id)).size===t.list.length&&
    (t.log===undefined||Array.isArray(t.log)&&t.log.length<=80&&t.log.every(line));
}
export function createDream({robot,world:space,tech,objects,links,attached,reserved,settings,spawn,drop,connect,detach,say,eyes,walk,feel,flash,sound,remember,inventor,traits,storage,haste=()=>1,mine=()=>{},blame=()=>true}){
  const KEY='kinetica_dreams_v1';let built=[];
  try{const d=JSON.parse(storage?.getItem(KEY)||'[]');if(Array.isArray(d))built=d.filter(x=>dreams[x])}catch{}
  const architect=createArchitect({storage,traits});
  // town - все постройки базы. goal - та, с которой робот работает прямо сейчас; main - незаконченная.
  const town=[],log=[];
  let goal=null,main=null,choice='auto',run=null,rested=0,ahead=null,looked=0;
  const here=()=>at(robot),day=()=>tech?.clock.day||0;
  const note=text=>{log.push({day:day(),text});if(log.length>60)log.splice(1,1)};
  const find=id=>town.find(b=>b.id===id),has=id=>!!find(id)?.finished;
  const free=o=>objects.includes(o)&&!o.fixed&&!reserved(o)&&!attached(o).length&&!o.inventing&&!o.dream;
  const world=(p,b=goal)=>p.clone().applyQuaternion(b.turn).add(b.at);
  const pose=(s,b=goal)=>({p:world(s.p,b),q:b.turn.clone().multiply(s.rot)});
  function standing(s,b=goal){
    if(!s.o||!objects.includes(s.o))return false;
    if(b.id==='rocket'&&b.opened){
      if(s.clamp&&(b.tipped||b.reSeat))return false;
      if(!s.ground||s.clamp){
        const body=b.slots.find(t=>t.clamp)?.o;
        if(!body||!objects.includes(body)||real(s.o.body)!==real(body.body))return false;
        if(b.flying||b.tipped||b.reSeat)return true;
      }
      return at(s.o).distanceTo(pose(s,b).p)<.32;
    }
    return s.free||s.landed||s.loose&&!s.far||b.flying||b.tipped||at(s.o).distanceTo(pose(s,b).p)<.32;
  }
  const slots=()=>goal?.slots||[];
  // Где строить: свободная площадка у стены. Соседние постройки обходит, мелочь потом уберёт.
  function site(r,small){
    let best,top=-Infinity;
    const spots=[[8.6,8.6],[-8.6,8.6],[8.6,-8.6],[-8.6,-8.6],[9.2,0],[-9.2,0],[0,9.2],[0,-9.2]];
    if(small)for(let k=0;k<24;k++)for(const q0 of [5.4,6.4,7.6,9,10.4])spots.push([Math.sin(k*Math.PI/12)*q0,Math.cos(k*Math.PI/12)*q0]);
    for(const [x,z] of spots){
      const c=new V(x,0,z);if(Math.max(Math.abs(x),Math.abs(z))+r>12.9||Math.hypot(x,z)<3.6+r)continue;
      if(town.some(b=>flat(b.at,c)<r+b.radius+1.15))continue;
      const near=objects.filter(o=>o.type!=='base'&&o.type!=='deck'&&flat(at(o),c)<r+wide(o));
      if(near.some(o=>o.fixed||o.dream||attached(o).length))continue;
      const home=find('home'),s=-near.length*2-flat(c,here())*.12+Math.random()-(home&&!small?flat(c,home.at)*.12:0);if(s>top){top=s;best=c}
    }
    return best;
  }
  // Что строить дальше: сначала то, без чего не обойтись, потом то, к чему лежит душа.
  const ready4=id=>!find(id)&&dreams[id].needs.every(has);
  function wish(){
    const open=order.filter(ready4);
    const target=choice!=='auto'&&!find(choice)?choice:null;
    let id=target?open.find(k=>k===target||leads(k,target)):null;
    id??=open.map(k=>[k,1.1*order.filter(x=>leads(k,x)).length*.3+traits[dreams[k].trait]*.8+Math.random()*.25]).sort((a,b)=>b[1]-a[1])[0]?.[0];
    if(!id)return grow();
    const d=dreams[id],small=id==='pads',c=site(small?1.45:3.3,small);
    if(!c)return false;
    const yaw=Math.atan2(-c.x,-c.z);
    goal=main={id,title:d.title,at:c,yaw,turn:new Q().setFromAxisAngle(up,yaw),slots:null,radius:small?1.5:3.3,finished:false,used:0,level:1,name:d.title,plan:architect.design(id,{yaw,room:Math.min(30,availableParts(objects)-20)}),drafts:[]};
    town.push(goal);
    say(target&&target!==id?'Цель — '+dreams[target].title.toLowerCase()+'. Сначала '+d.title.toLowerCase()+'. '+pick(d.why):pick(d.why),5);
    if(!log.length)note('Начал строить базу.');return true;
  }
  // Когда всё построено, база растёт дальше: двор вокруг каждой постройки.
  function grow(){
    const b=town.filter(x=>x.finished&&!x.adrift&&x.level<2&&x.id!=='rocket'&&x.id!=='pads').sort((a,c)=>flat(a.at,here())-flat(c.at,here()))[0];
    if(!b||availableParts(objects)<24)return false;
    const {list}=dress(b.slots,b.palette),added=[];
    for(const tries of list){
      const fit=tries.find(set=>set.every(s=>{const w=pose(s,b);return Math.max(Math.abs(w.p.x),Math.abs(w.p.z))<12.6&&Math.hypot(w.p.x,w.p.z)>4.3&&!town.some(x=>x!==b&&flat(x.at,w.p)<x.radius+.5)&&
        !(space&&overlap(space,[{f:fitting(s.type,shapeOf(s)),p:w.p,q:w.q}])>.01)&&!added.some(a=>flat(pose(a,b).p,w.p)<1.1)}));
      if(fit)added.push(...fit);
    }
    b.level=2;if(!added.length)return grow();
    b.slots.push(...added.map(s=>({...s,extra:true})));b.finished=false;goal=main=b;
    say(['Базе не хватает уюта. Займусь двором.','Вокруг постройки пусто. Наведу красоту.']);return true;
  }
  const shapeOf=s=>s.data?{vertices:new Float32Array(s.data.points.flatMap(([x,y])=>[x,y,-s.data.depth/2,x,y,s.data.depth/2]))}:null;
  const left=()=>slots().filter(s=>!standing(s));
  const done=(b=goal)=>b?.slots?b.slots.filter(s=>standing(s,b)).length:0;
  // Всё ли на месте. Если постройку сломали, робот это видит, расстраивается и чинит.
  function inspect(){
    let worst=null;
    for(const b of town){
      if(!b.slots||(b.adrift=relocated(b)))continue;
      // Бочка у крыльца - украшение: сдвинули, пусть стоит там. Унесли далеко - больше не часть дома.
      b.slots=b.slots.filter(s=>{
        if(!s.loose||s.far||!s.o||run?.slot===s)return true;
        const inv=b.turn.clone().invert();
        if(objects.includes(s.o)&&flat(at(s.o),b.at)<b.radius+2){s.p=at(s.o).sub(b.at).applyQuaternion(inv);s.rot=inv.multiply(q(s.o.body.rotation()));return true}
        delete s.o.dream;return false;
      });
      let lost=0;
      for(const s of b.slots)if(s.o&&!standing(s,b)&&run?.slot!==s){
        if(objects.includes(s.o))delete s.o.dream;s.o=null;lost++;
      }
      if(!lost)continue;
      const was=b.finished;b.finished=false;b.hurt=(b.hurt||0)+lost;
      if(!worst||lost>worst.lost)worst={b,lost,was};
    }
    if(!worst)return;
    const {b,was}=worst;
    if(!run||run.phase!=='enjoy'){if(!run)goal=main=b}
    // Обижается, только если это сделал игрок. Свою ошибку признаёт.
    if(!settings.create&&b.id==='rocket'){
      const missing=b.slots.find(s=>!standing(s,b));
      const request='Космодром · нужна деталь «'+(parts[missing?.type]?.[0]||missing?.stage||'корпус')+'». Создание выключено.';
      b.problem=request;note(request);say(request);return;
    }
    if(!blame()||b.id==='rocket'){feel('fail');say(['Не устояло. Сам не рассчитал, поправлю.','Покосилось. Переделаю крепче.']);return}
    feel('ruined');architect.learn(b.tags,-.02);if(was)note('Кто-то сломал '+whose[b.id]+'. Чиню.');
    say(was?['Кто сломал '+whose[b.id]+'?!','Я же только построил!']:['Эй! Это была часть стройки.','Опять чинить. Ну спасибо.']);
  }
  function current(){ // чем заняться: сперва починить, потом достроить, потом новая глава
    if(run)return goal;
    const broken=main&&!main.finished&&town.includes(main)?main:town.find(b=>!b.finished);
    return goal=main=broken||(main&&town.includes(main)?main:null);
  }
  const more=()=>order.some(ready4)||town.some(b=>b.finished&&b.level<2&&b.id!=='rocket'&&b.id!=='pads')&&availableParts(objects)>24;
  function need(mood,time){
    if(!spawn||time<rested)return 0;
    const b=current();
    if(!b)return settings.create&&more()?74:0;
    if(b.finished||b.blocked||!settings.create&&!b.reSeat)return 0;
    return 78+mood.joy*14+mood.proud*8-mood.bored*30-mood.fear*30;
  }
  function begin(time,record=true){
    if(!spawn)return false;
    inspect();const b=current();
    if(b?.blocked||!b?.reSeat&&(!settings.create||availableParts(objects)<(b?.opened?1:20)))return false;
    if((!b||b.finished)&&!wish())return false;
    if(goal.finished)return false;
    if(record)remember?.();
    run={phase:goal.tipped||goal.reSeat?'right':'clear',time:0,wait:0,count:0,start:time};return true;
  }
  function hold(o){
    if(o.body.isDynamic())o.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true);
    ghost(o,true);o.inventing=true;eyes.expectImpact(o,30);
  }
  // Отпустить деталь так, чтобы она не осталась внутри чужой.
  function release(o,placed){
    if(!objects.includes(o))return;
    ghost(o,false);delete o.inventing;
    if(!o.body.isDynamic()&&!o.fixed){o.body.setBodyType(R.RigidBodyType.Dynamic,true);o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true)}
    if(!placed&&space)untangle(space,[o]);
  }
  function guide(o,p,rot,dt,speed){
    const b=o.body,d=p.clone().sub(at(o)),now=q(b.rotation()),ready=d.length()<.006&&now.angleTo(rot)<.01;
    b.setNextKinematicTranslation(at(o).add(d.clampLength(0,dt*speed)));b.setNextKinematicRotation(now.rotateTowards(rot,dt*6));return ready;
  }
  // Рабочее место: всегда снаружи постройки, поближе к роботу и к нужной детали.
  const hub=s=>s?.far?{at:pose(s).p.setY(0),radius:.9}:goal;
  function post(p,s){
    let best,top=Infinity;const me=here(),c=hub(s),R0=c.radius+.95;
    for(const extra of [0,.7])for(let k=0;k<16;k++){
      const g=c.at.clone().add(new V(Math.sin(k*Math.PI/8)*(R0+extra),0,Math.cos(k*Math.PI/8)*(R0+extra)));
      if(Math.max(Math.abs(g.x),Math.abs(g.z))>12.1||Math.hypot(g.x,g.z)<4.1)continue;
      if(objects.some(o=>!o.inventing&&o.type!=='deck'&&o.type!=='base'&&!(o.type==='drone')&&at(o).y<2.2&&flat(at(o),g)<.75+wide(o)))continue;
      const w=flat(g,p)+flat(g,me)*.7+extra;if(w<top){top=w;best=g}
    }
    return best;
  }
  const within=s=>flat(here(),hub(s).at)<hub(s).radius+.45;
  function letGo(){if(ahead?.task&&!ahead.task.done&&tech)for(const o of objects)if(o.type==='drone'&&o.task===ahead.task)tech.release(o);ahead=null}
  function cancel(){if(run?.o)release(run.o);if(run?.held)letDown(run);letGo();run=null;goal=main}
  function finish(text,ok=true,pause=4){if(run?.o)release(run.o);if(run?.held)letDown(run);const start=run?.start||0,spent=run?.time||0;run=null;rested=start+spent+pause;goal=main;return {done:true,text,ok}}
  // Сварить новую деталь со всем, чего она касается: постройка держится сама.
  function join(s){
    if(s.loose)return;
    const a=pose(s);
    const box=(z,rot)=>{const m=new V();for(const [k,l] of [[new V(1,0,0),z[0]],[new V(0,1,0),z[1]],[new V(0,0,1),z[2]]]){const d=k.applyQuaternion(rot);m.add(new V(Math.abs(d.x),Math.abs(d.y),Math.abs(d.z)).multiplyScalar(l/2))}return m};
    const mineBox=box(size(s.o),s.rot);
    for(const t of slots())if(t!==s&&t.o&&standing(t)&&!t.free&&!t.loose&&!(s.ground&&!s.clamp)&&!(t.ground&&!t.clamp)){
      const other=box(size(t.o),t.rot),d=t.p.clone().sub(s.p);
      if(!['x','y','z'].every(k=>Math.abs(d[k])<mineBox[k]+other[k]+.05)||links.length>=cap.links-10||attached(s.o).some(l=>l.a===t.o||l.b===t.o))continue;
      const hit=t.o.collider.contactCollider(s.o.collider,.05);
      if(hit)connect(t.o,s.o,'weld',a.p.clone().lerp(pose(t).p,.5),'x');
    }
    moor(s);
  }
  function moor(s,b=goal){
    // Фонарь во дворе и станки ни к чему не прикасаются, но стоят на общей плите: вся постройка - одно тело.
    if(s.free||s.loose||s.ground&&!s.clamp||b.id==='rocket'&&!s.clamp&&attached(s.o).length)return;
    const hub=b.slots.find(t=>t!==s&&t.o&&standing(t,b)&&!t.free&&!t.loose&&!(t.ground&&!t.clamp));
    if(!hub||s.o.body.whole&&s.o.body.whole===hub.o.body.whole||links.length>=cap.links-10||attached(s.o).some(l=>l.a===hub.o||l.b===hub.o))return;
    connect(hub.o,s.o,'weld',pose(s,b).p.lerp(pose(hub,b).p,.5),'x');
  }
  // Где постройка стоит на самом деле: её могли передвинуть целиком или опрокинуть.
  function frameOf(b){
    const n=new Map();for(const s of b.slots||[])if(s.o&&objects.includes(s.o)&&!s.free&&!s.loose&&s.o.body.whole)n.set(s.o.body.whole,(n.get(s.o.body.whole)||0)+1);
    const [w,count]=[...n].sort((x,y)=>y[1]-x[1])[0]||[];if(!w||count<3)return null;
    const s=b.slots.find(s=>s.o?.body.whole===w),turn=q(s.o.body.rotation()).multiply(s.rot.clone().invert()),place=at(s.o).sub(s.p.clone().applyQuaternion(turn));
    return {w,turn,place,tilt:up.clone().applyQuaternion(turn).angleTo(up),calm:v(w.body.linvel()).length()+v(w.body.angvel()).length()<.12,own:o=>o.body.whole===w};
  }
  // Дом сменил место: бочки у крыльца остаются, где стояли. Далёкие больше к нему не относятся.
  function resettle(b){
    const inv=b.turn.clone().invert();
    b.slots=b.slots.filter(s=>{
      if(!s.loose&&!s.free&&!s.far||!s.o)return true;
      const p=at(s.o).sub(b.at);if(Math.hypot(p.x,p.z)>b.radius+1&&!s.free&&!s.far){delete s.o.dream;return false}
      s.p=p.applyQuaternion(inv);s.rot=inv.clone().multiply(q(s.o.body.rotation()));return true;
    });
  }
  const tableOf=b=>b.slots.find(s=>s.ground&&s.type==='panel');
  // Стартовый стол и заправочные бочки не приварены к корпусу.
  // Их нельзя обнулять как потерянные при смещении самой ракеты.
  function rocketPosition(b,f){
    const table=tableOf(b),pad=table?.o,live=pad&&objects.includes(pad);
    const stable=b.lastPlace?.distanceTo(f.place)<.055&&b.lastTurn?.angleTo(f.turn)<.075;
    b.lastPlace=f.place.clone();b.lastTurn=f.turn.clone();
    if(!f.calm&&!stable||b.slots.some(s=>s.o&&reserved(s.o)))return true;
    const c=live?at(pad):null,offPlane=!live||Math.abs(c.y-table.p.y)>.05||
      up.clone().applyQuaternion(pad.body.rotation()).y<.99;
    const tipped=f.tilt>.1;
    const misplaced=offPlane||flat(c,f.place)>.22||Math.abs(f.place.y)>.075;
    if(tipped||misplaced){
      const fingerprint=[tipped,live&&pad.fixed,settings.create,objects.some(o=>o.type==='panel'&&free(o)),availableParts(objects)>0,...[f.place,c].flatMap(p=>p?p.toArray().map(x=>Math.round(x*4)):['-'])].join(',');
      if(fingerprint!==b.issueKey){
        b.issueKey=fingerprint;b.failures=0;b.blocked=false;
        b.problem=tipped?'Корпус наклонён':!live?'Нет стартового стола':offPlane?'Стол стоит неровно':'Ракета вне стола';
        if(!b.reSeat)note(b.problem+'. Проверяю опору.');
        if(!live&&!settings.create&&!objects.some(o=>o.type==='panel'&&free(o))){
          b.problem='Нужна свободная плита для стартового стола. Создание выключено.';
          b.blocked=true;note(b.problem);say(b.problem);
        }
      }
      b.tipped=tipped;b.reSeat=true;b.finished=false;return true;
    }
    const moved=flat(f.place,b.at)>.22||b.turn.angleTo(f.turn)>.1;
    if(moved){
      const front=new V(0,0,1).applyQuaternion(f.turn);
      b.at.copy(f.place).setY(0);b.yaw=Math.atan2(front.x,front.z);b.turn.setFromAxisAngle(up,b.yaw);
      // Свободные баки остаются на своих местах при переносе стола вместе с корпусом.
      for(const s of b.slots)if(s.ground&&!s.clamp&&s!==table&&s.o&&objects.includes(s.o)){
        s.p=at(s.o).sub(b.at).applyQuaternion(b.turn.clone().invert());
        s.rot=b.turn.clone().invert().multiply(q(s.o.body.rotation()));
      }
      note('Космодром перемещён вместе со столом.');
    }
    const repaired=b.reSeat;
    b.tipped=b.reSeat=b.blocked=false;b.failures=0;b.issueKey='';
    if(repaired&&done(b)===b.slots.length){b.finished=true;b.problem='';note('Ракета снова на столе.')}
    return false;
  }
  // Возвращает true, если с постройкой сейчас не надо сверять чертёж: её держат в руках или она лежит на боку.
  function relocated(b){
    if(b.flying||run?.phase==='right'&&goal===b)return true;
    const f=frameOf(b);if(!f)return false;
    if(b.id==='rocket'&&b.opened)return rocketPosition(b,f);
    const far=f.place.distanceTo(b.at),yaw=new V(0,0,1).applyQuaternion(f.turn),turned=Math.abs(b.turn.angleTo(f.turn));
    if(far<.12&&turned<.05){b.tipped=false;return false}
    if(!f.calm||b.slots.some(s=>s.o&&reserved(s.o)))return true;
    if(f.tilt>.1||Math.abs(f.place.y)>.12){if(!b.tipped){b.tipped=true;b.finished=false;feel(blame()?'ruined':'fail');note('Нужно выровнять '+whose[b.id]+'.');say('Постройка накренилась. Сейчас подниму.')}return true}
    b.at.copy(f.place).setY(0);b.yaw=Math.atan2(yaw.x,yaw.z);b.turn.setFromAxisAngle(up,b.yaw);b.tipped=false;resettle(b);
    if(far>.6){feel('news');note('Переезд: '+b.title.toLowerCase()+' теперь на новом месте.');say(['Переезд? Ладно, вид отсюда не хуже.','Переставили '+whose[b.id]+'. Запомню новый адрес.'])}
    return false;
  }
  // Помощники заранее готовят следующую деталь: принтер печатает, дрон приносит к стройке.
  function prepare(){
    if(!tech||!run||!goal?.slots||run.phase==='enjoy')return;
    const next=left().find(s=>s!==run.slot&&!s.data&&!(s.mass>120));
    if(ahead&&(!ahead.slot||ahead.slot.o||!goal.slots.includes(ahead.slot)))letGo();
    if(!next||ahead&&ahead.slot!==next&&(ahead.item||ahead.print))return;
    ahead??={slot:next};const a=ahead;if(a.task)return;
    if(!a.item){
      if(a.print){ // ждём принтер
        if(!objects.includes(a.print)){ahead=null;return}
        if(!a.print.job&&a.print.made&&objects.includes(a.print.made)&&free(a.print.made)){a.item=a.print.made;mine([a.item])}
        return;
      }
      const lying=objects.filter(o=>free(o)&&o!==run.o&&o!==run.find&&o.type===next.type&&o.mass===parts[next.type]?.[2]).sort((x,y)=>flat(at(x),goal.at)-flat(at(y),goal.at))[0];
      if(lying)a.item=lying;
      else{const p=objects.find(o=>o.type==='printer'&&o.active!==false&&!o.job&&!reserved(o));if(p&&availableParts(objects)>6&&tech.print(p,next.type,'robot')){a.print=p;p.made=null}return}
    }
    if(!free(a.item)){ahead=null;return}
    if(flat(at(a.item),goal.at)>goal.radius+2.2&&run.slot){const g=post(pose(next).p,next);if(g){const p=g.clone().add(g.clone().sub(goal.at).setY(0).normalize().multiplyScalar(.2)).setY(size(a.item)[1]*.5+.03);a.task=tech.fetch(a.item,p,new Q())}}
  }
  function tick(dt){
    const r=run,out={move:new V(),turn:undefined,attention:null,status:goal.title},p=here();
    r.time+=dt;r.wait+=dt;
    const face=(a,work=0)=>{const d=a.clone().sub(p);out.turn=Math.atan2(d.x,d.z);out.attention={point:a.clone(),work}};
    const next=(phase,text)=>{r.phase=phase;r.wait=0;if(text)say(text,4)};
    if(goal.plan){ // придумывает вид, пока идёт к площадке и расчищает её
      const g=goal.plan.next();
      if(g.done){
        goal.plan=null;const look=g.value;
        if(!look?.slots){town.splice(town.indexOf(goal),1);goal=main=null;return finish('Ничего не придумалось. Попробую позже.',false,20)}
        Object.assign(goal,{slots:look.slots,name:look.name,tags:look.tags,palette:look.palette,radius:Math.max(1.4,footprint(look.slots))});
        if(goal.id==='pads')second();
        architect.remember(look);goal.told=look.tried;
      }else if(g.value.drafts.length)goal.drafts=g.value.drafts;
    }
    if(r.phase==='freight'){ // тяжёлый груз везёт машина, которую робот изобретает сам
      if(inventor.active){const i=inventor.step(dt);if(!i.done)return i;r.text=i.text;r.won=i.ok}
      const s=r.slot;inventor.recycle(0);
      if(!objects.includes(s.cargo)){s.cargo=null;return finish('Груз пропал. Поищу другой.',false)}
      for(const l of attached(s.cargo))detach(l);
      r.o=s.cargo;hold(r.o);next('place',r.won?'Машина довезла. Дальше поставлю сам.':'Машина не справилась. Дотащу на усилителях, медленно.');return out;
    }
    if(r.phase==='right')return right(r,dt,out,face);
    if(r.phase==='enjoy')return enjoy(r,dt,out,face,next);
    if(r.phase!=='clear')prepare();
    if(r.phase==='clear'){ // площадка: убрать только то, что мешает стройке
      const junk=r.o||objects.find(o=>free(o)&&o.mass<=120&&flat(at(o),goal.at)<goal.radius+wide(o)&&!slots().some(s=>s.o===o||s.cargo===o));
      if(!junk||r.count>7){
        if(!goal.slots){ // место готово раньше, чем вид: подходит и прикидывает на месте
          out.status='Придумываю вид · '+goal.title.toLowerCase();const g=post(goal.at);
          if(g&&flat(p,g)>1)walk(g,.8,dt,null,null);else face(goal.at.clone().setY(1.2),.4);
          return out;
        }
        if(goal.told){
          if(!r.show){r.show=1;r.wait=0;say(['Набросков было '+goal.told+'. Беру: '+goal.name.toLowerCase()+'.','Перебрал '+goal.told+' видов. Нравится: '+goal.name.toLowerCase()+'.'],5)}
          const g=post(goal.at);if(r.wait<9&&(r.wait<3.4||g&&flat(p,g)>1)){if(g&&flat(p,g)>1)walk(g,.8,dt,null,null);else face(goal.at.clone().setY(1.6),.5);out.status=(r.wait<2.2?'Выбираю вид · ':'Смотрю на проект · ')+goal.title.toLowerCase();return out}
          goal.told=0;
        }
        next('choose');return out;
      }
      out.status='Расчищаю место · '+goal.title.toLowerCase();
      if(!r.o){
        face(at(junk));
        if(walk(at(junk),2.2,dt,null,junk)||r.wait>9){
          const away=at(junk).sub(goal.at).setY(0);if(away.lengthSq()<.1)away.copy(goal.at).negate();
          r.o=junk;r.to=goal.at.clone().addScaledVector(away.normalize(),goal.radius+1.6).clamp(new V(-11.5,0,-11.5),new V(11.5,0,11.5)).setY(size(junk)[1]*.5+.02);
          if(flat(r.to,goal.at)<goal.radius+.9)r.to.copy(goal.at).multiplyScalar(Math.max(.1,1-(goal.radius+1.9)/Math.hypot(goal.at.x,goal.at.z))).setY(size(junk)[1]*.5+.02);
          hold(junk);r.wait=0;
        }
        return out;
      }
      face(at(r.o),1);
      if(guide(r.o,r.to,new Q(),dt,4*haste())||r.wait>5){release(r.o);r.o=null;r.count++;r.wait=0}
      return out;
    }
    if(r.phase==='choose'){
      const s=left()[0];
      if(!s)return complete(r);
      if(goal.reSeat||goal.tipped){next('right');return out}
      r.slot=s;r.stage=s.stage;
      if(s.mass>120&&!s.cargo){ // тяжёлое лежит в стороне: руками не унести
        let c;for(const [x,z] of [[0,1],[1,0],[0,-1],[-1,0],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]]){
          const w=pose(s).p.clone().add(new V(x*5.4,0,z*5.4)).setY(.46);
          if(Math.max(Math.abs(w.x),Math.abs(w.z))>10.3||Math.hypot(w.x,w.z)<4.8||flat(w,goal.at)<goal.radius+1.1||town.some(b=>b!==goal&&flat(b.at,w)<b.radius+1))continue;
          const gap=Math.min(...objects.filter(o=>o.type!=='base'&&o.type!=='deck').map(o=>flat(at(o),w)-wide(o)),9);
          if(gap>1.3&&(!c||gap>c.gap))c={w,gap};
        }
        if(c&&settings.create&&availableParts(objects)){s.cargo=spawn(s.type,c.w,new Q(),{mass:s.mass,paint:'cobalt'});s.cargo.dream=true;flash?.(c.w,0x4bf9e7,.3)}
      }
      if(s.cargo&&objects.includes(s.cargo)){
        const to=pose(s).p.clone().setY(0);
        const no=inventor.begin({kind:'haul',o:s.cargo,goal:to,key:'dream',once:true,score:0,text:s.stage+' весит '+s.mass+' кг. Руками не донести, нужна машина.'});
        if(!no){r.phase='freight';return out}
        r.o=s.cargo;hold(r.o);next('place','Тяжело, но попробую сам.');return out;
      }
      // Деталь уже готовят помощники? Берёт у них. Иначе ищет в ангаре, а если такой нет, печатает на месте.
      if(ahead?.slot===s&&ahead.item&&objects.includes(ahead.item)&&(ahead.task&&!ahead.task.failed||free(ahead.item))){r.find=ahead.item;r.o=null;next(ahead.task&&!ahead.task.done?'parcel':'fetch');return out}
      const same=objects.filter(o=>free(o)&&o.type===s.type&&!s.data&&o.mass===parts[s.type]?.[2]&&!(o.type==='drone')).sort((a,b)=>flat(at(a),p)-flat(at(b),p))[0];
      r.o=null;r.find=same;next(same?'fetch':'print');
      if(goal.said!==s.stage){goal.said=s.stage;say([s.stage+'. Поехали.','Следующий этап: '+s.stage.toLowerCase()+'.']);}
      return out;
    }
    const s=r.slot,to=s&&pose(s);
    out.status=goal.title+' · '+s.stage.toLowerCase()+' · '+done()+' из '+slots().length;
    if(r.phase==='parcel'){ // дрон уже летит с деталью
      const t=ahead?.task;if(!t||t.failed||!objects.includes(r.find)||r.wait>8){letGo();next(free(r.find)?'fetch':'choose');return out}
      out.status='Жду посылку от дрона';face(at(r.find));
      if(t.done)next('fetch');return out;
    }
    if(r.phase==='fetch'){
      const o=r.find;if(!free(o)){next('choose');return out}
      face(at(o));
      if(walk(at(o),2.1,dt,null,o)||r.wait>12){r.o=o;hold(o);if(ahead?.item===o)ahead=null;next('carry')}
      return out;
    }
    const front=new V(Math.sin(robot.yaw)*1.3,.35,Math.cos(robot.yaw)*1.3).add(p);
    // Стоять внутри стройки нельзя: зажмёт между деталями.
    if(['print','carry','place'].includes(r.phase)&&(r.phase==='print'||r.phase==='carry'||within(s))){
      if(r.spotFor!==s){r.spotFor=s;r.spot=post(to.p,s);r.walked=0;r.close=0}
      if(r.spot&&(within(s)||flat(p,r.spot)>1.1)&&(r.walked+=dt)<16){
        if(r.o){guide(r.o,new V(Math.sin(robot.yaw)*1.3,.45,Math.cos(robot.yaw)*1.3).add(p),to.q,dt,7);out.attention={point:at(r.o),work:.6}}
        // Почти дошёл, но ещё в круге стройки: последний шаг делает сам, а не ждёт маршрута.
        if(walk(r.spot,.7,dt,null,r.o||null)){
          if(!within(s)||(r.close+=dt)>1.5)r.walked=99;
          else{const d=p.clone().sub(hub(s).at).setY(0);out.move.copy(d.lengthSq()>.01?d.normalize():new V(0,0,1)).multiplyScalar(.45)}
        }
        r.wait=0;return out;
      }
      if(r.phase==='carry'){next('place');return out}
    }
    if(r.phase==='print'){
      face(to.p,1);
      if(r.wait<.35)return out;
      if(!settings.create)return finish('Нужна деталь «'+(parts[s.type]?.[0]||s.stage)+'». Создание выключено.',false,15);
      if(availableParts(objects)<=(goal.opened?0:2))return finish('Ангар полон. Сделаю паузу.',false,40);
      r.o=spawn(s.type,front,to.q.clone(),{active:s.active??false,rpm:s.rpm??undefined,gain:s.gain,charge:s.charge,...(s.data?{data:s.data}:{}),...(s.paint?{paint:s.paint}:{}),...(s.mass&&s.mass<=120?{mass:s.mass}:{})});
      hold(r.o);flash?.(front,0x4bf9e7,.2);next('carry');return out;
    }
    const o=r.o;
    if(!o||!objects.includes(o)){r.o=null;next('choose');return out}
    if(reserved(o)){r.o=null;release(o,true);return finish('Забираешь? Ладно, возьму другую.',true,3)}
    if(r.phase==='place'){
      face(to.p,1);
      const slow=o.mass>120?2.2:5.5,far=flat(at(o),to.p)>.03,high=Math.max(to.p.y+.75,...(s.far?[]:slots().filter(x=>standing(x)&&!x.far)).map(x=>pose(x).p.y+.75),1.2);
      // Кто-то поставил на это место чужую вещь? Сначала её отодвинуть, а не вдавливать свою.
      if(!far&&space&&!r.checked){
        r.checked=true;const alien=objects.find(x=>x!==o&&!x.dream&&!x.fixed&&!x.inventing&&x.type!=='deck'&&x.mass<=150&&overlap(space,[{f:fittingOf(o),p:to.p,q:to.q}],b=>b!==real(x.body))>.02);
        if(alien&&(r.moved=(r.moved||0)+1)<5){
          for(const l of attached(alien).slice())detach(l);
          const away=at(alien).sub(goal.at).setY(0);if(away.lengthSq()<.05)away.copy(here()).sub(goal.at).setY(0);
          alien.body.setTranslation(goal.at.clone().addScaledVector(away.normalize(),goal.radius+1.3).clamp(new V(-12,0,-12),new V(12,0,12)).setY(size(alien)[1]*.5+.4),true);
          untangle(space,[alien]);eyes.expectImpact(alien,4);flash?.(at(alien),0xffaf39,.2);say('Тут место моей детали. Твою переставил рядом.');r.checked=false;
        }
      }
      const target=!far?to.p:at(o).y<high-.03?at(o).setY(high):to.p.clone().setY(high);
      if(guide(o,target,to.q,dt,slow*haste()*(has('workshop')?1.3:1))||r.wait>16){
        if(far&&r.wait<16)return out;
        o.body.setTranslation(to.p,true);o.body.setRotation(to.q,true);
        release(o,true);r.o=null;s.o=o;s.cargo=null;delete o.proto;r.checked=false;
        if(!s.free){o.dream=true;join(s)}
        if(tech4.has(o.type)&&!attached(o).length&&(s.far||slots().filter(x=>!x.free&&!x.far).length<2))fix(o,true); // одинокую площадку прикручивает к полу
        if(s.clamp)fix(o,true); // стартовый стол держит корпус, пока ракета не готова
        if(s.rpm!==undefined){o.rpm=s.rpm}if(s.active!==undefined)o.active=s.active;else if(tech4.has(o.type)||o.type==='gyro')o.active=true;
        if(s.type==='drone'){o.active=goal.finished;s.landed=true}
        flash?.(to.p,0xffaf39,.18);sound?.(attached(o).length?'weld':'latch',to.p);feel('step');mine([o]);
        // Работает подходами: после нескольких деталей можно передохнуть или заняться другим.
        if(++r.count>=8&&left().length)return finish(pick(['Продвинулся. Передохну минутку.','Хороший темп. Сделаю паузу.','Готово '+done()+' из '+slots().length+'.']),true,2);
        next('choose');
      }
      return out;
    }
    return out;
  }
  const tech4=new Set(['lamp','charger','printer','conveyor','teleport','solar','battery']);
  // Вторая площадка телепорта: на другом конце ангара.
  function second(){
    let best,top=-Infinity;
    for(let k=0;k<24;k++)for(const r of [5.2,6.2,7.4,8.8,10.4]){
      const c=new V(Math.sin(k*Math.PI/12)*r,0,Math.cos(k*Math.PI/12)*r);
      if(Math.max(Math.abs(c.x),Math.abs(c.z))>11.8||flat(c,goal.at)<8||town.some(b=>flat(b.at,c)<b.radius+1.3)||objects.some(o=>o.type!=='deck'&&o.type!=='base'&&flat(at(o),c)<wide(o)+1.2))continue;
      const s=flat(c,goal.at)*.4-Math.min(...town.filter(b=>b!==goal).map(b=>flat(b.at,c)))*.2;if(s>top){top=s;best=c}
    }
    if(!best)return;
    const local=best.sub(goal.at).applyQuaternion(goal.turn.clone().invert()).setY(.064);
    goal.slots.push({stage:'Вторая площадка',type:'teleport',p:local,rot:new Q(),loose:true,far:true});
  }
  function complete(r){
    const first=!goal.opened;goal.finished=true;goal.problem='';goal.used=0;goal.opened=true;
    if(tech&&goal.id==='home')tech.clock.run=true; // с домом начинается жизнь по часам: день и ночь
    for(const s of slots())if(s.o&&s.type==='drone')s.o.active=true;
    if(first){built.unshift(goal.id);built.length=Math.min(30,built.length);note(goal.name+' готов'+({home:'',beacon:'',stadium:'',pads:''}[goal.id]??'а')+'.');
      try{storage?.setItem(KEY,JSON.stringify(built))}catch{}
      feel('dream');say(dreams[goal.id].done,6);
    }else{feel('done');note((goal.level>1&&!goal.hurt?'Обустроил двор: ':'Починил: ')+goal.title.toLowerCase()+'.');say(goal.hurt?['Починил. Как новенький.','Снова целое. Не ломайте больше.']:['Вот теперь красота.','Двор готов. Можно и гостей звать.']);goal.hurt=0;
      return finish('',true,8)}
    goal.hurt=0;r.phase='enjoy';r.wait=0;r.step=0;r.slot=null;
    return {move:new V(),attention:null,status:'Готово'};
  }
  // Поднять опрокинутую постройку магнитом целиком и поставить ровно, если нужно, чуть в стороне от чужих вещей.
  function right(r,dt,out,face){
    const b=goal,f=frameOf(b),p=here();out.status='Поднимаю '+whose[b.id].replace(/^\S+ /,'');
    const rocket=b.id==='rocket',table=rocket&&tableOf(b);
    const defer=reason=>{
      b.failures=(b.failures||0)+1;b.blocked=b.failures>=2;
      if(b.blocked)reason+=' Нужна помощь. Перемести стол или освободи площадку.';
      b.problem=reason;note(reason);return finish(reason,false,6);
    };
    if(!f){b.tipped=b.reSeat=false;return finish('Развалилось. Соберу заново.',false,1)}
    if(rocket){
      out.status=b.problem||'Возвращаю ракету на стол';
      const plate=table?.o;
      if(r.check){
        if(r.wait<.7)return out;
        if(!plate||!objects.includes(plate)||!f.calm||f.tilt>.1||flat(at(plate),f.place)>.22||Math.abs(f.place.y)>.075){
          if(r.wait<2.5)return out;
          return defer('Стол не удержал ракету.');
        }
        b.reSeat=b.tipped=b.blocked=false;b.problem=b.issueKey='';b.failures=0;
        if(!left().length){b.finished=true;note('Ракета снова на столе. Проверил опору.');return finish('Ракета стоит устойчиво.',true,4)}
        return finish('Ракета на столе. Осталось восстановить детали.',true,1);
      }
      if(!table)return defer('В проекте нет стартового стола.');
      if(r.held&&(r.hull!==f.w||!objects.includes(plate)||r.mates.some(s=>!objects.includes(s.o)||!f.own(s.o))||
        reserved(plate)||r.mates.some(s=>reserved(s.o))))return defer('Состав ракеты изменился. Останавливаю подъём.');
    }
    const mid=at(b.slots.find(s=>s.o&&f.own(s.o)).o);face(mid,1);
    if(!r.held){
      if(flat(p,mid)>b.radius+2.2&&r.wait<14&&!walk(mid,b.radius+2,dt,null,null))return out;
      if(rocket){
        if(!objects.includes(table.o)){
          table.o=objects.find(o=>o.type==='panel'&&free(o));
          if(!table.o&&settings.create&&availableParts(objects)){
            table.o=spawn('panel',here().setY(2.6),b.turn.clone(),{paint:table.paint});
          }
          if(!table.o)return defer('Для стартового стола нужна свободная плита.');
          table.o.dream=true;mine([table.o]);
        }
        const pad=table.o,where=pose(table);
        if(reserved(pad)||b.slots.some(s=>s.o&&reserved(s.o)))return finish('Жду, пока освободится ракета.',false,3);
        if(at(pad).distanceTo(where.p)>.06||q(pad.body.rotation()).angleTo(where.q)>.12){
          if(pad.fixed||attached(pad).length)return defer('Освободи крепление стартового стола.');
          r.o=pad;r.table=where;hold(pad);
        }
        const landing=b.slots.filter(s=>s===table||s.o&&f.own(s.o)).map(s=>({f:fittingOf(s.o),...pose(s)}));
        if(overlap(space,landing,x=>x===f.w.body||x===real(pad.body))>.04)return defer('Место на столе занято.');
      }
      r.held=true;r.hull=f.w;r.wait=0;r.mates=b.slots.filter(s=>s.o&&objects.includes(s.o)&&f.own(s.o));for(const s of r.mates)ghost(s.o,true);
      f.w.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true);
      const front=new V(0,0,1).applyQuaternion(f.turn);r.yaw=front.setY(0).length()>.3?Math.atan2(front.x,front.z):b.yaw;
      r.turn=new Q().setFromAxisAngle(up,r.yaw);
      const room=(c)=>{if(!space)return new V();const list=r.mates.map(s=>({f:fittingOf(s.o),p:s.p.clone().applyQuaternion(r.turn).add(c),q:r.turn.clone().multiply(s.rot)})),x=settle(space,list,{skip:o=>o===f.w.body,reach:1.6,rise:.3});return x.ok&&Math.abs(x.shift.y)<.2?x.shift:null};
      const lim=12.8-b.radius,here0=f.place.clone().setY(0).clamp(new V(-lim,0,-lim),new V(lim,0,lim));
      if(Math.hypot(here0.x,here0.z)<3.4+b.radius)here0.setLength(Math.min(lim,3.5+b.radius));
      const s1=!rocket&&room(here0);r.to=s1?here0.add(s1.setY(0)):b.at.clone().setY(0);r.from=f.place.clone();
      if(rocket){r.yaw=b.yaw;r.turn=b.turn.clone()}
    }
    if(r.table){
      out.status='Возвращаю стартовый стол';
      if(!guide(r.o,r.table.p,r.table.q,dt,4)){
        if(r.wait>10)return defer('Не удалось установить стартовый стол.');
        return out;
      }
      r.o.body.setTranslation(r.table.p,true);r.o.body.setRotation(r.table.q,true);
      release(r.o,true);r.o=r.table=null;r.wait=0;
    }
    const w=f.w.body,now=q(w.rotation()),s=r.mates.find(s=>s.o&&objects.includes(s.o));
    // Сначала вверх, потом ровно, потом вниз.
    const goalTurn=r.turn.clone().multiply(s.rot).multiply(s.o.body.r.clone().invert()),k=Math.min(1,r.wait/1.1),level=now.angleTo(goalTurn)<.02,high=b.radius*.9;
    const turn=now.clone().rotateTowards(goalTurn,k<1?0:dt*1.6),y=!level?high:Math.max(0,high-Math.max(0,(r.down=(r.down||0)+dt))*2.4);
    const place=r.to.clone().setY(k<1?r.from.y+(high-r.from.y)*k:y);if(k<1){place.x=r.from.x+(r.to.x-r.from.x)*k;place.z=r.from.z+(r.to.z-r.from.z)*k}
    // Точка сборки совпадает с центром площадки: считаем, где должно быть тело при таком повороте.
    const own=s.o.body,frame=turn.clone().multiply(own.r).multiply(s.rot.clone().invert()),origin=place.clone().add(s.p.clone().applyQuaternion(frame)).sub(own.p.clone().applyQuaternion(turn));
    w.setNextKinematicTranslation(origin);w.setNextKinematicRotation(turn);
    if((level&&y<=0&&k>=1)||r.wait>12){
      w.setTranslation(origin,true);w.setRotation(turn,true);space.tick++;letDown(r);
      if(rocket){r.check=true;r.held=false;r.wait=0;b.problem='Проверяю опору';return out}
      b.at.copy(r.to).setY(0);b.yaw=r.yaw;b.turn.copy(r.turn);b.tipped=false;resettle(b);flash?.(b.at.clone().setY(1),0xffaf39,.3);sound?.('latch',b.at);
      if(!left().length){b.finished=true;note('Поднял '+whose[b.id]+'.');return finish(pick(['Стоит. Больше не роняйте.','Поднял и выровнял. Как не бывало.']),true,3)}
      return finish('Поднял. Осталось починить мелочи.',true,1);
    }
    return out;
  }
  function letDown(r){
    for(const s of r?.mates||[])if(s.o&&objects.includes(s.o))ghost(s.o,false);
    const w=r?.mates?.find(s=>s.o?.body.whole&&objects.includes(s.o))?.o.body.whole;if(w&&w.body.isKinematic()){w.body.setBodyType(R.RigidBodyType.Dynamic,true);w.body.setLinvel(new V(),true);w.body.setAngvel(new V(),true)}
  }
  const inside=()=>goal.at.clone().add(new V(0,0,.1).applyQuaternion(goal.turn));
  const porch=()=>goal.at.clone().add(new V(0,0,goal.radius+.7).applyQuaternion(goal.turn));
  // Воспользоваться построенным: войти в дом, запустить ракету, прыгнуть через телепорт, проверить ток.
  const doing={home:'Дома',beacon:'Любуюсь маяком',stadium:'Открываю стадион',rocket:'Пуск ракеты',power:'Проверяю энергию',workshop:'Пробую принтер',pads:'Испытываю телепорт'};
  const part=t=>slots().find(s=>s.type===t&&s.o&&objects.includes(s.o))?.o;
  function enjoy(r,dt,out,face){
    const p=here();out.status=doing[goal.id];
    let front=porch();
    if(goal.id==='rocket'){
      // Не стоять на оси «стол — центр ангара». Здесь проходят грузы,
      // а при переносе корпуса в проход под ним может оказаться сам К-01.
      if(!r.watch){
        const back=goal.at.clone().setY(0).normalize().negate(),map=survey(objects,p);
        for(const a of [.9,-.9,1.35,-1.35]){
          const t=goal.at.clone().addScaledVector(back.clone().applyAxisAngle(up,a),Math.max(3.9,goal.radius+.9));
          if(Math.max(Math.abs(t.x),Math.abs(t.z))>12||!map.route(t,.8))continue;
          r.watch=t;break;
        }
        r.watch??=front;
      }
      front=r.watch;
    }
    if(!r.step){
      if(goal.id==='pads')r.sum??=slots().reduce((n,s)=>n+(s.o?.jumps||0),0);
      if(flat(p,front)<.8||walk(front,.6,dt,null,null)||r.wait>16){r.step=1;r.wait=0}
      return out;
    }
    if(goal.id==='home'){
      const d=inside().sub(p).setY(0),charger=part('charger');
      if(r.step===1){out.turn=Math.atan2(d.x,d.z);if(d.length()>.25&&r.wait<7){out.move.copy(d).normalize().multiplyScalar(.42);return out}r.step=2;r.wait=0;
        say(r.data?.sleep?['Ночь. Ложусь спать.','День был длинный. До утра.']:['Тепло. Сухо. Моё.','Дом, милый дом.','Никто не толкается. Красота.']);feel('rest')}
      if(r.step===2){
        face(front.clone().setY(1.2));const nap=r.data?.sleep;
        if(charger)r.data?.charge?.(dt,charger);
        out.attention.nod=nap?.16+.05*Math.sin(r.wait*1.1):.05*Math.sin(r.wait*2);if(nap){out.attention.point.y=.2;out.status='Спит'}
        if(nap&&tech)tech.clock.rush=.2; // пока спит, ночь пролетает вчетверо быстрее
        if(nap?!nap(r.wait):r.wait<(r.data?.hide?14:6))return out;r.step=3;r.wait=0;
      }
      const e=front.clone().sub(p).setY(0);out.turn=Math.atan2(e.x,e.z);
      if(e.length()>.6&&r.wait<8){if(Math.cos(out.turn-robot.yaw)>.8)out.move.copy(e).normalize().multiplyScalar(.45);return out}
      return finish(r.data?.sleep?pick(['Доброе утро! Заряд полный.','Выспался. За работу.']):r.data?.hide?'Отсиделся. Можно выходить.':'Отдохнул. Пора за новое дело.',true,r.data?1:8);
    }
    if(goal.id==='rocket')return fly(r,dt,out,face);
    if(goal.id==='pads'){ // встать на площадку, перенестись, вернуться второй
      const pads=slots().filter(s=>s.type==='teleport'&&s.o).map(s=>s.o);
      if(pads.length<2)return finish('Вторая площадка пропала. Починю.',false);
      const sum=pads.reduce((n,o)=>n+(o.jumps||0),0);r.sum??=sum;
      const near=pads.slice().sort((a,b)=>flat(at(a),p)-flat(at(b),p))[0];
      if(r.step===1){
        r.from??=near;
        const c=at(r.from),d=c.clone().sub(p).setY(0);
        if(sum>r.sum){r.step=2;r.wait=0;say(['Ого! Я уже здесь.','Моргнул - и другой край ангара.']);feel('ride');return out}
        if(d.length()>.16){out.turn=Math.atan2(d.x,d.z);
          if(!r.commit&&!(r.look>r.wait)){r.look=r.wait+.25;r.open=d.length()<2.6&&survey(objects,p,.4).clear(p,c)}
          const gateway=r.from===part('teleport')&&d.length()<4?goal.at.clone().add(new V(0,0,1.8).applyQuaternion(goal.turn)):c; // через арку входит спереди
          if(d.length()>.9&&!r.open){if(walk(gateway,gateway===c?2:.7,dt,null,null))r.open=r.commit=true}else out.move.copy(d).normalize().multiplyScalar(Math.min(.4,.15+d.length()*.6))}
        return r.wait>16?finish('Не срабатывает. Проверю позже.',false):out;
      }
      if(r.wait<2.4){out.turn=robot.yaw;return out}
      return finish('Телепорт работает. Буду срезать углы.',true,4);
    }
    face(goal.at.clone().setY(goal.id==='beacon'?3.6:1.2),r.wait<1.6?1:0);
    if(goal.id==='beacon'&&r.wait>1.5){const l=part('lamp'),d=part('drone');if(l){l.active=true;flash?.(at(l).setY(at(l).y+.8),0x4bf9e7,.12)}if(d)d.active=true}
    if(goal.id==='power'&&r.wait>.8&&!r.said){r.said=1;const b=part('battery');if(b)flash?.(at(b),0x4bf9e7,.3)}
    if(goal.id==='workshop'&&r.wait>.8&&!r.said){r.said=1;const m=part('printer');if(m&&!m.job&&availableParts(objects)>8)tech?.print(m,pick(['crate','pillar','barrel']),'robot')}
    if(r.wait<(goal.id==='workshop'?7:5))return out;
    return finish({stadium:'Осталось забить первый гол.',power:'Аккумуляторы заряжены на '+Math.round((tech?.grid.stored||0)*100)+'%. Хватит и на ночь.',workshop:'Принтер печатает, лента везёт. Сказка!'}[goal.id]||'Светит. Значит, всё не зря.',true,6);
  }
  // Автопилот ракеты живёт сам по себе: робота могут толкнуть, а ракета всё равно сядет.
  const cockpit=flightController({space,objects,reserved,eyes,note});
  const pilot=cockpit.step;
  function fly(r,dt,out,face){
    const {body}=rocketOf(goal),t=r.wait;
    if(r.said===2&&!goal.flying){
      const f=goal.flight;
      return finish(f?.text||'Пуск прерван.',!!f?.ok,8);
    }
    if(!body||!objects.includes(body))return finish('Нет корпуса ракеты. Нужен ремонт.',false);
    const c=at(body);face(c,t<3?.8:0);
    if(!r.said&&(goal.tipped||goal.reSeat||!goal.finished))return finish('До старта нужно проверить опору.',false,2);
    if(!r.said){r.said=1;say('Ключ на старт. Три... два... один...',3.4)}
    if(t<3)return out;
    if(r.said===1){
      r.said=2;
      if(!cockpit.launch(goal))return finish(goal.flight?.text||'Уже идёт полёт.',false,8);
      say('Поехали!');sound?.('pulse',c);feel('launch');
    }
    return out;
  }
  // Вернуться к готовой постройке: спрятаться, отдохнуть, запустить ещё раз.
  function use(data,id,explicit=false){
    const b=id?find(id):goal||town.at(-1);
    if(run||!b?.finished||b.flying||b.restartHold&&!explicit)return false;
    goal=b;run={phase:'enjoy',time:0,wait:0,count:0,start:0,step:0,slot:null,data};b.used++;return true;
  }
  // Снести свою постройку и придумать ей новый вид. Просит игрок.
  function rebuild(id){
    const b=find(id);if(!b||b.flying||!settings.create||!spawn)return false;
    cancel();architect.learn(b.tags,-.12);
    for(const s of b.slots||[]){if(s.o&&objects.includes(s.o)){s.o.dream=false;drop(s.o)}if(s.cargo&&objects.includes(s.cargo))drop(s.cargo)}
    const i=town.indexOf(b);town[i]={id:b.id,title:b.title,at:b.at,yaw:b.yaw,turn:b.turn,slots:null,radius:b.radius,finished:false,used:0,level:1,opened:b.opened,name:b.title,plan:architect.design(b.id,{yaw:b.yaw,room:Math.min(30,availableParts(objects)-20)}),drafts:[]};
    goal=main=town[i];rested=0;note('Перестраивает: '+b.title.toLowerCase()+'.');say(['Новый вид? Уже рисую.','Снесу и построю лучше.']);return true;
  }
  // Точка p ближе безопасного к чужой для машины постройке. Свой груз для стройки пропускает на его площадку.
  const near=(p,r=0,from)=>town.some(b=>b!==(run?goal:null)&&b.slots&&done(b)>0&&flat(b.at,p)<b.radius+r+.35&&(!from||flat(b.at,p)<flat(b.at,from)));
  const row=b=>({id:b.id,title:b.title,name:b.name,done:done(b),total:b.slots?.length||0,finished:b.finished,level:b.level,x:b.at.x,z:b.at.z,r:b.radius,now:b===goal&&!b.finished});
  return {need,begin,tick,cancel,inspect,use,pilot,flightSafety:cockpit.safety,rebuild,near,architect,has,find,
    choose(id){
      choice=Object.hasOwn(dreams,id)?id:'auto';
      // Новая цель меняет очерёдность. Разбирать уже начатое можно только явной командой.
      const old=find(choice);
      if(old&&!old.finished&&old!==main){cancel();goal=main=old;rested=0}
    },
    next(){if(goal?.finished){goal=main=null;return more()}return false}, // глава закончена, пора придумать новую
    more,get choice(){return choice},get active(){return run?'dream':undefined},get run(){return run},get goal(){return goal},get built(){return built},get town(){return town},get log(){return log},
    get ready(){return !!goal?.finished},get refuge(){return has('home')},
    // Куда бить мяч: в собственные ворота, если стадион построен.
    get net(){const b=find('stadium');return b?.finished?{at:b.at.clone(),dir:new V(0,0,1).applyQuaternion(b.turn)}:null},
    owns:o=>!!o&&(!!o.dream||run?.o===o||ahead?.item===o||town.some(b=>b.slots?.some(s=>s.o===o||s.cargo===o))),
    praised(){const b=goal||town.at(-1);if(b?.tags)architect.learn(b.tags,.12)},
    reset(){run=null;goal=main=null;cockpit.reset();ahead=null;choice='auto';rested=0;town.length=log.length=0},
    // Сохранение базы вместе со сценой: какая деталь на каком месте стоит.
    save(list){return {list:town.map(b=>({id:b.id,name:b.name,palette:b.palette,tags:b.tags,at:b.at.toArray(),yaw:b.yaw,radius:b.radius,finished:!!b.finished,opened:!!b.opened,used:b.used||0,level:b.level||1,flights:b.flights,best:b.best,restartHold:b.restartHold||undefined,pilot:cockpit.save(b),
        planning:!b.slots||undefined,slots:(b.slots||[]).map(s=>({...Object.fromEntries(keep.filter(k=>s[k]!==undefined).map(k=>[k,s[k]])),p:s.p.toArray(),rot:s.rot.toArray(),landed:s.landed||undefined,o:s.o?list.indexOf(s.o):-1}))})),
      log:log.slice(-60),choice,current:main?.id}},
    load(t,list){
      run=null;goal=main=null;cockpit.reset();ahead=null;choice='auto';rested=0;town.length=log.length=0;if(!t)return;
      for(const b of t.list){
        const slots=b.slots.map(s=>{const o=s.o>=0?list[s.o]:null;if(o&&!s.free)o.dream=true;return {...s,p:new V(...s.p),rot:new Q(...s.rot),o}});
        town.push({...b,title:dreams[b.id].title,at:new V(...b.at),turn:new Q().setFromAxisAngle(up,b.yaw),radius:Math.max(1,Math.min(4,+b.radius||3)),drafts:[],slots});
      }
      // Базы из прошлой версии: техника была прикручена к полу, бочки у крыльца приварены к дому.
      for(const b of town)for(const s of b.slots){
        const o=s.o;if(!o)continue;
        if(s.stage==='Крыльцо'&&!s.loose){s.loose=true;for(const l of attached(o).slice())detach(l)}
        if(s.type==='teleport'&&!s.far)delete s.loose;
        if(o.fixed&&tech4.has(o.type)&&!s.far&&!s.loose&&b.slots.filter(x=>!x.free&&!x.far).length>1)fix(o,false);
      }
      for(const b of town)if(b.id!=='rocket'||!b.opened&&!b.pilot)for(const s of b.slots)if(s.o)moor(s,b);
      for(const b of town)if(b.planning){
        b.slots=null;
        b.plan=architect.design(b.id,{yaw:b.yaw,room:Math.min(30,availableParts(objects)-20)});
        delete b.planning;
      }
      log.push(...(t.log||[]));choice=Object.hasOwn(dreams,t.choice)?t.choice:'auto';
      const rocket=find('rocket');
      if(rocket?.slots){cockpit.load(rocket,rocket.pilot);delete rocket.pilot}
      main=town.find(b=>!b.finished&&b.id===t.current)||town.find(b=>!b.finished)||null;goal=main;
    },
    get view(){
      if(!run||!goal)return null;
      const o=goal.flying&&rocketOf(goal).body;return o?at(o):goal.at.clone().setY(1.2);
    },
    // Главный момент: сюда камера поворачивается сама.
    get show(){return run?.phase==='enjoy'&&goal&&!run.data?.sleep?goal.at:null},
    report(){
      const b=goal||main,list=town.map(row),locked=order.filter(k=>!find(k)).map(k=>({id:k,title:dreams[k].title,open:ready4(k)}));
      const route=routes[choice]||[];
      const base={built:built.length,town:list,locked,log,choice,route,level:town.filter(x=>x.finished).length+town.filter(x=>x.finished&&x.level>1).length};
      if(!b)return {...base,title:'Выбираю, что строить',done:0,total:0};
      return {...base,id:b.id,title:b.title,name:b.name,done:done(b),total:b.slots?.length||0,stage:b.flying?'В полёте':b.finished?'Готово':b.problem||(!b.slots?'Придумываю вид':b.slots.find(s=>!standing(s,b))?.stage||'Проверяю опору'),finished:b.finished,why:dreams[b.id].gives};
    },
    ghost(){
      if(!goal||!run||goal.finished&&!goal.plan)return null;
      const shape=s=>({type:s.type,size:boxOf(s),data:s.data,...pose(s)});
      if(!goal.slots||run.phase==='clear'&&goal.told){ // показывает наброски один за другим
        const list=goal.slots&&(run.wait>2.2||!run.show)?[{slots:goal.slots}]:goal.drafts;if(!list.length)return null;
        looked=(looked+1)%100000;const d=list[Math.floor(looked/20)%list.length];
        return {slots:d.slots.map(shape),now:null,draft:true};
      }
      return {slots:goal.slots.filter(s=>!standing(s)&&s!==run.slot).map(shape),now:run.slot&&shape(run.slot)};
    }};
}
