import {V,Q,q,v,parts} from './physics.js';
import {survey} from './navigation.js';

// Робота заперли. Модуль находит слабые места, сравнивает способы и выбирает один.
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const up=new V(0,1,0);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const [w,,d]=size(o);return Math.hypot(w,d)*.5};
const aim=d=>Math.atan2(d.x,d.z);
export const ways={
  gate:{title:'Открыть ворота',base:78,lines:['Тут же ворота! Подниму створку.','Зачем ломать, если есть дверь.']},
  squeeze:{title:'Протиснуться',base:58,lines:['Вижу щель. Пойду боком.','Втяну болты и пролезу боком.','Щель узкая, но моя.']},
  gentle:{title:'Переставить',base:62,lines:['Ломать не буду. Переставлю аккуратно.','Подвину и поставлю рядом. Кто-то же старался.','Открою проход без грохота.']},
  shove:{title:'Напролом',base:58,lines:['Разбег, плечо вперёд, поехали!','Проход закрыт? Сейчас откроется.','Пойду напролом. Держите ящики.']},
  smash:{title:'Разбить',base:46,lines:['Стена против импульса. Ставлю на импульс.','Разнесу по кирпичику. С верхнего.','Кто не спрятал башню, я предупредил.']},
  cut:{title:'Разрезать',base:26,lines:['Закреплено намертво. Достаю резак.','По-хорошему не открывается. Режу.']},
  help:{title:'Позвать на помощь',base:0,lines:['Сам не выберусь. Открой любую сторону!','Эй! Я тут немного замурован.','Признаю, крепко построено. Выпусти меня.']}
};

const noticed=['Стоп. Меня заперли?','Интересно. Выхода не вижу.','Так, стены раньше стояли дальше.'];

