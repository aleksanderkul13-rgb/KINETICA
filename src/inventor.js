import R from '@dimforge/rapier3d-compat';
import {cap,availableParts,V,Q,v,q,dt as tick0,parts,updateDrive,ghost} from './physics.js';
import {across} from './fieldwork.js';
import {signature,site,express,fits,wire,jointAt,arm,pilot,blueprint,live,STAND} from './evolve.js';
import {createThinker} from './thinker.js';
import {columnHeight} from './cart.js';

// Изобретатель К-01. Сам ставит цель, придумывает под неё механизм, проверяет в уме,
// строит, испытывает по-настоящему, исправляет и потом пользуется.
import {notebook} from './notebook.js';
export {notebook};
const at=o=>v(o.body.translation());
const up=new V(0,1,0);
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const s=size(o);return Math.hypot(s[0],s[2])*.5};
const num=(n,d=1)=>n.toFixed(d).replace('.',',');
const pick=(list,rand)=>list[Math.floor(rand()*list.length)];
const nouns={crate:['ящик','ящика'],barrel:['бочку','бочки'],ball:['шар','шара'],wheel:['колесо','колеса'],gyro:['гироскоп','гироскопа'],motor:['мотор','мотора'],magnet:['магнит','магнита'],piston:['поршень','поршня'],pillar:['опору','опоры'],battery:['аккумулятор','аккумулятора'],lamp:['фонарь','фонаря'],solar:['солнечную панель','панели'],charger:['зарядку','зарядки'],printer:['принтер','принтера'],conveyor:['конвейер','конвейера']};
const thing=o=>nouns[o.type]?.[0]||'деталь';
export const kinds={haul:'Перевезти',throw:'Забросить',lift:'Поднять',topple:'Снести башню'};
const partNames={motor:['мотор','мотора','моторов'],wheel:['колесо','колеса','колёс'],beam:['балка','балки','балок'],panel:['плита','плиты','плит'],pillar:['опора','опоры','опор'],
  piston:['поршень','поршня','поршней'],fan:['вентилятор','вентилятора','вентиляторов'],jumper:['трамплин','трамплина','трамплинов'],magnet:['магнит','магнита','магнитов'],
  custom:['брусок','бруска','брусков'],crate:['ящик','ящика','ящиков'],ball:['шар','шара','шаров'],barrel:['бочка','бочки','бочек']};
