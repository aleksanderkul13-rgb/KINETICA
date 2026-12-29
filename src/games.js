import R from '@dimforge/rapier3d-compat';
import {V,Q,q,v,parts,updateDrive,ghost} from './physics.js';
import {across} from './fieldwork.js';
import {verbs,channelOf,startsOn} from './devices.js';

// Занятия с новыми предметами: футбол, знакомство с устройствами, ворота, злость на безопасной мишени.
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const up=new V(0,1,0);
const size=o=>o.size||parts[o.type][1];
const wide=o=>{const s=size(o);return Math.hypot(s[0],s[2])*.5};
const num=n=>n.toFixed(1).replace('.',',');
const pick=l=>l[Math.floor(Math.random()*l.length)];
export const games={football:'Погонять мяч',gadget:'Разобраться с устройством',quiet:'Выключить ветер',rage:'Крушить всё подряд',gate:'Открыть ворота'};
const curious={fan:'Вентилятор',piston:'Поршень',magnet:'Электромагнит',gate:'Ворота',jumper:'Трамплин',button:'Кнопка',motor:'Мотор',solar:'Солнечная панель',battery:'Аккумулятор',lamp:'Фонарь',charger:'Зарядка',printer:'Принтер',conveyor:'Конвейер',teleport:'Телепорт',drone:'Дрон'};
// Что робот говорит, когда понял, зачем нужна вещь.
const lessons={
  fan:d=>d>.3?'Дует! Сдвинул соседа на '+num(d)+' м. Пригодится как двигатель.':'Дует, но толкать тут нечего. Запомню.',
  piston:d=>'Шток ходит туда и обратно. Из этого выйдет подъёмник.',
  magnet:d=>d>.2?'Притянул соседа на '+num(d)+' м. Сильный!':'Магнит. Поблизости пусто, но хватка чувствуется.',
  gate:()=>'Створка поднимается. Значит, меня этим не запереть.',
  jumper:d=>d>.6?'Подбросил на '+num(d)+' м! Хочу такой в кроссовки.':'Пружинит. Надо будет что-нибудь на него уронить.',
  button:()=>'Кнопка держит контакт, пока на ней стоят.',
  motor:()=>'Мотор тянет ровно.',
  solar:(d,o)=>(o.output||0)>.5?'Ловит свет. Даёт '+Math.round((o.output||0)*80)+'% мощности.':'Света почти нет. Надо повернуть или убрать тень.',
  battery:(d,o)=>'Внутри '+Math.round((o.charge??.5)*100)+'% заряда. Держит свет ночью.',
  lamp:()=>'Горит! Ночью включу сам.',
  charger:()=>'Током не бьётся. Буду заходить на подзарядку.',
  printer:(d,o)=>o.made?'Сам напечатал деталь! Теперь стройка пойдёт быстрее.':'Печатает детали. Надо освободить лоток.',
  conveyor:d=>d>.5?'Лента увезла ящик на '+num(d)+' м. Ногам отдых.':'Лента едет. Положу на неё груз, когда найду.',
  teleport:(d,o)=>o.linked?(d>1?'Ящик исчез и появился там! Запомню этот путь.':'Две площадки связаны. Буду срезать через них.'):'Одна площадка - это коврик. Нужна вторая.',
  drone:()=>'Летает и слушается! Будет носить детали.'};