export function createBreakout({robot,objects,attached,reserved,settings,gravity,remember,split,say,tractor,eyes,memory}){
  const used=[];          // последние способы, чтобы не повторяться
  let run=null,failed=new Map();
  const locked=()=>failed.size>0||!!run;
  const loose=o=>!o.fixed&&!attached(o).length&&o.type!=='deck'&&o.type!=='base';
  const skip=o=>o.type==='deck'||o.type==='base';
  // Заперт, если пешком доступно меньше трети свободного пола.
  // Летящие предметы и свой груз стеной не считаем.
  function closed(mine=()=>false){
    const p=at(robot),still=objects.filter(o=>!mine(o)&&(o.fixed||v(o.body.linvel()).length()<1.2));
    if(robot.fallen||robot.feet().y>.4||Math.hypot(p.x,p.z)<3.6&&p.y>1.2)return false; // со стенда можно спрыгнуть
    return survey(still,p).share()<.33;
  }
  // Осматривает 16 направлений и собирает то, что мешает в каждом.
  function look(){
    const here=at(robot),list=[];
    for(let k=0;k<16;k++){
      const dir=new V(0,0,1).applyAxisAngle(up,k*Math.PI/8);
      const wall=[];
      for(const o of objects){
        if(skip(o))continue;
        const d=flat(at(o).sub(here)),along=d.dot(dir),side=Math.abs(d.x*dir.z-d.z*dir.x);
        if(along>.1&&along<4.2&&side<.62+wide(o)*.5)wall.push({o,along,y:at(o).y});
      }
      if(!wall.length)continue;
      const near=Math.min(...wall.map(w=>w.along));
      const front=wall.filter(w=>w.along<near+1).map(w=>w.o);
      const end=here.clone().addScaledVector(dir,near+2.1);
      if(Math.max(Math.abs(end.x),Math.abs(end.z))>12.6||Math.hypot(end.x,end.z)<3.7&&here.y<1.6)continue;
      const mass=front.reduce((n,o)=>n+o.mass,0);
      const top=Math.max(...front.map(o=>at(o).y+size(o)[1]*.5));
      list.push({dir,near,front,end,mass,top});
    }
    // Проверяем на карте, что за этой стеной действительно свобода.
    return list.sort((a,b)=>a.mass-b.mass).slice(0,8)
      .filter(s=>survey(objects.filter(o=>!s.front.includes(o)),here,.45).share()>=.33);
  }
  // Щель, в которую можно пройти боком. Меряет расстояние до настоящих граней деталей.
  function gap(){
    const here=at(robot),near=objects.filter(o=>!skip(o)&&flat(at(o).sub(here)).length()<4.6);
    const room=p=>{
      let best=1;
      for(const o of near)for(const y of [.45,1.1]){
        const hit=o.collider.projectPoint(p.setY(y),true);
        if(hit)best=Math.min(best,hit.isInside?0:v(hit.point).distanceTo(p));
      }
      return best;
    };
    const list=[];
    for(const [x,z] of [[0,0],[.4,0],[-.4,0],[0,.4],[0,-.4]]){
      const from=here.clone().add(new V(x,0,z));
      if((x||z)&&room(from.clone())<.45)continue;
      for(let k=0;k<48;k++){
        const dir=new V(0,0,1).applyAxisAngle(up,k*Math.PI/24);
        let width=1,r=.3;
        for(;r<=3.6&&width>=.33;r+=.15)width=Math.min(width,room(from.clone().addScaledVector(dir,r)));
        if(width>=.33)list.push({width,path:[from,from.clone().addScaledVector(dir,3.4)]});
      }
    }
    return list.sort((a,b)=>b.width-a.width).slice(0,3)
      .find(g=>Math.max(Math.abs(g.path[1].x),Math.abs(g.path[1].z))<12.4&&survey(objects,g.path[1]).share()>=.33)?.path;
  }
  // Ворота в стене клетки. За ними должно быть свободно.
  function nearGate(){
    const here=at(robot);
    for(const o of objects)if(o.type==='gate'&&!o.active&&!reserved(o)){
      const d=flat(at(o).sub(here)),near=d.length();
      if(near>4.5||survey(objects.filter(x=>x!==o),here,.45).share()<.33)continue;
      const dir=new V(0,0,1).applyQuaternion(q(o.body.rotation()));if(dir.dot(d)<0)dir.negate();
      return {o,dir,near,front:[o],end:at(o).setY(0).addScaledVector(dir,1.9),mass:o.mass,top:2};
    }
  }
  // Свободное место для детали снаружи прохода.
  function place(o,s,taken){
    const here=at(robot),from=at(o),r=wide(o);
    for(const range of [1.5,2.2,3,3.8])for(const a of [1.1,-1.1,1.5,-1.5,.75,-.75]){
      const p=from.clone().addScaledVector(s.dir.clone().applyAxisAngle(up,a),range);
      if(Math.max(Math.abs(p.x),Math.abs(p.z))+r>13||Math.hypot(p.x,p.z)<3.2+r)continue;
      const d=flat(p.clone().sub(here));
      if(d.dot(s.dir)>0&&Math.abs(d.x*s.dir.z-d.z*s.dir.x)<r+.75)continue;
      if(taken.some(t=>flat(t.clone().sub(p)).length()<r*2+.1))continue;
      if(objects.some(x=>x!==o&&!skip(x)&&flat(at(x).sub(p)).length()<r+wide(x)))continue;
      return p.setY(size(o)[1]*.5+.03);
    }
  }
  // Очки = нрав способа + обстановка + настроение + опыт - повтор.
  function choices(mood={}){
    const {anger=0,fear=0}=mood,sides=look(),slit=gap(),rows=[];
    const add=(id,bonus,data)=>{
      const again=used.indexOf(id);
      rows.push({id,title:ways[id].title,...data,score:Math.round(ways[id].base+bonus+
        30*((memory?.trust('out:'+id)??.5)-.5)-(again<0?0:again?8:16)-34*(failed.get(id)||0)+Math.random()*20-10)});
    };
    if(slit)add('squeeze',10*fear-8*anger,{path:slit});
    const door=nearGate();if(door)add('gate',0,{side:door});
    const pick=(test,cost)=>sides.filter(test).sort((a,b)=>cost(a)-cost(b))[0];
    const movable=s=>s.front.every(o=>loose(o)&&!reserved(o));
    const light=pick(s=>movable(s)&&s.front.length<=4,s=>s.front.length+s.mass/400);
    if(light)add('gentle',-5*light.front.length-Math.max(0,light.mass-260)*.012-26*anger+12*fear,{side:light});
    // Тележку на колёсах можно оттолкнуть целиком, резать её незачем.
    const push=pick(s=>s.front.every(o=>!o.fixed&&!reserved(o))&&s.mass<=165&&s.top<2.1,s=>s.mass);
    // Высокая башня может упасть на голову, поэтому плечом её лучше не трогать.
    if(push)add('shove',22*anger-26*fear-push.mass*.09-(push.top>1.4?14:0),{side:push});
    const hit=pick(movable,s=>s.mass);
    if(hit)add('smash',24*anger-10*fear+(hit.top>1.4?8:0),{side:hit});
    const hard=pick(s=>s.front.some(o=>!loose(o))&&s.front.every(o=>!reserved(o)),
      s=>s.front.filter(o=>!loose(o)).length*50+s.mass);
    if(hard&&settings.create)add('cut',14*anger,{side:hard});
    // Помощь зовёт, когда вариантов нет или три попытки сорвались.
    if(!rows.length||[...failed.values()].reduce((a,b)=>a+b,0)>2)add('help',60,{});
    return rows.sort((a,b)=>b.score-a.score);
  }
  function start(mood){
    const rows=choices(mood),best=rows[0];
    run={...best,rows,phase:0,time:0,think:1.5,from:at(robot),taken:[],wait:0,shots:0};
    if(best.id!=='help')remember();
    const s=best.side;
    if(s)run.queue=s.front.slice().sort((a,b)=>at(b).y-at(a).y);
    say(noticed[Math.floor(Math.random()*noticed.length)],1.5);
    return run;
  }
  function finish(ok){
    const {id}=run;run=null;
    if(id!=='help')memory?.note('out:'+id,ok);
    if(ok){
      used.unshift(id);used.length=Math.min(2,used.length);failed.clear();
    }else failed.set(id,(failed.get(id)||0)+1);
    return {done:true,ok,id};
  }
  // Один шаг выбранного способа. Возвращает движение, взгляд и итог.
  function tick(dt){
    const r=run,here=at(robot),out={move:new V(),turn:undefined,attention:null,status:ways[r.id].title};
    if(r.think>0){ // сначала осмотреться, потом действовать
      const base=r.look??=robot.yaw,t=1.5-r.think;r.think-=dt;
      out.turn=base+Math.sin(t*4.2)*1.1;out.status='Ищу выход';
      out.attention={point:here.clone().add(new V(3*Math.sin(out.turn),.5,3*Math.cos(out.turn))),work:0};
      if(r.think<=0){const l=ways[r.id].lines;say(l[Math.floor(Math.random()*l.length)],3.4)}
      return out;
    }
    r.time+=dt;r.wait-=dt;
    if(r.time>(r.id==='help'?9:r.id==='gentle'?26+(r.side?.mass>300?16:0):15))return finish(!closed());
    const walk=(dir,speed)=>out.move.copy(dir).setY(0).normalize().multiplyScalar(speed);
    const s=r.side;
    if(s){
      out.turn=aim(s.dir);
      out.attention={point:here.clone().addScaledVector(s.dir,s.near).setY(.9),work:0};
    }
    if(r.id==='help'){
      out.turn=robot.yaw+Math.sin(r.time*1.4)*.02;
      out.attention={point:here.clone().add(new V(3*Math.sin(robot.yaw),1.6,3*Math.cos(robot.yaw))),
        work:.5+.5*Math.sin(r.time*5),listen:.12*Math.sin(r.time*3)};
      if(r.wait<=0){r.wait=1.5;if(!closed())return finish(true)}
      return out;
    }
    if(r.id==='squeeze'){
      while(r.path.length>1&&flat(r.path[0].clone().sub(here)).length()<.2){r.start=r.path.shift();r.stuck=0}
      if(!r.path.length)return finish(!closed());
      // Держится линии, а не конечной точки: иначе плечо цепляет край щели.
      let d=flat(r.path[0].clone().sub(here));
      if(r.path.length===1){
        const line=flat(r.path[0].clone().sub(r.line??=r.start??here.clone())),along=line.clone().normalize();
        const passed=flat(here.clone().sub(r.line)).dot(along);
        const off=flat(r.line.clone().addScaledVector(along,passed).sub(here));
        if(line.length()-passed<.2)return finish(!closed());
        d=along.clone().multiplyScalar(off.length()>.1?.12:.5).add(off);
        out.turn=aim(along)+Math.PI/2;
        if(Math.abs(Math.sin(robot.yaw-aim(along)))>.92)walk(d,.42);
        r.stuck=(r.stuck||0)+dt;
        return r.stuck>9?finish(!closed()):out;
      }
      // Боком робот вдвое уже: проходит в щель 70 см.
      out.turn=aim(d)+Math.PI/2;
      const ready=Math.abs(Math.sin(robot.yaw-aim(d)))>.9;
      if(ready)walk(d,.42);
      r.stuck=(r.stuck||0)+dt;
      return r.stuck>5?finish(!closed()):out;
    }
    // Сквозь открытое место выходим наружу. Общий финал для остальных способов.
    if(r.phase===9){
      const d=flat(s.end.clone().sub(here));
      if(d.length()<.45||r.exit>6)return finish(!closed());
      r.exit=(r.exit||0)+dt;walk(d,.8);out.turn=aim(d);return out;
    }
    if(r.id==='gate'){
      const d=flat(at(s.o).sub(here));out.turn=aim(d);out.attention={point:at(s.o),work:1};
      if(r.phase===0){
        if(d.length()>1.5&&r.time<6){walk(d,.6);out.attention.work=0;return out}
        r.phase=1;r.wait=.7;return out;
      }
      if(r.phase===1&&r.wait<=0){s.o.active=true;r.phase=2;r.wait=1}
      if(r.phase===2&&r.wait<=0)r.phase=9;
      return out;
    }
    if(r.id==='shove'){
      if(r.phase===0){ // отойти для разбега, насколько пускает место
        const back=here.clone().addScaledVector(s.dir,-.5);
        const room=survey(objects,here).clear(here,back);
        if(r.time<.9||room&&r.time<1.8&&here.distanceTo(r.from)<.75){
          if(room&&r.time>.35)walk(s.dir.clone().negate(),.5);
          return out;
        }
        r.phase=1;r.wait=5.5;s.front.forEach(o=>eyes.expectImpact(o,6));
      }
      const gone=flat(here.clone().sub(r.from)).dot(s.dir);
      if(gone>s.near+1.5||r.wait<=0)return finish(!closed());
      walk(s.dir,1.45);return out;
    }
    if(r.id==='smash'){
      if(r.time<.8)return out;
      if(r.wait>0){out.attention.work=1;return out}
      const o=r.queue.find(o=>objects.includes(o)&&loose(o)&&flat(at(o).sub(here)).length()<s.near+1.05&&
        Math.abs(aim(flat(at(o).sub(here)))-aim(s.dir))%(2*Math.PI)<1.2);
      if(!o||r.shots>=7){r.phase=9;return out}
      const dir=flat(at(o).sub(here)).normalize();dir.y=.16;
      eyes.expectImpact(o,3);eyes.quietFor(1.6);
      r.shot?.(o);
      // Энергия удара одна и та же: лёгкое улетает, тяжёлое сдвигается.
      o.body.applyImpulse(dir.normalize().multiplyScalar(o.mass*Math.min(5.2,Math.sqrt(3400/o.mass))),true);
      r.shots++;r.wait=.75;out.attention={point:at(o),work:1,shot:o};
      return out;
    }
    if(r.id==='cut'){
      if(r.time<.8||r.wait>0){out.attention.work=1;return out}
      const o=s.front.find(o=>objects.includes(o)&&!loose(o));
      if(o&&r.shots<5){
        r.shots++;r.wait=.9;eyes.quietFor(1.5);split(o);return out;
      }
      return finish(!closed()); // дальше решит заново: остатки уже можно двигать
    }
    // Аккуратно: сначала вверх, потом в сторону, потом вниз.
    const o=r.queue[0];
    if(!o){r.phase=9;return out}
    if(!objects.includes(o)||!loose(o)||reserved(o)){r.queue.shift();r.drop=null;return out}
    if(!r.drop){
      const p=place(o,s,r.taken);
      if(!p)return finish(false);
      r.drop=p;r.stage=0;r.wait=o.mass>120?13:7;r.rot=new Q().setFromAxisAngle(up,s.dir.x?aim(s.dir):0);
      const e=new V(1,0,0).applyQuaternion(q(o.body.rotation()));
      r.rot=Math.abs(e.y)<.3?new Q().setFromAxisAngle(up,Math.atan2(-e.z,e.x)):q(o.body.rotation());
      eyes.expectImpact(o,7);
    }
    out.attention={point:at(o),work:1};
    const high=Math.max(s.top,2)+size(o)[1]*.5+.25;
    const goal=r.stage===0?at(o).setY(high):r.stage===1?r.drop.clone().setY(high):r.drop;
    if(r.stage===0)goal.copy(r.lift??=at(o).setY(high));
    const d=goal.clone().sub(at(o)),near=d.length()<.45;
    if(tractor(o,at(o).add(d.clampLength(0,.45)),r.rot,dt,gravity())&&near){
      if(++r.stage===3){r.taken.push(r.drop);r.queue.shift();r.drop=r.lift=null}
    }
    if(r.wait<=0)return finish(!closed());
    return out;
  }
  return {closed,choices,start,tick,reset(){run=null;failed.clear();used.length=0},
    cancel(){run=null},free(){failed.clear()},get locked(){return locked()},get active(){return !!run},get run(){return run},
    get tried(){return failed.size}};
}