const plural=(n,[a,b,c])=>n%10===1&&n%100!==11?a:n%10>1&&n%10<5&&(n%100<10||n%100>20)?b:c;
export function describe(items){ // «2 мотора, 4 колеса, плита»
  const n=new Map();
  for(const i of items.slice(1))if(!i.n.load)n.set(i.n.t,(n.get(i.n.t)||0)+1);
  return [...n].sort((a,b)=>b[1]-a[1]).map(([t,k])=>k===1?partNames[t][0]:k+' '+plural(k,partNames[t])).join(', ');
}
// Имя машине даёт то, что в ней главное.
function christen(items,kind,n){
  const has=t=>items.some(i=>i.n.t===t),turn=items.find(i=>i.n.j==='turn');
  const how=has('jumper')?'Прыгучий':has('fan')?'Ветряной':turn?.n.t==='wheel'?'Колёсный':turn?'Рычажный':has('piston')?'Поршневой':has('magnet')?'Магнитный':'Хитрый';
  return how+' '+{haul:'тягач',throw:'метатель',lift:'подъёмник',topple:'таран'}[kind]+' № '+n;
}
export function createInventor({robot,objects,links,attached,reserved,settings,gravity,wind,spawn,drop,detach,connect,paint,say,eyes,walk,feel,flash,sound,remember,storage,
    clock=()=>globalThis.performance?.now?.()??0,random=Math.random,mine=()=>{},source,haste=()=>1,guarded=()=>false}){
  const book=notebook(storage),built=[];
  const thinker=createThinker({clock,random,source});
  let run=null,recent=[],shelf=null; // shelf - идея, которая дозревает в фоне
  const loose=o=>objects.includes(o)&&!o.cutout&&!o.fixed&&!reserved(o)&&!attached(o).length&&!o.prototypePart&&!o.experiment&&!o.dream;
  const still=o=>v(o.body.linvel()).length()<.3;
  const cargo=['crate','barrel','ball','wheel','gyro','piston'];
  const g=()=>gravity(),here=()=>at(robot);

  // ---------- Цели ----------
  // lane: по дороге к цели не должно быть стенда и других деталей.
  function openSpot(r,near,min=0,max=99,avoid=[],lane=false){
    let best,top=-Infinity;
    for(let i=0;i<(lane?260:90);i++){
      const a=random()*Math.PI*2,d=4+random()*7,p=new V(d*Math.sin(a),0,d*Math.cos(a));
      if(Math.max(Math.abs(p.x),Math.abs(p.z))+r>12.4||Math.hypot(p.x,p.z)<3.3+r)continue;
      if(lane&&objects.some(o=>!avoid.includes(o)&&o.type!=='base'&&across(near,p,at(o))<1.5+(o.type==='deck'?3:wide(o))))continue;
      const range=near?flat(p,near):5;
      if(range<min||range>max)continue;
      const gap=Math.min(3,...objects.filter(o=>!avoid.includes(o)&&o.type!=='base'&&o.type!=='deck').map(o=>flat(at(o),p)-wide(o)-r));
      if(gap<.05)continue;
      const s=gap-Math.abs(range-(min+Math.min(max,min+4))/2)*.15;
      if(s>top){top=s;best=p}
    }
    return best;
  }
  const where=p=>Math.max(Math.abs(p.x),Math.abs(p.z))>8.5?(Math.abs(p.x)>Math.abs(p.z)?p.x>0?'к правой стене':'к левой стене':p.z>0?'к передней стене':'к задней стене'):'на свободное место';
  function towers(){ // стопка из трёх и больше деталей
    const list=[];
    for(const o of objects.filter(o=>loose(o)&&still(o)&&at(o).y<1.1)){
      const col=objects.filter(x=>loose(x)&&still(x)&&flat(at(x),at(o))<.5&&at(x).y>=at(o).y-.05).sort((a,b)=>at(a).y-at(b).y);
      // Нужна опирающаяся стопка, а не три предмета на одной вертикали.
      const n=columnHeight(col);
      if(n>=3)list.push(col.slice(0,n));
    }
    return list;
  }
  // Цель собирается из действия, предмета, места и причины. Готового списка заданий нет.
  function dream(mood={},only,target){
    const {joy=.2,anger=0,bored=.2,fear=0}=mood,list=[];
    if(shelf?.ready&&!only&&!target){ // дозревшая идея важнее новых
      const {goal,quest:s}=shelf;shelf=null;
      if(objects.includes(goal.o)&&loose(goal.o))return [{...goal,base:goal.kind==='haul'?undefined:goal.base,ripe:[s.solved.gene,...s.genes],score:120,text:'Возвращаюсь к задаче. Теперь знаю, как.'}];
    }
    const things=only==='topple'?[]:target?[target]:objects.filter(o=>cargo.includes(o.type)&&loose(o)&&still(o)&&at(o).y<1.2&&Math.hypot(at(o).x,at(o).z)>4);
    const add=(kind,o,goal,score,text,extra={})=>{
      if(only&&kind!==only)return;
      const key=kind+':'+(o?.type||'')+(o?.mass>150?'+':'');
      const again=recent.indexOf(key),known=book.list.filter(r=>r.kind===kind).length;
      list.push({kind,o,goal,key,text,...extra,score:score+(again<0?14:-22+again*6)+(known?0:10)+random()*22});
    };
    const crowd=o=>Math.max(0,6-Math.hypot(at(o).x,at(o).z))*3;
    for(const o of things){
      const p=at(o),heavy=o.mass>120;
      if(['crate','barrel','gyro','piston'].includes(o.type)){
        const to=openSpot(2.1,p,4.2,7.2,[o],true)||target&&openSpot(1.5,p,3,7.2,[o]);
        if(to)add('haul',o,to,30+(heavy?34:0)+crowd(o)+bored*10,
          (heavy?pick(['Руками '+o.mass+' кг таскать глупо.','Для '+o.mass+' кг нужны колёса, а не спина.'],random):pick(['Пусть '+thing(o)+' едет само.','Носить скучно. Пусть техника работает.'],random).replace('едет само',o.type==='barrel'?'едет сама':'едет сам'))+
          ' Перевезу '+where(to)+'.');
      }
      if(o.mass<=120&&['crate','barrel','ball','wheel'].includes(o.type)){
        const to=openSpot(1.4,p,4.5,9,[o]);
        const far=(o.type==='ball'?4:2.6)+Math.round(random()*3)*.4;
        if(to)add('throw',o,to,28+joy*26+anger*22+(o.type==='ball'?12:0),pick(['Интересно, можно ли забросить '+thing(o)+' хотя бы на '+num(far)+' м?','Построю машину, которая сама бросает '+thing(o)+'. Цель - '+num(far)+' м.'],random),{far});
      }
      if(o.mass<=200&&['crate','ball','barrel'].includes(o.type))
        add('lift',o,null,24+bored*14+fear*10,pick(['Хочу поднять '+thing(o)+' выше себя. Без рук.','А что, если '+thing(o)+' поедет вверх?'],random),{height:.9+Math.round(random()*3)*.1});
    }
    if(!only||only==='topple')for(const col of towers())if(!target||col.includes(target))
      add('topple',col[0],at(col[0]).setY(0),38+anger*46+joy*14,pick(['Башня напрашивается на неприятности. Снесу издалека.','Свалю башню машиной. Сам близко не подойду.'],random),{tower:col});
    return list.sort((a,b)=>b.score-a.score);
  }
  // Без автосоздания нужны реальные свободные детали. Опора и груз
  // уже заняты заданием, повторно брать их в расчёт нельзя.
  function stockFor({kind,o,tower=[]}){
    if(settings.create&&spawn)return null;
    const stock={};
    for(const x of objects){
      if(x===o||tower.includes(x)||x.type==='custom'||x.mass!==parts[x.type]?.[2]||!loose(x))continue;
      stock[x.type]=(stock[x.type]||0)+1;
    }
    if(kind!=='haul'&&stock.panel)stock.panel--;
    return stock;
  }
  function shortage(goal){
    const stock=stockFor(goal);
    if(!stock)return '';
    const needs=[];
    if(goal.kind!=='haul'&&stock.panel===undefined)needs.push('плита');
    if(![...live].some(t=>stock[t]))needs.push('привод');
    return needs.join(' и ');
  }
  // Перевести цель на язык расчёта: что, откуда, куда и что стоит вокруг.
  function formulate(goal){
    const {kind,o,tower=[]}=goal,skip=new Set([...(run?.bodies||[]),o,...tower]);
    const [w,h,d]=o?size(o):[1,1,1];
    let base=kind==='haul'?at(o).setY(0):goal.base;
    if(!base){
      base=kind==='lift'?openSpot(1.8,at(o),0,9,[o]):kind==='topple'?openSpot(1.7,goal.goal,3.6,5.6,tower):openSpot(1.8,goal.goal,3,7.5,[o]);
      if(!base)return null;goal.base=base;
    }
    const look=goal.goal?goal.goal.clone().sub(base):new V(-base.x,0,-base.z);
    const scene=objects.filter(x=>x!==run?.payload&&!skip.has(x)&&x.type!=='base'&&!x.open).map(x=>({type:x.type,pos:at(x),rot:q(x.body.rotation()),mass:x.mass,fixed:true,size:x.size,
      vertices:x.type==='custom'?x.collider.vertices():undefined})).filter(s=>s.type==='deck'||flat(s.pos,base)<9);
    for(const x of tower)scene.push({type:x.type,pos:at(x),rot:q(x.body.rotation()),mass:x.mass,fixed:false,tower:true,size:x.size});
    const load={t:o?.type,m:o?.mass};
    const stock=stockFor(goal);
    return {kind,at:base.clone(),turn:new Q().setFromAxisAngle(up,Math.atan2(look.x,look.z)),gravity:g(),wind:wind?.()||0,goal:goal.goal?.clone(),scene,stock,
      keepOut:[{x:0,z:0,r:3},...objects.filter(x=>!skip.has(x)&&x.type!=='base'&&x.type!=='deck').map(x=>({x:at(x).x,z:at(x).z,r:wide(x)}))],
      ...(kind==='haul'?{root:load,rest:h/2+.005,seconds:8}:
        {root:{t:'panel',m:42},rest:.085,anyway:kind==='topple',...(kind==='topple'?{seconds:6}:{load,loadRest:h/2,radius:1.25,far:goal.far,height:goal.height,seconds:kind==='lift'?5:4})})};
  }

  // ---------- Начало ----------
  function simmer(ms=2){
    if(run||!shelf||shelf.ready)return;
    const s=shelf.quest;s.tick(ms);
    if(s.solved){shelf.ready=true;say(['Стоп. Придумал! Та задача решается.','Эврика! Пока ходил, дошло.'],4);feel('idea')}
    else if(s.tried>30000){s.stop();shelf=null}
  }
  function begin(goal){
    if(g()<2)return 'Без тяжести расчёты врут. Верни гравитацию.';
    if(settings.create&&availableParts(objects)<26||links.length>cap.links-40)return 'В ангаре тесно. Сначала освободи место.';
    const missing=shortage(goal);if(missing)return 'Для опыта нужно добавить детали. Жду · '+missing+'.';
    run={goal,bodies:[],payload:goal.o,phase:'plan',time:0,wait:0,tries:0,shots:0,told:0,version:1,mind:[]};
    const job=formulate(goal);
    if(!job){run=null;return 'Не нахожу места для машины.'}
    recent=[goal.key,...recent.filter(k=>k!==goal.key)].slice(0,4);
    book.count();run.job=job;
    const known=[...(goal.ripe||[]),...book.similar(goal.kind,goal.o?.mass||60,job.gravity,job.wind)];
    run.old=known.length;think(known);
    run.stand=post(job,1);
    say(goal.text,4);
    return '';
  }
  function think(seeds,ban=run.ban){
    run.quest?.stop();
    run.quest=thinker.start(run.job,{love:book.love(run.goal.kind),seeds,ban});run.since=0;
  }
  // Откуда смотреть: сбоку-сзади от машины, не на линии огня.
  function post(job,wide0=0){
    const f=new V(0,0,1).applyQuaternion(job.turn),out=Math.max(3.5,wide0+2.7);let best=job.at.clone().addScaledVector(f,-3.6),top=-Infinity;
    for(let k=0;k<16;k++)for(const r of [out,out+1]){
      const d=new V(Math.sin(k*Math.PI/8),0,Math.cos(k*Math.PI/8)),p=job.at.clone().addScaledVector(d,r);
      if(Math.max(Math.abs(p.x),Math.abs(p.z))>11.9||Math.hypot(p.x,p.z)<4)continue;
      if(objects.some(o=>o.type!=='deck'&&o.type!=='base'&&!run?.bodies.includes(o)&&flat(at(o),p)<wide(o)+.75))continue;
      const s=-1.6*d.dot(f)-flat(p,here())*.12+(job.goal?Math.min(3,flat(p,job.goal))*.3:0);
      if(s>top){top=s;best=p}
    }
    return best;
  }
  function release(o){
    if(!objects.includes(o)||o.fixed)return;
    if(!o.body.isDynamic()){o.body.setBodyType(R.RigidBodyType.Dynamic,true);o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true)}
  }
  function cancel(){
    if(!run)return;
    interrupted(run,'Замер отменён.');
    loosen();
    if(run.bodies.length)built.push({bodies:run.bodies.filter(o=>o!==run.payload),name:run.name});
    run=null;
  }
  // Отпустить всё, что держал магнит: ничего не должно остаться висеть в воздухе.
  function loosen(){
    halt();run.quest?.stop();
    for(const o of new Set([...run.bodies,run.payload,run.part,...(run.spare||[])]))if(o){delete o.inventing;if(objects.includes(o))ghost(o,false);release(o)}
  }
  function halt(){
    for(const o of run?.bodies||[])if(objects.includes(o)&&live.has(o.type)&&o.type!=='jumper'){
      if(o.type==='motor'){o.rpm=0;attached(o).forEach(l=>l.drive===o&&updateDrive(l))}else if(o.type!=='piston')o.active=false;
    }
  }
  function finish(text,ok=true){
    const r=run;r.quest??={stop(){},tried:0};loosen();
    if(r.bodies.length)built.push({bodies:r.bodies.filter(o=>o!==r.payload),name:r.name});
    run=null;return {done:true,text,ok};
  }
  // Старые машины занимают место. Перед новой стройкой лишние уходят в переплавку.
  function recycle(keep=1){
    while(built.length>keep){
      const {bodies}=built.shift();
      for(const o of bodies)if(objects.includes(o)&&!reserved(o)&&!attached(o).some(l=>!bodies.includes(l.a)&&!bodies.includes(l.b))){flash?.(at(o),0xffaf39,.2);drop(o)}
    }
  }

  // ---------- Шаг ----------
  function step(dt){
    const r=run,out={move:new V(),turn:undefined,attention:null,status:''};
    r.time+=dt;r.wait+=dt;
    const p=here(),job=r.job;
    const face=(a,work=0)=>{const d=a.clone().sub(p);out.turn=Math.atan2(d.x,d.z);out.attention={point:a.clone(),work}};
    const next=(phase,text)=>{r.phase=phase;r.wait=0;if(text)say(text,4)};
    if(job.kind==='topple'){
      const tower=r.goal.tower,launched=r.phase==='launch'||r.phase==='judge';
      const changed=tower.some(o=>!objects.includes(o)||reserved(o)||o.fixed||attached(o).length);
      if(changed||!launched&&tower.some((o,i)=>!still(o)||i&&(!o.collider.contactCollider(tower[i-1].collider,.06)||flat(at(o),at(tower[0]))>.5))){
        interrupted(r,'Башню изменили во время замера.');
        const result=finish('Башню изменили. Жду стопку из трёх свободных деталей.',false);
        result.retryTower=result.interrupted=true;return result;
      }
    }
    if(!r.quest.solved)r.quest.tick(6);r.since+=dt;
    const taken=o=>!objects.includes(o)||reserved(o);
    if(r.payload&&taken(r.payload)||r.part&&taken(r.part)||r.bodies.some(taken)||r.spare?.some(taken)||
      r.mounts?.some(l=>!links.includes(l))&&['launch','judge','rearm'].includes(r.phase)){
      interrupted(r,'Груз или устройство изменили во время замера.');
      return {...finish('Испытание прервано. Не буду оценивать изменённую машину.',false),interrupted:true};
    }
    if(r.time>400)return finish('Устал. Вернусь к этой идее позже.',false);

    if(r.phase==='plan'){ // идёт к месту и думает на ходу; долго на одном месте не стоит
      const s=r.quest,best=s.best,ready=s.solved,focus=job.at.clone().setY(1);
      out.status='Придумываю · идея '+s.tried;
      if(!r.arrived)r.arrived=walk(r.stand,.7,dt,null,null)||r.wait>9;
      else{face(focus,.4+.35*Math.sin(r.time*2.3));out.attention.point.y=1+.5*Math.sin(r.time*.9)}
      const close=r.arrived||flat(p,r.stand)<2.5;
      if(ready&&close){r.draft=false;return assemble(r,ready,next,out)}
      // Ответа ещё нет: собирает лучшее, что есть, и смотрит, как оно поведёт себя на деле.
      const patience=(r.version>1?(thinker.threads?9:5):7)/haste();
      if(best&&r.arrived&&r.since>patience&&best.result.score>(r.since>patience*2?.12:.3)&&best!==r.lastDraft){
        r.draft=true;r.lastDraft=best;return assemble(r,best,next,out);
      }
      if(r.since>15){ // стоять и гадать дольше незачем
        shelf={goal:r.goal,quest:r.quest,ready:false};r.quest=null;
        return finish('Пока не складывается. Займусь другим, а задача пусть крутится в голове.',false);
      }
      return out;
    }
    if(r.phase==='clear'){
      recycle(1);r.stand=post(r.site,Math.max(...r.items.map(i=>Math.hypot(i.pos.x,i.pos.z)+Math.max(i.box.x,i.box.z))));r.step=0;
      // A better draft may arrive halfway through rebuilding an earlier one.
      // Keep every magnet-held part accounted for until reused or released.
      r.spare=[...new Set([...(r.spare||[]),...r.bodies])].filter(o=>o!==r.payload&&objects.includes(o)&&!reserved(o));
      r.mounts=null;
      for(const l of links.slice())if(r.spare.includes(l.a)||r.spare.includes(l.b))detach(l);
      r.bodies=[];r.part=null;r.arrived=false;if(!r.saved){r.saved=true;remember?.()}next('goto');return out;
    }
    if(r.phase==='goto'){
      out.status='Готовлю площадку';
      if(walk(r.stand,.8,dt,null,null)||r.wait>6)next('build');
      return out;
    }
    if(r.phase==='build')return build(r,dt,out,face,next);
    if(r.phase==='ready'){
      face(r.site.at.clone().setY(1),.5);out.status='Последняя проверка';
      if(flat(p,r.site.at)<2.4&&r.wait<5){out.move.copy(p).sub(r.site.at).setY(0).normalize().multiplyScalar(.5);return out}
      if(r.wait<.9)return out;
      for(const o of r.bodies)release(o);
      r.mounts=links.filter(l=>r.bodies.includes(l.a)&&r.bodies.includes(l.b));
      const load=r.payload||r.bodies[0];
      r.from=at(load);r.rest=r.bodies.map(at);r.high=(r.goal.tower||[]).map(at);
      r.live={job:{...r.site,arrived:false,startRot:q(r.bodies[0].body.rotation()),steer:r.gene.steer??1.5},motors:r.bodies.filter((o,i)=>i&&['motor','piston','fan','magnet'].includes(o.type)),
        root:r.bodies[0],links,goal:r.site.goal,phase:0};
      r.ticks=0;r.brake=0;r.top=r.from.y;r.landed=null;r.sum=0;r.count=0;
      next('launch',r.shots?undefined:pick(['Три, два, один. Пуск!','Отойди на шаг. Запускаю!','Проверим, прав ли расчёт.'],random));return out;
    }
    if(r.phase==='launch')return launch(r,dt,out,face,next);
    if(r.phase==='judge')return judge(r,dt,out,face,next);
    if(r.phase==='rearm')return rearm(r,dt,out,face,next);
    return out;
  }
  function assemble(r,best,next,out){
    design(best);r.arrived=false;
    say(r.draft?pick(['Точного ответа ещё нет. Соберу набросок и посмотрю: ','Начну строить, а додумаю по ходу. '],random)+describe(r.items)+'.':
      r.version>1?'Версия '+r.version+': '+describe(r.items)+'.':pick(['Придумал! ','Есть! Строю: ','Нашёл решение. '],random)+describe(r.items)+'.',5,'replan');
    if(!r.draft)feel('idea');
    next('clear');return out;
  }
  // Чертёж выбранной идеи: где стоит каждая деталь.
  function design(best){
    const r=run;r.row=best;r.gene=best.gene;r.site=site(best.gene,r.job);
    r.items=express(best.gene);r.lift=fits(r.items,r.site);r.promise=best.result;
    r.poses=r.items.map(it=>({p:it.pos.clone().applyQuaternion(r.site.turn).add(r.site.at).add(new V(0,r.lift,0)),q:r.site.turn.clone().multiply(it.rot)}));
  }
  const guide=(o,goal,rot,dt,speed)=>{
    const b=o.body;if(b.isDynamic()||o.fixed){if(o.fixed)o.fixed=false;b.setBodyType(R.RigidBodyType.KinematicPositionBased,true)}
    const d=goal.clone().sub(at(o)),now=q(b.rotation()),ready=d.length()<.004&&now.angleTo(rot)<.006;
    b.setNextKinematicTranslation(at(o).add(d.clampLength(0,dt*speed)));
    b.setNextKinematicRotation(now.rotateTowards(rot,dt*7));
    return ready;
  };
  function build(r,dt,out,face,next){
    const i=r.step,it=r.items[i],pose=r.poses[i];
    out.status=(r.draft?'Собираю набросок · ':'Собираю · ')+Math.min(r.items.length,i+1)+' из '+r.items.length;
    // Пока руки заняты, голова нашла решение лучше: перестраивает на ходу из тех же деталей.
    if(r.draft&&r.quest.solved&&!r.part){
      r.draft=false;say(pick(['Стоп. Придумал лучше! Переделываю.','Нет, не так. Вот теперь знаю, как надо!'],random),4,'replan');
      design(r.quest.solved);next('clear');return out;
    }
    if(!it){
      wire(r.items,r.bodies,(a,b,kind,p,axis)=>connect(a,b,kind,p,axis),jointAt(r.site,r.lift));
      r.items.forEach((it,i)=>{const o=r.bodies[i];if(i&&!it.n.load){arm(o,it.n);o.active=o.type==='jumper';o.sideX=Math.sign(Math.round(it.pos.x*10));
        if(o.type==='motor'){o.rpm=0;o.active=true;attached(o).forEach(l=>l.drive===o&&updateDrive(l))}}});
      for(const o of r.spare)if(objects.includes(o))drop(o);
      r.spare=[];mine(r.bodies.filter(o=>o!==r.payload));next('ready');return out;
    }
    face(pose.p.clone(),1);
    if(!r.part){
      const own=it.n.load||!i&&r.site.kind==='haul';
      if(own)r.part=r.payload;
      else{
        const k=r.spare.findIndex(o=>o.type===it.n.t&&(o.type!=='custom'||JSON.stringify(o.data)===JSON.stringify(blueprint(it.n))));
        if(k>=0&&objects.includes(r.spare[k])&&!reserved(r.spare[k]))r.part=r.spare.splice(k,1)[0];
        else r.part=objects.find(o=>o.type===it.n.t&&o.type!=='custom'&&loose(o)&&!r.bodies.includes(o)&&o!==r.payload&&!(r.goal.tower||[]).includes(o)&&o.mass===parts[o.type][2]&&(!settings.create||flat(at(o),r.site.at)<9));
        if(!r.part){
          if(!settings.create||!spawn||!availableParts(objects))return finish('Не хватает деталей для этой схемы. Освобождаю захват.',false);
          // Достаёт деталь из ранца: она появляется у рук и летит на своё место.
          const hand=here().add(new V(Math.sin(robot.yaw)*1.25,.45,Math.cos(robot.yaw)*1.25));
          r.part=spawn(it.n.t,hand.setY(Math.max(hand.y,size({type:it.n.t,size:it.n.d})[1]*.5+.1)),pose.q.clone(),{active:false,rpm:0,...(it.n.t==='custom'?{data:blueprint(it.n),paint:'cobalt'}:{})});
          flash?.(at(r.part),0x4bf9e7,.25);
        }
      }
      r.part.inventing=true;ghost(r.part,true);r.lane=0; // пока деталь летит, она никого не толкает
      r.seat=0;eyes.expectImpact(r.part,30);
    }
    const o=r.part,clear=Math.max(2.6,pose.p.y+1.1,...r.bodies.map(b=>at(b).y+.9)),far=flat(at(o),pose.p)>.05;
    const goal=!far?pose.p:r.lane?pose.p.clone().setY(clear):at(o).setY(clear);
    r.seat+=dt;
    if(r.seat>12)return {...finish('Не могу подвести деталь. Отключаю магнит и освобождаю площадку.',false),interrupted:true};
    if(guide(o,goal,pose.q,dt,o.mass>150?3.2:6.5*haste())){
      if(far){r.lane=1;return out}
      ghost(o,false);r.bodies[i]=o;o.proto=true;r.part=null;r.step++;
      flash?.(pose.p,0xffaf39,.14);if(i)sound?.(it.n.j==='weld'?'weld':'latch',pose.p);
    }else if(far&&!r.lane&&at(o).y>=clear-.02)r.lane=1;
    return out;
  }
  function launch(r,dt,out,face,next){
    const load=r.payload||r.bodies[0],job=r.site,L=r.live,t=r.ticks++;
    const c=at(load);face(job.kind==='topple'?at(r.bodies[0]).lerp(job.goal,.6):c,t<STAND?.7:.15);
    out.status=(r.shots?'Пользуюсь · ':'Испытание · ')+kinds[job.kind].toLowerCase();
    for(const o of r.bodies)eyes.expectImpact(o,2);
    eyes.expectImpact(load,3);
    // Магнит отпущен. Секунду машина обязана простоять сама, иначе это не машина.
    if(t===STAND&&!r.route){
      const lean=Math.max(...r.bodies.map((o,i)=>at(o).distanceTo(r.rest[i])));
      if(lean>.3){r.toppled=true;next('judge');return out}
    }
    if(t===STAND){L.phase=1;for(const m of L.motors)if(m.type!=='motor')m.active=true;sound?.('pulse',job.at)}
    if(L.phase&&!r.brake)pilot(L);
    // Аварийный тормоз: проскочила цель или несётся на чужую постройку - глушит моторы и держит магнитом.
    if(L.phase&&job.kind!=='throw'&&job.kind!=='lift'&&!r.brake){
      const fast=r.bodies.concat(load).find(o=>{const s=v(o.body.linvel()).setY(0),p=at(o);return s.length()>.7&&guarded(p.clone().addScaledVector(s,.55),wide(o)*.6,p)});
      if(fast||job.kind==='haul'&&flat(c,r.from)>flat(r.from,job.goal)+1.6){r.brake=t;halt();say(fast?['Стоп! Там моя база!','Тормози! Дом снесёшь!']:['Хватит, приехали. Тормоз!','Стоп-стоп-стоп!'])}
    }
    if(r.brake){
      for(const o of new Set([...r.bodies,load]))if(objects.includes(o)&&o.body.isDynamic()){const s=v(o.body.linvel()),k=Math.exp(-dt*7);o.body.setLinvel(new V(s.x*k,s.y,s.z*k),true);o.body.setAngvel(v(o.body.angvel()).multiplyScalar(k),true)}
      if(t-r.brake>45){next('judge');return out}
    }
    r.top=Math.max(r.top,c.y);
    if(job.kind==='throw'&&t>STAND+4&&!r.landed&&c.y<job.loadRest+.14&&flat(c,r.from)>.4)r.landed=c;
    if(job.kind==='lift'&&t*dt>job.seconds+STAND*dt-1.2){r.sum+=c.y;r.count++}
    // Робот не стоит на пути собственной машины.
    const near=[...r.bodies,load].reduce((a,o)=>Math.min(a,flat(at(o),here())-wide(o)),9);
    if(near<.9){const o=[...r.bodies,load].sort((a,b)=>flat(at(a),here())-flat(at(b),here()))[0];out.move.copy(here()).sub(at(o)).setY(0).normalize().multiplyScalar(.8)}
    const over=t>job.seconds*60+STAND||r.landed&&t*dt>1.8||job.kind==='haul'&&L.job.arrived&&(r.count++)>45;
    if(over)next('judge');
    return out;
  }
  // Сравнить обещание расчёта с тем, что вышло на самом деле.
  function recordTrial(r,pass,flaw,note,score){
    const {nodes,steer,aim,hit}=r.gene,gene=JSON.parse(JSON.stringify({nodes,steer,aim,hit}));
    const spans=['x','y','z'].map(k=>Math.max(...r.items.map(i=>i.mid[k]+i.box[k]))-Math.min(...r.items.map(i=>i.mid[k]-i.box[k])));
    const row={kind:r.job.kind,gene,mass:r.goal.o?.mass||60,parts:describe(r.items),spans,
      count:r.items.filter(i=>!i.n.load).length,version:r.version,previous:r.previous,
      gravity:r.job.gravity,wind:r.job.wind,score:Number.isFinite(score)?score:0,pass,flaw,note,
      prediction:r.promise?.score||0,seconds:Math.max(0,(r.ticks||0)-(r.route?STAND:0))*tick0};
    r.previous=book.record(row);
    return row;
  }
  function interrupted(r,note){
    if(r.phase==='launch'||r.phase==='judge')recordTrial(r,null,'interrupted',note,0);
  }
  function judge(r,dt,out,face,next){
    const load=r.payload||r.bodies[0],job=r.site,c=at(load);
    face(c,.2);out.status='Сверяю с расчётом';halt();
    if(r.wait<.7)return out;
    let ok,flaw,text,score;
    if(r.toppled){ok=false;score=0;flaw='tipped';text='Отпустил, и она завалилась. Опора никуда не годится.'}
    else if(job.kind==='haul'){
      const D=flat(r.from,job.goal),left=flat(c,job.goal);ok=left<1.15;score=1-left/D;
      flaw=ok?'fine':flat(c,r.from)>D+.8?'far':score>.12?'weak':flat(c,r.from)>1?'astray':'stuck';
      text=ok?'Довезла! '+num(D-left)+' м пути, промах '+num(left)+' м.':'Проехала '+num(flat(c,r.from))+' м вместо '+num(D)+'.';
    }else if(job.kind==='throw'){
      const p=r.landed||c,e=flat(p,job.goal),went=flat(p,r.from);ok=e<job.radius*1.35&&!!r.landed&&went>job.far*.85;score=1-e/(flat(r.from,job.goal)+1);
      flaw=ok?'fine':went<.4?'stuck':went<job.far*.85?'short':'astray';
      text=ok?'Бросок на '+num(went)+' м! Промах '+num(e)+' м.':'Улетело на '+num(went)+' м. '+(!r.landed?'Не дождался приземления.':went<job.far*.85?'Цель по дальности '+num(job.far)+' м.':'Промах '+num(e)+' м.');
    }else if(job.kind==='lift'){
      const h=(r.count?r.sum/r.count:c.y)-r.from.y;ok=h>job.height*.75;score=h/job.height;flaw=ok?'fine':r.top-r.from.y>job.height*.5?'short':'stuck';
      text=ok?'Поднял на '+num(h)+' м и держит.':'Вышло '+num(Math.max(0,h))+' м вместо '+num(job.height)+'.';
    }else{
      const n=r.goal.tower.filter((o,i)=>!objects.includes(o)||r.high[i].y-at(o).y>.3||flat(at(o),r.high[i])>.7).length;
      ok=n/r.high.length>=.5;score=n/r.high.length;flaw=ok?'fine':'astray';text=ok?'Башня пала! '+n+' из '+r.high.length+' деталей внизу.':'Башня стоит. Задел '+n+' из '+r.high.length+'.';
    }
    const items=r.items,trial=recordTrial(r,!!ok,flaw,text,score);
    if(ok){
      r.shots++;
      if(r.shots===1){
        r.name=christen(items,job.kind,book.list.length+1);
        r.record={name:r.name,kind:job.kind,gene:trial.gene,mass:trial.mass,load:r.goal.o?.type,wins:1,fails:0,earlyFails:r.tries,parts:trial.parts,testId:r.previous,gravity:trial.gravity,wind:trial.wind,ideas:r.quest.tried,version:r.version,note:text,goal:r.goal.text};
        book.add(r.record);book.learn(job.kind,items,true);
        feel('eureka');say(text+(r.tries?' Вот что дала переделка!':'')+' Назову «'+r.name+'».',5,'result');
      }else{r.record.wins++;book.save();feel('done');say(text,3,'result')}
      if(r.shots<3&&!r.goal.once&&again(r)){next('rearm');return out}
      const name=r.name;
      return finish(r.shots>1?'«'+name+'» сработал '+r.shots+' раза подряд. Оставлю в хозяйстве.':'«'+name+'» готов. Чертёж в блокноте.');
    }
    if(r.shots){r.record.fails++;book.save();return finish(text+' Но '+r.shots+(r.shots>1?' раза':' раз')+' сработало. Хватит на сегодня.')}
    r.tries++;book.learn(job.kind,items,false);feel('fail');
    if(r.tries>=(r.goal.once?2:4))return finish(r.goal.once?text+' Вторая попытка мимо.':text+' Четыре версии, и все мимо. Отложу.',false);
    // Ошибка: понять причину, исправить в уме с учётом опыта и собрать новую версию.
    r.version++;(r.ban??=new Map()).set(signature(r.gene),flaw);
    const base=r.gene;r.goal.base=job.kind==='haul'?undefined:job.kind==='topple'?undefined:r.goal.base;
    const keep=r.payload;for(const o of r.bodies)delete o.inventing;
    if(job.kind==='haul'){ // груз теперь в другом месте
      for(const l of links.slice())if(r.bodies.includes(l.a)||r.bodies.includes(l.b))detach(l);
    }
    r.payload=keep;
    const fresh=formulate(r.goal);
    if(!fresh)return finish('Для новой версии нет места.',false);
    r.job=fresh;r.toppled=false;r.brake=0;
    think(r.quest.solved&&!r.draft?[base,...r.quest.genes]:[...r.quest.genes,base]);
    r.old=1;r.arrived=true;r.time=0;
    say(text+' '+pick({far:['Проскочила. Тормоза не помешают.','Перестарался с оборотами.'],weak:['Не хватило тяги.','Буксует сильнее, чем я думал.'],tipped:['Расширю основание.','Нужна опора пошире.'],stuck:['На деле даже не тронулась.','Расчёт обещал больше.'],astray:['Увело в сторону.','Прицел сбит.'],short:['Не дотянула.','Не хватило хода. Пересчитаю привод.']}[flaw]||['Разберусь.'],random)+' Делаю версию '+r.version+'.',5,'result');
    next('plan');return out;
  }
  // Пользоваться дальше: новая цель для той же машины.
  function again(r){
    const job=r.site;
    if(job.kind==='haul'){
      // Поворачивает такая машина плохо, зато умеет ехать прямо и назад. Адрес выбирает под неё.
      if(r.live.motors.every(m=>m.type!=='motor'&&m.type!=='fan'))return false;
      const root=r.bodies[0],p=at(root),f=new V(0,0,1).applyQuaternion(job.turn).applyQuaternion(q(r.live.job.startRot).invert()).applyQuaternion(root.body.rotation()).setY(0);
      if(f.length()<.8)return false;f.normalize();
      let best,top=-Infinity;
      for(const reverse of [false,true])for(const a of [0,.25,-.25,.5,-.5])for(const d of [6,5,4,3]){
        const to=p.clone().addScaledVector(f.clone().applyAxisAngle(up,a),reverse?-d:d);
        if(Math.max(Math.abs(to.x),Math.abs(to.z))>10.8||Math.hypot(to.x,to.z)<4.4)continue;
        if(objects.some(o=>!r.bodies.includes(o)&&o.type!=='base'&&across(p,to,at(o))<1.1+(o.type==='deck'?3:wide(o))))continue;
        const s=d-Math.abs(a)*3+(reverse?.5:0);if(s>top){top=s;best={to,reverse}}
      }
      if(!best)return false;
      r.site={...job,goal:best.to,at:p.setY(0),reverse:best.reverse};r.route=true;return true;
    }
    if(job.kind==='topple')return false;
    if(job.kind==='throw'){ // следующий снаряд: такая же деталь или та же самая
      const o=objects.find(x=>x!==r.payload&&x.type===r.payload.type&&x.mass===r.payload.mass&&loose(x)&&still(x)&&!r.bodies.includes(x)&&at(x).y<1.2);
      if(o){const i=r.bodies.indexOf(r.payload);delete r.payload.inventing;r.payload=o;r.bodies[i]=o}
    }
    return true;
  }
  function rearm(r,dt,out,face,next){
    const job=r.site;
    if(r.route){ // машина остаётся где есть, меняется только пункт назначения
      out.status='Новый маршрут';face(job.goal.clone().setY(.6),.5);
      if(r.wait<1.6)return out;
      const load=r.bodies[0];
      r.from=at(load);r.ticks=STAND;r.count=0;r.brake=0;r.landed=null;
      r.site={...job,seconds:11};
      Object.assign(r.live,{goal:job.goal,phase:1});r.live.job={...r.live.job,arrived:false,reverse:job.reverse,steer:Math.max(1.2,r.gene.steer??1.5)};
      for(const m of r.live.motors)if(m.type!=='motor')m.active=true;
      next('launch',job.reverse?'Теперь обратно, задним ходом.':pick(['Раз ездит, пусть поработает. Новый адрес!','Ещё рейс. Поехали.'],random));return out;
    }
    out.status=job.kind==='lift'?'Опускаю и повторяю':'Заряжаю снова';face(job.at.clone().setY(1),1);
    if(r.wait<.05)for(const o of r.bodies)if(live.has(o.type)&&o.type!=='jumper')o.active=o.type==='motor';
    if(r.wait<.6)return out;
    let all=true;
    r.bodies.forEach((o,i)=>{ // вернуть каждую деталь в исходное положение
      if(!i&&o.fixed)return;
      const pose=r.poses[i];eyes.expectImpact(o,3);
      const lone=o===r.payload,far=flat(at(o),pose.p)>.05;
      const goal=lone&&far?(at(o).y<3.1?at(o).setY(3.2):pose.p.clone().setY(3.2)):pose.p;
      if(!guide(o,goal,pose.q,dt,6)||lone&&far)all=false;
    });
    for(const l of links)if(l.slider&&r.bodies.includes(l.slider)){l.reach=0;l.joints[0].configureMotorPosition(0,900,60)}
    if(all||r.wait>9){
      if(!all)return finish('Перезарядить не вышло, но разок сработало!');
      next('ready');
    }
    return out;
  }
  return {dream,begin,step,cancel,book,towers,shortage,recycle,
    simmer,get ripe(){return !!shelf?.ready},get active(){return !!run},get run(){return run},get built(){return built},
    owns:o=>!!run&&(run.bodies.includes(o)||run.payload===o||run.part===o||o?.inventing),
    reset(){run?.quest?.stop();shelf?.quest.stop();run=null;shelf=null;built.length=0;recent=[]},
    // Куда смотреть камере: на стройку, а во время испытания - на груз.
    get view(){
      if(!run)return null;
      if(run.phase==='launch'||run.phase==='judge'){const o=run.payload||run.bodies[0];return objects.includes(o)?at(o).lerp(run.site.at,.35).setY(1):null}
      return (run.site||run.job).at.clone().setY(1);
    },
    // Что рисовать голограммой: идея, которую робот обдумывает прямо сейчас.
    hologram(){
      if(!run)return null;
      const show=run.phase==='plan'?(run.quest?.best?.result.score>.1?run.quest.best.gene:run.quest?.idea):['clear','goto','build'].includes(run.phase)?run.gene:null;
      return show?{gene:show,job:site(show,run.job),solid:run.phase!=='plan',skip:run.phase==='build'?run.step:0,target:run.job.goal,radius:run.job.radius||.8}:run.job.goal&&{target:run.job.goal,radius:run.job.radius||.8};
    },
    report:()=>run&&{kind:run.goal.kind,phase:run.phase,text:run.goal.text,tried:run.quest?.tried||0,score:run.quest?.best?.result.score||0,threads:thinker.threads,draft:!!run.draft,version:run.version,shots:run.shots,name:run.name}};
}
