import {V,Q,q,v,parts,techs} from './physics.js';
import {across} from './fieldwork.js';

// Затеи со смыслом: у каждой есть повод, цель и проверка результата.
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const up=new V(0,1,0);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const [w,,d]=size(o);return Math.hypot(w,d)*.5};
export const plans={tidy:'Навести порядок',pins:'Сыграть в кегли',shelter:'Построить укрытие',domino:'Устроить домино',pyramid:'Сложить пирамиду',cart:'Собрать транспорт',ride:'Прокатиться',invent:'Изобрести механизм'};

export function createProjects({robot,objects,free,say,remember,eyes,gravity,tractor,walk,sound,feel}){
  let run=null;const stored=new Map(),rested=new Map();
  const light=o=>free(o)&&!o.dream&&!techs.includes(o.type)&&o.mass<=120&&!o.prototypePart&&wide(o)<=.95;
  const tidyAt=o=>{const p=stored.get(o);return p&&flat(at(o).sub(p)).length()<1.2};
  const lying=o=>light(o)&&at(o).y<1.3&&Math.hypot(at(o).x,at(o).z)>3.4&&!tidyAt(o)&&
    v(o.body.linvel()).length()<.3&&Math.max(Math.abs(at(o).x),Math.abs(at(o).z))<11;
  const crowded=(p,r,skip=[])=>objects.some(o=>!skip.includes(o)&&o.type!=='base'&&
    flat(at(o).sub(p)).length()<r+(o.type==='deck'?3:wide(o)));
  // Что годится в кегли: узкое и высокое. Чем бросать: ящик или колесо.
  const pins=()=>objects.filter(o=>light(o)&&(o.type==='pillar'||o.type==='motor'));
  const balls=()=>objects.filter(o=>light(o)&&o.type==='crate');
  // Ряд у стены, куда робот складывает мелочь.
  // Одинаковые вещи складывает рядом, как на складе.
  function shelf(o){
    const here=at(o),kin=[...stored].filter(([x])=>x!==o&&x.type===o.type&&objects.includes(x)).map(([,p])=>p).concat(run?.jobs.filter(j=>j.o.type===o.type).map(j=>j.to)||[]);let best,top=Infinity;
    for(const x of [-11.7,11.7])for(let z=-9.5;z<=9.5;z+=1.35){
      const p=new V(x,0,z),d=here.distanceTo(p)*(kin.length?.35:1)+(kin.length?Math.min(...kin.map(k=>k.distanceTo(p)))*1.6:0);
      if(d<top&&!crowded(p,wide(o)+.1,[o])&&!run?.jobs.some(j=>j.to.distanceTo(p)<1.2)){top=d;best=p}
    }
    return best;
  }
  // Прямая полоса под домино: n опор через метр, пол вокруг свободен.
  const tiles=()=>objects.filter(o=>light(o)&&o.type==='pillar');
  const bricks=()=>objects.filter(o=>light(o)&&o.type==='crate'&&at(o).y<1.2);
  function strip(n,skip){
    for(const [x,z,dx,dz] of [[7.5,-4,0,1],[-7.5,-4,0,1],[-4,7.5,1,0],[-4,-7.5,1,0],[9.5,-4,0,1],[-9.5,-4,0,1]]){
      const list=Array.from({length:n},(_,i)=>new V(x+dx*i*1.02,0,z+dz*i*1.02));
      if(list.every(p=>!crowded(p,.75,skip)))return list;
    }
  }
  function lane(){ // свободная дорожка под кегли
    for(const [x,z] of [[7,7],[-7,7],[7,-7],[-7,-7],[8,0],[-8,0],[0,8],[0,-8]]){
      const c=new V(x,0,z);if(!crowded(c,1.7))return c;
    }
  }
  const pyramids=[],standsStill=p=>p.every(({o,to})=>objects.includes(o)&&at(o).distanceTo(to)<.6);
  // Очки затеи. 0 - повода нет.
  function need(id,mood,time){
    if(time<(rested.get(id)??0))return 0;
    if(id==='tidy'){
      const n=objects.filter(lying).length;
      return n>=4?34+n*3+mood.bored*14:0;
    }
    if(id==='pins')return pins().length>=2&&balls().length&&lane()?38+mood.joy*30+mood.bored*26:0;
    if(id==='domino')return tiles().length>=4&&strip(4,tiles())?42+mood.joy*26+mood.bored*24:0;
    if(id==='pyramid')return bricks().length>=3&&lane()&&!pyramids.some(standsStill)?36+mood.bored*26+mood.joy*10:0;
    if(id==='shelter')return mood.fear>.5&&balls().filter(o=>at(o).distanceTo(at(robot))<7.5).length>=2?70+mood.fear*30:0;
    return 0;
  }
  function begin(id,time,danger){
    const here=at(robot),near=(a,b)=>at(a).distanceTo(here)-at(b).distanceTo(here);
    run={id,jobs:[],phase:'carry',time:0,moved:0,total:0};
    rested.set(id,time+({tidy:70,pins:110,shelter:60,domino:150,pyramid:140})[id]);
    if(id==='tidy'){
      for(const o of objects.filter(lying).sort(near).slice(0,3)){
        const to=shelf(o);if(to)run.jobs.push({o,to});
      }
      say(['Разбросано. Сложу у стены.','Наведу порядок, пока никто не споткнулся.','Уборка. Каждой детали своё место.']);
    }else if(id==='domino'){
      const list=tiles().sort(near).slice(0,6);if(list.length<4){run=null;return false}
      const line=strip(list.length,list)||strip(4,list);
      if(!line){run=null;return false}
      run.pins=list.slice(0,line.length);run.line=line;run.dir=line[1].clone().sub(line[0]).normalize();
      if(line[0].distanceTo(here)>line.at(-1).distanceTo(here)){line.reverse();run.dir.negate()}
      // Ставит с дальнего конца, чтобы не задеть готовые.
      run.pins.forEach((o,i)=>run.jobs.unshift({o,to:line[i].clone(),stand:true}));
      say(['Поставлю опоры в ряд. Сам знаешь зачем.','Домино! Главное не чихнуть.']);
    }else if(id==='pyramid'){
      run.center=lane();const list=bricks().sort(near),n=list.length>=6?6:3;
      if(!run.center||list.length<3){run=null;return false}
      const side=flat(here.clone().sub(run.center)).normalize().applyAxisAngle(up,Math.PI/2);let k=0;
      for(let row=n===6?3:2,y=0;row>0;row--,y++)for(let i=0;i<row;i++)
        run.jobs.push({o:list[k++],to:run.center.clone().addScaledVector(side,(i-(row-1)/2)*.98).setY(y*.905),stand:true,yaw:Math.atan2(-side.z,side.x)});
      run.plan=run.jobs.map(({o,to})=>({o,to:to.clone().setY(to.y+.45)}));
      say(['Сложу пирамиду. Для красоты.','Ящикам не хватает архитектуры.','Построю памятник хорошему настроению.']);
    }else if(id==='pins'){
      run.center=lane();
      if(!run.center||pins().length<2||!balls().length){run=null;return false}
      run.pins=pins().sort(near).slice(0,3);
      // Бросать будет в среднюю кеглю.
      run.dir=flat(here.clone().sub(run.center)).normalize();
      const side=run.dir.clone().applyAxisAngle(up,Math.PI/2);
      run.pins.forEach((o,i)=>run.jobs.push({o,to:run.center.clone().addScaledVector(side,(i-(run.pins.length-1)/2)*.72),stand:true}));
      run.ball=balls().sort(near)[0];
      say(['Расставлю кегли. Нужна честная игра.','Эти штуки похожи на кегли. Проверим!']);
    }else{
      const look=danger?flat(danger.clone().sub(here)).normalize():new V(Math.sin(robot.yaw),0,Math.cos(robot.yaw));
      run.dir=look;
      balls().sort(near).slice(0,3).forEach((o,i)=>run.jobs.push({o,to:here.clone().addScaledVector(look.clone().applyAxisAngle(up,[0,.72,-.72][i]),1.75)}));
      run.home=here;say(['Построю стенку. На всякий случай.','Мне нужно укрытие. Ящики подойдут.']);
    }
    run.total=run.jobs.length;
    if(!run.total){run=null;return false}
    remember();return true;
  }
  function finish(text,ok=true){feel(ok?'done':'fail');run=null;return {done:true,text,ok}}
  // Донести одну деталь: подойти, поднять, пройти с ней, поставить.
  function carry(j,dt,out){
    const {o,to}=j,here=at(robot),p=at(o);
    if(!free(o)){j.fail=true;return true}
    j.time=(j.time||0)+dt;
    if(j.time>34){j.fail=true;return true}
    out.attention={point:p,work:j.held?1:0};
    if(!j.held){
      out.status='Иду за деталью';
      if(walk(p,2.3,dt,o,null)){j.held=true;eyes.expectImpact(o,34)}
      return;
    }
    if(p.distanceTo(here)>4.6){j.held=false;return}
    const h=o.type==='motor'?.58:o.type==='wheel'?.17:size(o)[1]*.5,gap=flat(to.clone().sub(here)).length();
    out.status='Несу деталь';
    const stop=j.stand?3.3:2.5;
    if(j.set===undefined&&gap>stop){
      hold(o,dt);
      if(!j.ready){j.ready=p.y>.75||(j.lift=(j.lift||0)+dt)>2;return}
      walk(to,stop-.1,dt,null,o);
      // Груз отстал или ушёл вбок - притормозить и подождать.
      const front=here.clone().add(new V(Math.sin(robot.yaw)*1.4,0,Math.cos(robot.yaw)*1.4));
      out.slow=Math.max(.15,Math.min(1,1.5-flat(p.clone().sub(front)).length()*1.1));return;
    }
    // Ставлю: поднять над местом, опустить ровно.
    j.set??=j.stand?0:1;out.status='Ставлю на место';
    j.setting=(j.setting||0)+dt;
    if(j.setting>(to.y>.5?13:9)){j.fail=true;return true}
    if(gap<.95+wide(o)){ // отойти, чтобы не поставить груз на себя
      out.move.copy(here).sub(to).setY(0).normalize().multiplyScalar(.5);
    }
    // Кеглю проносим над соседними: сначала вверх, потом вбок, потом вниз.
    const rise=Math.max(2.95,to.y+2.1),goal=to.clone().setY(j.set===2?to.y+h+.03:j.stand?rise:h+.55);
    if(j.set===0&&!j.rise&&flat(p.clone().sub(here)).length()<1.05){
      hold(o,dt);out.turn=Math.atan2(to.x-here.x,to.z-here.z);return;
    }
    if(j.set===0){
      // Поднимать чуть в стороне от себя: впритык к корпусу груз застревает.
      if(!j.rise){const off=flat(p.clone().sub(here)),n=off.length()||1;j.rise=here.clone().addScaledVector(off.divideScalar(n),Math.max(1.35,n)).setY(rise)}
      goal.copy(j.rise);
    }
    const safe=across(p,goal,here)>.9||flat(p.clone().sub(here)).length()<.95;
    if(!safe){hold(o,dt);out.turn=Math.atan2(to.x-here.x,to.z-here.z);return}
    // Колесо кладём плашмя, чтобы не укатилось.
    const rot=o.type==='wheel'?new Q().setFromAxisAngle(new V(0,0,1),Math.PI/2):new Q().setFromAxisAngle(up,j.yaw??(j.stand?0:Math.PI/2));
    if(guide(o,goal,rot,dt)&&++j.set===3)return true;
  }
  // Ведёт груз не быстрее 2 м/с, иначе робот примет его за летящий предмет.
  function guide(o,goal,rot,dt){
    const p=at(o),d=goal.clone().sub(p),near=d.length()<.4;
    return tractor(o,p.add(d.clampLength(0,.4)),rot,dt,gravity())&&near;
  }
  function hold(o,dt){
    const here=at(robot),front=new V(Math.sin(robot.yaw)*1.4,.6,Math.cos(robot.yaw)*1.4);
    if(across(at(o),here.clone().add(front),here)<.95){
      const r=flat(at(o).sub(here)).normalize(),a=Math.atan2(r.x,r.z);
      const d=Math.atan2(Math.sin(robot.yaw-a),Math.cos(robot.yaw-a));
      front.copy(r.applyAxisAngle(up,Math.max(-.5,Math.min(.5,d)))).multiplyScalar(1.5).setY(.6);
    }
    guide(o,here.add(front),new Q().setFromAxisAngle(up,robot.yaw),dt,gravity());
  }
  // Низкий быстрый бросок в среднюю стоящую кеглю.
  function roll(r){
    const pin=r.pins.filter(standing).sort((a,b)=>flat(at(a).sub(r.center)).length()-flat(at(b).sub(r.center)).length())[0];
    const from=at(r.ball),d=(pin?at(pin):r.center).setY(.75).sub(from),t=.42;
    r.ball.body.setAngvel(new V(),true);
    r.ball.body.setLinvel(new V(d.x/t,d.y/t+gravity()*t*.5,d.z/t),true);
    sound?.(at(r.ball));
  }
  const standing=o=>objects.includes(o)&&new V(0,1,0).applyQuaternion(q(o.body.rotation())).y>.8;
  function tick(dt){
    const r=run,out={move:new V(),turn:undefined,attention:null,status:plans[r.id]};
    r.time+=dt;
    if(r.time>(r.id==='pyramid'?200:150))return finish('Затянулось. Закончу позже.',false);
    if(r.phase==='carry'){
      const j=r.jobs[0];
      if(j){
        if(carry(j,dt,out)){
          r.jobs.shift();
          if(!j.fail){r.moved++;if(r.id==='tidy')stored.set(j.o,j.to.clone())}
        }
        return out;
      }
      if(!r.moved)return finish('Не получилось. Детали не даются.',false);
      if(r.id==='tidy')return finish(r.moved+' на месте. Теперь можно ходить не глядя.');
      if(r.id==='pyramid'){
        const ok=standsStill(r.plan);if(ok)pyramids.push(r.plan);
        return finish(ok?'Готово. '+r.plan.length+' ящиков, ни одного гвоздя.':'Покосилась. Назовём это модерном.',ok);
      }
      r.phase=r.id==='pins'?'aim':r.id==='domino'?'stance':'hide';r.wait=0;
      if(r.id==='shelter')say('Готово. Посижу за стенкой.');
    }
    if(r.phase==='stance'){ // встать у первой костяшки и толкнуть её
      const first=r.line[0].clone().addScaledVector(r.dir,-1.7);out.status='Подхожу к началу ряда';r.wait+=dt;
      if(!walk(first,.6,dt,null,null)&&r.wait<14)return out;
      r.phase='tip';r.wait=0;r.up=r.pins.filter(standing).length;
      if(r.up<3)return finish('Половина уже упала. Репетиция окончена.',false);
      say('Три, два, один...');
    }
    if(r.phase==='tip'){
      r.wait+=dt;const o=r.pins.slice().sort((a,b)=>at(a).distanceTo(r.line[0])-at(b).distanceTo(r.line[0]))[0];
      out.turn=Math.atan2(r.dir.x,r.dir.z);out.attention={point:r.line[Math.min(r.line.length-1,Math.floor(r.wait*2))].clone().setY(1),work:r.wait<1?1:0};out.status='Домино';
      if(!r.thrown&&r.wait>1){
        r.thrown=true;r.pins.forEach(x=>eyes.expectImpact(x,8));sound?.(at(o));
        o.body.applyImpulseAtPoint(r.dir.clone().multiplyScalar(o.body.mass()*1.9),at(o).setY(at(o).y+.75),true);
      }
      if(r.wait>4.6){const fell=r.up-r.pins.filter(standing).length;return finish(fell>=r.up?'Все '+fell+' легли! Обожаю физику.':'Упало '+fell+' из '+r.up+'. Зазоры великоваты.',fell>1)}
      return out;
    }
    if(r.phase==='hide'){
      r.wait+=dt;out.attention={point:at(robot).addScaledVector(r.dir,3).setY(.7+.5*Math.sin(r.wait*1.7)),work:0};
      out.turn=Math.atan2(r.dir.x,r.dir.z);out.status='Сижу в укрытии';
      return r.wait>6?finish('Вроде тихо. Выхожу.'):out;
    }
    if(r.phase==='aim'){ // отойти на линию броска
      if(!free(r.ball))return finish('Мяч забрали. Игра окончена.',false);
      const line=r.center.clone().addScaledVector(r.dir,4.6);
      out.status='Занимаю линию';
      if(!r.there){if(walk(line,1.1,dt,null,null))r.there=true;else if((r.wait+=dt)>14)r.there=true;return out}
      r.phase='bring';r.jobBall={o:r.ball,to:r.center.clone().addScaledVector(r.dir,3.1)};
    }
    if(r.phase==='bring'){
      out.status='Несу мяч';
      if(carry(r.jobBall,dt,out)){
        if(r.jobBall.fail)return finish('Мяч не поднимается. Ничья.',false);
        r.phase='throw';r.wait=0;r.pins.forEach(o=>eyes.expectImpact(o,6));r.up=r.pins.filter(standing).length;
        say('Внимание. Бросок!');
      }
      return out;
    }
    if(r.phase==='throw'){
      r.wait+=dt;out.attention={point:r.center.clone().setY(.8),work:1};
      const d=r.center.clone().sub(at(robot));out.turn=Math.atan2(d.x,d.z);
      if(!r.thrown&&r.wait>.7){r.thrown=true;eyes.expectImpact(r.ball,6);roll(r)}
      if(r.wait>3.6){
        const left=r.pins.filter(standing).length,hit=r.up-left;
        return finish(hit<=0?'Мимо. Кегли смеются.':left?'Сбил '+hit+' из '+r.up+'. Неплохо для магнита.':'Страйк! Все кегли лежат.',hit>0);
      }
    }
    return out;
  }
  const lack=()=>pins().length<3?'pillar':balls().length?'':'crate';
  return {need,lack,begin,tick,cancel(){run=null},reset(){run=null;stored.clear();rested.clear();pyramids.length=0},
    get active(){return run?.id},get run(){return run},owns:o=>!!run&&(run.pins?.includes(o)||run.ball===o||run.jobs.some(j=>j.o===o)),
    tidy:o=>!!tidyAt(o)};
}