export function createGames({robot,objects,attached,free,reserved,say,remember,eyes,gravity,tractor,walk,sound,feel,flash,know,detach,tech,net=()=>null}){
  let run=null;const rested=new Map();
  const here=()=>at(robot);
  const nearest=list=>list.sort((a,b)=>at(a).distanceTo(here())-at(b).distanceTo(here()))[0];
  const balls=()=>objects.filter(o=>o.type==='ball'&&free(o));
  const unknown=()=>objects.filter(o=>curious[o.type]&&!o.cutout&&o.type!=='motor'&&!know.has(o.type)&&!reserved(o)&&!o.inventing&&!o.dream&&eyes.memory.has(o)&&Math.hypot(at(o).x,at(o).z)>3.4);
  // Вентилятор, который дует прямо на робота.
  const gust=()=>objects.find(o=>{
    if(o.type!=='fan'||!o.active||o.inventing||o.dream||Math.abs(o.rpm)<60)return false;
    const d=here().sub(at(o)),dir=new V(0,0,Math.sign(o.rpm)||1).applyQuaternion(o.body.rotation()),along=d.dot(dir);
    return along>.3&&along<4&&d.addScaledVector(dir,-along).length()<1;
  });
  function need(id,mood,time){
    if(time<(rested.get(id)??0))return 0;
    if(id==='football')return balls().length?44+mood.joy*34+mood.bored*24-mood.fear*30:0;
    if(id==='gadget')return unknown().length?74:0;
    if(id==='quiet')return gust()&&mood.joy<.55?88:0;
    if(id==='rage')return mood.anger>.55?140+mood.anger*40:0;
    return 0;
  }
  // Ворота выбирает у стены, куда мяч может долететь и куда ничего не мешает бить.
  function mark(o){
    const p=at(o).setY(0),far=[];
    // Свои ворота со стадиона: бьёт в них, если мяч перед воротами.
    const own=net();if(own&&own.at.clone().sub(p).dot(own.dir)<-1.5&&own.at.distanceTo(p)<11)return own.at.clone().setY(0);
    for(let k=0;k<16;k++){const a=k*Math.PI/8,g=new V(11.4*Math.sin(a),0,11.4*Math.cos(a));g.x=Math.max(-10.6,Math.min(10.6,g.x*1.2));g.z=Math.max(-10.6,Math.min(10.6,g.z*1.2));
      const d=g.distanceTo(p),back=p.clone().addScaledVector(g.clone().sub(p).normalize(),-1.5);
      if(d<4.5||d>13||Math.max(Math.abs(back.x),Math.abs(back.z))>12)continue;
      if(objects.some(x=>x!==o&&x.type!=='base'&&(across(p,g,at(x))<.6+(x.type==='deck'?3:wide(x))||flat(at(x).sub(back)).length()<.8+(x.type==='deck'?3:wide(x)))))continue;
      far.push({g,s:Math.abs(d-8)+back.distanceTo(here().setY(0))*.35+Math.random()*2});
    }
    return far.sort((a,b)=>a.s-b.s)[0]?.g;
  }
  function begin(id,time,data){
    run={id,time:0,wait:0,phase:'go',data};rested.set(id,time+({football:75,gadget:4,quiet:25,rage:6,gate:3})[id]);
    if(id==='football'){
      run.o=nearest(balls());if(!run.o){run=null;return false}
      // Удобного удара нет: сначала вытащит мяч на свободное место.
      run.goal=mark(run.o);if(!run.goal){run.goal=at(run.o).setY(0).multiplyScalar(-1).normalize().multiplyScalar(10);run.fetch=true}
      run.kicks=run.goals=0;say(net()?['Матч на своём стадионе! Бью по воротам.','Свои ворота, свой мяч. Начинаем!']:['Мяч! Наконец-то серьёзное дело.','Бью в дальнюю стену. Вратаря нет.','Разомнусь с мячом. Счёт пока ноль.']);
    }else if(id==='gadget'){run.o=nearest(unknown());if(!run.o){run=null;return false}say(pick(['Что это у нас?','Незнакомая штука.','Такого я ещё не включал.'])+' '+curious[run.o.type]+'. Проверю в деле.')}
    else if(id==='quiet'){run.o=gust();say(['Дует прямо в микрофоны. Выключу.','Хватит сквозняка.'])}
    else if(id==='rage'){
      run.acts=0;run.hitDream=0;run.mood=data;run.o=prey(null);say(['Всё! Довели!','Ах так? Ну держитесь!','Сейчас тут будет жарко!']);
      if(!run.o){run.stomp=true;run.o=robot}
    }
    else if(id==='gate'){run.o=data;say(['Ворота. Открою, а не буду бодаться.','Закрыто? Для этого и придуман рычаг.'])}
    if(!run.o){run=null;return false}
    if(id!=='football')remember();
    return true;
  }
  function finish(text,ok=true,mood='done'){if(run.pull)freeBall(run.o);feel(ok?mood:'fail');run=null;return {done:true,text,ok}}
  // Магнит ведёт мяч жёстко: в полёте он никого не толкает и не проваливается.
  function catchBall(o){o.body.setBodyType(R.RigidBodyType.KinematicPositionBased,true);ghost(o,true)}
  function freeBall(o){
    if(!objects.includes(o))return;
    ghost(o,false);o.body.setBodyType(R.RigidBodyType.Dynamic,true);o.body.setLinvel(new V(),true);o.body.setAngvel(new V(),true);
  }
  function toggle(o,on){
    o.active=on;
    if(o.type==='motor')attached(o).forEach(updateDrive);
  }
  function tick(dt){
    const r=run,o=r.o,out={move:new V(),turn:undefined,attention:null,status:games[r.id]},p=here();
    r.time+=dt;r.wait+=dt;
    if(r.id==='rage')return rage(r,p,dt,out);
    if(!objects.includes(o))return finish('Было и нет. Ладно.',false);
    if(o.cutout)return finish('Сработала защита двигателя. Подожду проверки.',false);
    if(reserved(o))return finish('Забирай, я потом.',true);
    if(r.time>70)return finish('Наигрался.',true);
    const c=at(o),face=(a,work=0)=>{const d=a.clone().sub(p);out.turn=Math.atan2(d.x,d.z);out.attention={point:a.clone(),work}};
    if(r.id==='football')return football(r,o,c,p,dt,out,face);
    const reach=r.id==='gate'?1.75:2.1+wide(o)*.4;
    if(r.phase==='go'){
      out.status=games[r.id]+' · подхожу';
      if(walk(c,reach,dt,null,null)||r.wait>16){r.phase='act';r.wait=0}
      return out;
    }
    face(c,r.phase==='act'?1:.2);
    if(r.id==='quiet'||r.id==='gate'){
      if(r.phase==='act'&&r.wait>.6){
        toggle(o,r.id==='gate');sound?.('latch',c);flash?.(c,0x36ffdc,.2);r.phase='see';r.wait=0;
      }
      if(r.phase==='see'&&r.wait>(r.id==='gate'?1:.8))return finish(r.id==='gate'?'Открыто. Проход свободен.':'Тишина. Так лучше думается.');
      return out;
    }
    // Знакомство: включить, посмотреть, что изменилось вокруг, вернуть как было, сделать вывод.
    if(r.phase==='act'&&r.wait>.8){
      r.was=o.active;r.near=objects.filter(x=>x!==o&&!x.fixed&&at(x).distanceTo(c)<4.5).map(x=>({x,p:at(x)}));r.moved=0;
      if(o.type==='jumper'){ // трамплин испытывает тем, что лежит рядом
        r.probe=nearest(objects.filter(x=>free(x)&&['ball','crate'].includes(x.type)&&x.mass<=120&&at(x).distanceTo(c)<7));
        if(r.probe){r.phase='drop';r.wait=0;r.top=0;say('Уроню на него '+(r.probe.type==='ball'?'шар':'ящик')+' и посмотрю.');return out}
      }else if(['conveyor','teleport'].includes(o.type)){ // проверяет грузом: кладёт рядом лежащий ящик
        r.probe=nearest(objects.filter(x=>free(x)&&['crate','barrel','ball','wheel'].includes(x.type)&&x.mass<=120&&at(x).distanceTo(c)<8));
        if(o.active===false)toggle(o,true);
        if(r.probe){r.phase='load';r.wait=0;say('Положу сюда '+({ball:'шар',barrel:'бочку',wheel:'колесо'}[r.probe.type]||'ящик')+'. Что будет?');return out}
      }else if(o.type==='printer'){
        if(!tech?.print(o,pick(['crate','pillar','ball']),'robot'))return finish(o.job?'На лотке уже есть заказ. Не трогаю.':'Осмотрел принтер без пробной печати.');
        o.active=true;o.made=null;
      }
      else if(['solar','battery','charger'].includes(o.type)){}
      else if(['lamp','drone'].includes(o.type))toggle(o,true);
      else if(startsOn[o.type]!==undefined||o.type==='fan')toggle(o,!r.was||o.type==='fan');
      sound?.('latch',c);flash?.(c,0x4bf9e7,.25);r.phase='see';r.wait=0;
    }
    if(r.phase==='act')return out;
    if(r.phase==='drop'){
      const x=r.probe;if(!free(x)){r.phase='see';r.wait=0;return out}
      eyes.expectImpact(x,8);
      const over=c.clone().setY(2.5),q0=at(x),goal=flat(q0.clone().sub(c)).length()>.15&&q0.y<2.3?q0.clone().setY(2.5):over;
      if(goal===over||q0.y>2.3){if(tractor(x,over,new Q(),dt,gravity())){x.body.setLinvel(new V(),true);r.phase='bounce';r.wait=0}}
      else tractor(x,goal,new Q(),dt,gravity());
      if(r.wait>7){r.phase='see';r.wait=0}
      return out;
    }
    if(r.phase==='load'){
      const x=r.probe;if(!objects.includes(x)||!r.set&&!free(x)){r.phase='see';r.wait=0;return out}
      eyes.expectImpact(x,8);out.attention.point=at(x);
      if(!r.set){
        const p0=at(x),aim=c.clone().add(o.type==='conveyor'?new V(-.7*Math.sign(o.rpm||1),0,0).applyQuaternion(q(o.body.rotation())):new V()),over=flat(p0.clone().sub(aim)).length()<.12,low=aim.clone().setY(c.y+size(o)[1]*.5+(x.type==='wheel'?.52:size(x)[1]*.5)+.03);
        const goal=over||r.over?low:p0.y<1.5?p0.clone().setY(1.7):aim.clone().setY(1.7);if(over)r.over=true;
        if(tractor(x,goal,x.type==='wheel'?q(x.body.rotation()):new Q(),dt,gravity())&&r.over&&at(x).distanceTo(low)<.09||r.wait>9){r.set=at(x);x.body.setLinvel(new V(),true);r.wait=0}
        return out;
      }
      r.moved=Math.max(r.moved,flat(at(x).sub(r.set)).length());
      if(r.wait>3.4)r.phase='know';
      return out;
    }
    if(r.phase==='bounce'){
      if(r.wait>.75)r.top=Math.max(r.top,at(r.probe).y-c.y);
      out.attention.point=at(r.probe);out.attention.work=0;
      if(r.wait>2.2){r.moved=r.top;r.phase='know'}
      return out;
    }
    if(r.phase==='see'){
      for(const {x,p:from} of r.near)if(objects.includes(x))r.moved=Math.max(r.moved,at(x).distanceTo(from));
      if(r.wait>(o.type==='printer'?4.6:2.4)){if(!['jumper','button','lamp','printer','conveyor','teleport','drone','solar','battery','charger'].includes(o.type))toggle(o,r.was);r.phase='know'}
      return out;
    }
    know.add(o.type);
    return finish(lessons[o.type]?.(r.moved||0,o)||'Понял, как это работает.',true,'news');
  }
  // Что попадётся под горячую руку: сначала башни и ближнее, в ярости и собственная стройка.
  function prey(last){
    const p=here(),wild=run?.mood?.()>.8;
    return objects.filter(o=>o!==last&&!o.fixed&&o.type!=='deck'&&o.type!=='base'&&!reserved(o)&&(wild||!o.dream)&&o.mass<=320&&Math.hypot(at(o).x,at(o).z)>3.3)
      .map(o=>({o,s:flat(at(o).sub(p)).length()-at(o).y*2.2-(o.dream?1.5:0)+Math.random()*2.5})).sort((a,b)=>a.s-b.s)[0]?.o;
  }
  // Ярость: пинает, швыряет в стену, топает и ломает, пока злость не спадёт.
  function rage(r,p,dt,out){
    out.status=games.rage;const left=r.mood?.()??0;
    if(r.phase==='go'&&(left<.42||r.acts>=12||r.time>60)&&r.acts>1)return finish(r.hitDream?pick(['Ой. Это же я сам строил... Придётся чинить.','Погорячился. Своё-то зачем ломал?']):pick(['Всё. Выдохнул.','Фух. Полегчало.','Ладно. Проехали.']),true,'vent');
    const o=r.o;
    if(r.stomp||!objects.includes(o)||reserved(o)){ // нечего крушить: топает и грозит кулаком
      if(!r.stomp){r.o=prey(null);if(r.o){r.phase='go';r.wait=0;return out}r.stomp=true;r.wait=0}
      out.turn=robot.yaw+Math.sin(r.wait*3)*.5;out.attention={point:p.clone().add(new V(Math.sin(robot.yaw)*2,.9,Math.cos(robot.yaw)*2)),work:.5+.5*Math.sin(r.wait*13),nod:.25*Math.sin(r.wait*11)};
      if(r.wait>1.6){feel('vent');r.acts++;r.wait=0;r.o=prey(null);r.stomp=!r.o;r.phase='go';if(r.stomp)r.o=robot}
      return out;
    }
    const c=at(o),d=flat(c.clone().sub(p)),range=d.length();
    out.turn=Math.atan2(d.x,d.z);out.attention={point:c.clone(),work:r.phase==='go'?.25+.25*Math.sin(r.time*14):1,nod:.12*Math.sin(r.time*12)};
    if(r.phase==='go'){
      r.way??=o.mass<=70&&c.y<1&&Math.random()<.45?'throw':'kick';
      if(range>1.35+wide(o)*.5&&r.wait<5){ // идёт напролом, без обходов
        if(r.wait>1.6&&walk)walk(c,1.3+wide(o)*.5,dt,null,o);
        else out.move.copy(d).normalize().multiplyScalar(1.15);
        return out;
      }
      r.phase=r.way;r.wait=0;eyes.expectImpact(o,8);eyes.quietFor(2);return out;
    }
    const again=()=>{
      feel('vent');r.acts++;if(o.dream){r.hitDream++;}
      if(r.acts%2)say(pick(['Вот тебе!','Н-на!','Получай!','Кто тут ещё?','Не стой на пути!','Достали!']));
      r.o=prey(o)||o;r.way=null;r.phase='go';r.wait=0;
    };
    if(r.phase==='kick'){
      if(r.wait<.16)return out;
      const dir=d.lengthSq()>.01?d.normalize():new V(Math.sin(robot.yaw),0,Math.cos(robot.yaw));dir.y=.28;
      // Своё рвёт с корнем: крепления этого не выдерживают.
      if(attached(o).length&&o.dream)for(const l of attached(o).slice())detach(l);
      o.body.applyImpulse(dir.normalize().multiplyScalar(o.body.mass()*Math.min(8,Math.sqrt(7600/o.mass))),true);
      o.body.applyTorqueImpulse(new V(Math.random()-.5,Math.random()-.5,Math.random()-.5).multiplyScalar(o.body.mass()*.7),true);
      sound?.('pulse',c);flash?.(c,0xff3a22,.3);again();return out;
    }
    // Поднять над головой и швырнуть подальше.
    if(attached(o).length){r.phase='kick';r.wait=0;return out}
    const above=p.clone().add(new V(Math.sin(robot.yaw)*1.25,1.15,Math.cos(robot.yaw)*1.25));
    if(!tractor(o,above,q(o.body.rotation()),dt,gravity())&&r.wait<1.1)return out;
    const a=robot.yaw+(Math.random()-.5)*.8,v0=8+Math.random()*3;
    o.body.setLinvel(new V(Math.sin(a)*v0,3.2,Math.cos(a)*v0),true);
    o.body.setAngvel(new V(Math.random()*8-4,Math.random()*8-4,Math.random()*8-4),true);
    sound?.('pulse',c);again();return out;
  }
  // Зайти за мяч, разбежаться и ударить в сторону цели.
  function football(r,o,c,p,dt,out,face){
    const line=flat(r.goal.clone().sub(c));
    if(!free(o))return finish('Мяч заняли. Ничья.');
    // Сторож: три секунды без движения - значит, застрял. Сначала вытащить мяч, потом закончить игру.
    if(!r.last||p.distanceTo(r.last)>.3||r.phase==='watch'||r.pull){r.last=p.clone();r.idle=0}
    else if((r.idle=(r.idle||0)+dt)>3){r.idle=0;if(r.stuck=(r.stuck||0)+1,r.stuck>3)return finish('Место неудобное. Доиграю потом.');r.fetch=true;r.phase='go';r.far=true}
    if(r.phase==='watch'){
      face(c,0);out.status='Смотрю на мяч';
      r.best=Math.min(r.best,flat(r.goal.clone().sub(c)).length());
      if(r.wait>1.8){
        const hit=r.best<1.7;if(hit){r.goals++;feel('goal')}
        say(hit?['Гол! Трибуны ревут.','Есть! Записываю себе очко.','Точно в цель!']:['Мимо. Ветер, наверное.','Почти. Ещё разок.','Рикошет не считается.']);
        if(r.kicks>=4)return finish('Итог: '+r.goals+' из '+r.kicks+'. '+(r.goals>1?'Зовите в сборную.':'Тренировка нужна.'),true,r.goals>1?'eureka':'done');
        r.goal=mark(o)||r.goal;r.phase='go';r.wait=0;r.around=0;r.turnBack=false;
      }
      return out;
    }
    const edge=Math.max(Math.abs(c.x),Math.abs(c.z))>10.9||Math.hypot(c.x,c.z)<4.2;
    if((line.length()<3.2||edge||r.fetch||r.pull)&&r.phase==='go'){ // мяч у стены: подтянуть обратно магнитом
      out.status='Достаю мяч';face(c,1);eyes.expectImpact(o,4);
      if(p.distanceTo(c)>3.6&&!r.pull&&!(r.far&&p.distanceTo(c)<9)){walk(c,3.2,dt,null,o);if(r.wait>16)return finish('Мяч укатился слишком далеко. Перерыв.');return out}
      r.far=false;
      if(!r.pull){r.pull=true;r.wait=0;catchBall(o)}
      // Самое просторное место рядом с роботом. Мяч летит туда по верху, чтобы ни за что не зацепиться.
      if(!r.spot){
        let top=-Infinity;
        for(let k=0;k<16;k++)for(const q0 of [2,3.2]){
          const g=p.clone().add(new V(Math.sin(k*Math.PI/8)*q0,0,Math.cos(k*Math.PI/8)*q0)).setY(.4),rim=Math.hypot(g.x,g.z);
          if(Math.max(Math.abs(g.x),Math.abs(g.z))>9.6||rim<5.2)continue;
          const gap=Math.min(3,...objects.filter(x=>x!==o&&x.type!=='base'&&x.type!=='deck').map(x=>flat(at(x).sub(g)).length()-wide(x)));
          if(gap>top){top=gap;r.spot=g}
        }
        r.spot??=p.clone().multiplyScalar(.7).setY(.4);
      }
      const near=flat(c.clone().sub(r.spot)).length()<.35,back=r.spot.clone().setY(near?.4:2.4);if(!near&&c.y<1.9)back.copy(c).setY(2.4);
      const d=back.clone().sub(c);o.body.setNextKinematicTranslation(c.clone().add(d.clone().clampLength(0,dt*4.6)));
      if(near&&d.length()<.05||r.wait>7){r.spot=null;freeBall(o);o.body.setLinvel(new V(),true);
        r.goal=mark(o)||r.goal;r.wait=0;r.pull=r.fetch=false;r.phase='set'}
      return out;
    }
    const dir=line.normalize(),off=flat(p.clone().sub(c)),range=off.length()||.01;
    if(r.phase==='go'||r.phase==='set'){
      out.status='Обхожу мяч';r.around=(r.around||0)+dt;
      // Мяч ещё катится: идёт за ним, а не ждёт.
      if(range>3.2){r.around=0;walk(c.clone().addScaledVector(v(o.body.linvel()).setY(0),.6),2.6,dt,null,o);return out}
      if(v(o.body.linvel()).length()>1.4){face(c);r.around=0;return out}
      // Идёт вокруг мяча по дуге к точке напротив цели. Дорогу выбирает короткую и свободную.
      const now=Math.atan2(off.x,off.z),want=Math.atan2(-dir.x,-dir.z),delta=Math.atan2(Math.sin(want-now),Math.cos(want-now));
      if(Math.abs(delta)<.3&&range<1.5&&range>.85){r.phase='run';r.wait=r.around=0;return out}
      const spot=a=>c.clone().add(new V(Math.sin(a)*1.2,0,Math.cos(a)*1.2)).setY(0);
      const open=a=>{const g=spot(a);return Math.max(Math.abs(g.x),Math.abs(g.z))<12.7&&(Math.hypot(g.x,g.z)>3.5)&&!objects.some(x=>x!==o&&x.type!=='base'&&x.type!=='deck'&&at(x).y<2.2&&flat(at(x).sub(g)).length()<.42+wide(x))};
      const side=r.turnBack?-Math.sign(delta)||1:Math.sign(delta)||1,step=now+side*Math.min(.75,Math.abs(delta)||.1);
      if(!open(step)&&!r.turnBack)r.turnBack=true;
      else if(!open(step)||r.around>7){ // не обойти ни с одной стороны: бить туда, куда можно, или вытащить мяч
        r.turnBack=false;r.around=0;
        const away=off.clone().negate().normalize(),ahead=c.clone().addScaledVector(away,4);
        if(range<2.2&&Math.max(Math.abs(ahead.x),Math.abs(ahead.z))<11.6&&Math.hypot(ahead.x,ahead.z)>4){r.goal=c.clone().addScaledVector(away,7).setY(0);r.phase='run';r.wait=0}
        else r.fetch=true;
        return out;
      }
      const g=flat(spot(step).sub(p));
      out.move.copy(g).normalize().multiplyScalar(Math.min(.62,.2+g.length()*.6));
      out.turn=Math.atan2(-off.x,-off.z);out.attention={point:c.clone(),work:0};
      return out;
    }
    face(r.goal.clone().setY(.5));out.status='Удар!';
    if(Math.cos(out.turn-robot.yaw)<.85&&r.wait<1.6)return out;
    out.move.copy(flat(c.clone().sub(p))).normalize().multiplyScalar(.75);
    if(flat(c.clone().sub(p)).length()<.82||r.wait>2.4){
      const speed=Math.min(9,4.6+flat(r.goal.clone().sub(c)).length()*.42),k=dir.clone().applyAxisAngle(up,(Math.random()-.5)*.14);
      o.body.setAngvel(new V(),true);
      o.body.applyImpulse(new V(k.x*speed,1.1+Math.random(),k.z*speed).multiplyScalar(o.body.mass()),true);
      eyes.expectImpact(o,6);sound?.('pulse',c);r.kicks++;r.phase='watch';r.wait=0;r.best=99;out.move.set(0,0,0);
    }
    return out;
  }
  const drop=()=>{if(run?.pull)freeBall(run.o);run=null};
  return {need,begin,tick,gust,cancel:drop,reset(){run=null;rested.clear()},
    get active(){return run?.id},get run(){return run},owns:o=>run?.o===o||run?.probe===o};
}
