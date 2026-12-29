import {V,v,parts} from './physics.js';
import {survey} from './navigation.js';

// Настроение - шесть чисел от 0 до 1. События их меняют, время возвращает к покою.
const at=o=>v(o.body.translation());
const flat=p=>p.setY(0);
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const keys=['joy','anger','fear','bored','curious','proud'];
const events={          // радость, злость, страх, скука, любопытство, гордость, отношение к игроку, причина
  push:   [-.25,.34,.18,-.6, 0,  -.15,-.05,'ты меня толкнул'],
  blow:   [-.25,.36,.24,-.6, 0,  -.1, -.02,'меня ударило деталью'],
  tumble: [-.1, .12,.08,-.3, 0,  -.1, 0,   'я упал'],
  hit:    [-.1, .06,.2, -.2, 0,  -.05,0,   'в меня что-то летело'],
  grab:   [-.1, .2, .12,-.4, 0,  -.05,-.03,'меня схватили'],
  drag:   [-.05,.13,.07,-.2, 0,  0,   -.02,'меня таскают'],
  caged:  [-.15,.22,.15,-.4, .1, -.1, -.05,'меня заперли'],
  ruined: [-.4, .42,0,  -.4, 0,  -.3, -.06,'сломали мою постройку'],
  free:   [.45,-.3,-.3, -.3, 0,  .3,  0,   'я выбрался'],
  done:   [.22,-.15,-.1,-.45,0,  .12, 0,   'дело сделано'],
  step:   [.05,-.02,-.03,0,  0,  .04, 0,   ''],
  dream:  [.9, -.7, -.5,-1,  0,  1,   .05, 'достроил ещё одну главу базы'],
  launch: [.7, -.4, -.2,-1,  .2, .7,  0,   'моя ракета взлетела'],
  rest:   [.3, -.45,-.6,-.1, 0,  .1,  0,   'отдохнул дома'],
  fail:   [-.12,.14,0,  -.05,.05,-.2, 0,   'не получилось'],
  news:   [.12, 0,  0,  -.4, .4, 0,   .02, 'появилось что-то новое'],
  help:   [.35,-.25,-.2,-.2, 0,  0,   .14, 'ты мне помог'],
  idea:   [.22,-.1, -.05,-.5,.15,.15, 0,   'придумал решение'],
  eureka: [.6, -.4, -.25,-.6,.1, .75, .02, 'моё изобретение заработало'],
  ride:   [.28,-.15,-.1, -.35,0, .12, 0,   'прокатился'],
  goal:   [.24,-.1, 0,  -.25,0,  .22, 0,   'забил гол'],
  vent:   [0,  -.075,-.05,-.3,0, 0,   0,   ''],
  praise: [.45,-.35,-.25,-.1,0,  .3,  .08, 'ты меня похвалил'],
  react:  [0,  -.03,-.05,-.12,-.05,-.03,0]
};
// Сколько секунд чувство остывает втрое. Злость держится дольше всего.
const cool={joy:50,anger:70,fear:45,curious:28,proud:60};
export const moodNames={joy:'Радость',anger:'Злость',fear:'Страх',bored:'Скука',curious:'Интерес',proud:'Гордость'};
// Слово зависит от силы чувства.
const names={joy:['доволен','счастлив'],anger:['раздражён','злится','в ярости'],fear:['насторожен','напуган'],bored:['скучает','умирает от скуки'],curious:['любопытен','заинтригован'],proud:['горд собой','сияет от гордости']};
// Как настроение видно и на что оно влияет: цвет глаз, походка, посадка головы, темп работы.
const looks={calm:[0x5dfff8,1,0,1],joy:[0x8dff7a,1.18,-.05,1.35],anger:[0xff3a22,1.3,.06,1.15],fear:[0xc79bff,.8,.04,.75],bored:[0x5f9dd8,.78,.14,.7],curious:[0xffe36b,1.05,-.02,1],proud:[0xffb347,.96,-.11,1.15]};
export const effects={calm:'Работает в обычном темпе.',joy:'Сосредоточен: ходит и строит быстрее.',anger:'Ходит резко и огрызается. Ещё немного, и начнёт крушить.',rage:'Крушит, швыряет и пинает всё подряд. Поручения не слушает.',
  fear:'Работает медленно, держится подальше, ищет, где спрятаться.',bored:'Работает вполсилы и отвлекается на игры.',curious:'Тянется ко всему новому.',proud:'Хвастается и берётся за трудное.'};
const shifts={
  joy:['Настроение что надо:','Мне хорошо:'],anger:['Я начинаю закипать:','Так, я злюсь:'],fear:['Мне не по себе:','Осторожность прежде всего:'],
  bored:['Скучно. Нужен перерыв.','Тишина. Пойду развеюсь.'],curious:['Интересно:','Любопытство проснулось:'],proud:['Собой доволен:','Минута гордости:']};
// Характер у каждого робота свой. Он складывается при первом запуске и медленно меняется от опыта.
export const traitNames={playful:'игривый',neat:'аккуратный',bold:'смелый',inventive:'изобретательный'};
const KEY='kinetica_character_v1';
function character(storage,random){
  const fresh=()=>({bond:.5,traits:Object.fromEntries(Object.keys(traitNames).map(k=>[k,Math.round((.3+random()*.5)*100)/100]))});
  let data,empty=false;
  try{
    const raw=storage?.getItem(KEY);
    empty=raw==null;
    const d=JSON.parse(raw||'null');
    if(d&&Number.isFinite(d.bond)&&Object.keys(traitNames).every(k=>Number.isFinite(d.traits?.[k])))data={bond:clamp(d.bond),traits:d.traits};
  }catch{}
  data??=fresh();
  // Save a new character once, even if the player never starts the AI.
  // Never replace an unreadable profile just because the page was opened.
  function save(){try{storage?.setItem(KEY,JSON.stringify(data))}catch{}}
  if(empty)save();
  return {data,save,
    word(){return Object.entries(data.traits).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k])=>traitNames[k]).join(' и ')}};
}

// Карточки реакций. need возвращает очки (0 - не подходит), act - шаги по времени.
// Шаг: t секунды, face куда смотреть, nod кивок, shake «нет», arm рука, hop прыжок, walk ход, spin поворот.
const cards={
  wind:{rest:50,need:c=>c.wind>2.5?62+c.wind*2:0,lines:['Сквозняк! Кто открыл ангар?','Ветер. Держу антенны.','Сдувает. Встану боком.'],
    act:[{t:1.2,face:'wind',arm:1},{t:1.1,face:'side',nod:.1},{t:.5,face:'wind'}]},
  floaty:{rest:40,need:c=>c.gravity>.5&&c.gravity<5?80:0,lines:['Я лёгкий! Смотри, почти парю!','Гравитацию убавили. Ступаю осторожно.'],
    act:[{t:1,arm:1},{t:1.4,spin:2},{t:1.4,face:'viewer',wave:1}]},
  heavy:{rest:60,need:c=>c.gravity>14?76:0,lines:['Тяжело. Будто ящик на плечах.','Кто прибавил тяжести? Колени против.'],
    act:[{t:1.4,nod:.22,slow:1},{t:1,face:'viewer',shake:.3}]},
  noisy:{rest:35,need:c=>c.noise>=4?50+c.noise*4+c.fear*20:0,lines:['Потише, пожалуйста. У меня микрофоны.','Грохот как на складе металлолома.','Столько шума, а толку? Проверю сам.'],
    act:[{t:.9,face:'sound'},{t:1.2,shake:.4},{t:.8,face:'viewer'}]},
  crowd:{rest:45,need:c=>c.near>=5&&!c.high?48+c.near*3:0,lines:['Тесно. Отойду туда, где просторно.','Вокруг одни углы. Меняю место.'],
    act:[{t:.8,face:'left'},{t:.8,face:'right',shake:.2},{t:2.4,walk:'space'}]},
  empty:{rest:55,need:c=>c.loose===0?58:0,lines:['Пусто. Принеси что-нибудь, а?','Чистый пол. Скучно, зато безопасно.'],
    act:[{t:.8,face:'left'},{t:.8,face:'right'},{t:1.4,face:'viewer',arm:1}]},
  tower:{rest:70,need:c=>c.tall?66+c.joy*15:0,thing:c=>c.tall,lines:['Вот это высота! Ты сам строил?','Башня выше меня. Уважаю.','Красиво стоит. Дышать буду в сторону.'],
    act:[{t:1.2,face:'thing',high:1},{t:.8,face:'thing',nod:.16},{t:.8,face:'viewer',nod:.12}]},
  wobble:{rest:25,need:c=>c.wobble?92:0,thing:c=>c.wobble,lines:['Она качается! Отхожу.','Сейчас упадёт. Предупреждаю официально.'],
    act:[{t:1.5,face:'thing',walk:'away'},{t:1,face:'thing',arm:1}]},
  spinning:{rest:60,need:c=>c.spin?60:0,thing:c=>c.spin,lines:['Крутится! Мог бы смотреть часами.','Обороты ровные. Приятный звук.','Вращается. Пальцы туда не сую.'],
    act:[{t:2.2,face:'thing',nod:.13},{t:.7,face:'viewer',nod:.1}]},
  sulk:{rest:16,need:c=>c.anger>.28?58+c.anger*45:0,lines:['Я всё запомнил. Каждую вмятину.','Так. Мы с тобой поговорим.','Это было невежливо.'],
    act:[{t:1.1,face:'viewer',shake:.45},{t:.9,face:'viewer',arm:1},{t:1.6,face:'back'}]},
  scared:{rest:18,need:c=>c.fear>.32?56+c.fear*45:0,lines:['Мне тут не нравится. Отойду подальше.','Осторожно. Что-то летает.'],
    act:[{t:.8,face:'left'},{t:.8,face:'right'},{t:2.2,walk:'space'}]},
  dance:{rest:55,need:c=>c.joy>.6&&c.near<3?52+c.joy*40:0,lines:['Есть повод подвигаться!','Настроение отличное. Танцую!','Победный круг на месте.'],
    act:[{t:.5,nod:.16},{t:1.35,spin:4.6},{t:1.35,spin:-4.6},{t:1.6,hop:1}]},
  hello:{rest:75,need:c=>c.viewer<5.5?54:0,lines:['Привет! Вижу тебя.','Смотришь? Тогда покажу класс.','О, ты рядом. Хорошо.'],
    act:[{t:.7,face:'viewer'},{t:1.6,face:'viewer',wave:1},{t:.5,face:'viewer',nod:.15}]},
  stretch:{rest:40,need:c=>c.bored>.45?40+c.bored*30:0,lines:['Разомну шарниры.','Тихо. Слышно, как масло течёт.','Проверка приводов. Все на месте.'],
    act:[{t:.8,face:'left',arm:1},{t:.8,face:'right'},{t:1.6,hop:1},{t:.6,nod:.14}]},
  breeze:{rest:35,need:c=>c.gust&&c.joy>.35?70:0,thing:c=>c.gust,lines:['Ветер в антеннах! Хорошо.','Освежает. Можно посильнее.'],
    act:[{t:1.4,face:'thing',arm:1},{t:1,spin:2},{t:.8,face:'thing',nod:.1}]},
  pulled:{rest:40,need:c=>c.magnet?64+c.fear*20:0,thing:c=>c.magnet,lines:['Меня тянет к этой штуке. Буквально.','Магнит. Держу болты при себе.'],
    act:[{t:.9,face:'thing',tilt:.2},{t:1.6,face:'thing',walk:'away'}]},
  boast:{rest:60,need:c=>c.treasure&&c.proud>.45?58+c.proud*40:0,thing:c=>c.treasure,lines:['Видишь? Это я сам придумал.','Моя работа. Чертежей не было.','Смотри, какая красота. И ведь работает!'],
    act:[{t:1.2,face:'thing',arm:1},{t:1,face:'viewer',nod:.14},{t:1,face:'thing',high:1}]},
  lonely:{rest:90,need:c=>c.viewer>17&&c.bored>.25?50+c.bond*22:0,lines:['Ты где? Я тут такое умею.','Эй, камера! Я здесь.'],
    act:[{t:.9,face:'viewer'},{t:1.5,face:'viewer',wave:1}]},
  grudge:{rest:30,need:c=>c.culprit&&c.anger>.25?60+c.anger*30:0,thing:c=>c.culprit,lines:['Вот он, обидчик. Я тебя запомнил.','Это ты меня ударил. Не отворачивайся.'],
    act:[{t:1.3,face:'thing',shake:.25},{t:.9,face:'thing',arm:1},{t:.7,face:'viewer',nod:.12}]},
  friend:{rest:110,need:c=>c.bond>.68&&c.viewer<8?56+c.joy*20:0,lines:['С тобой интересно. Правда.','Хорошо, что ты здесь.','Если что-то надо построить, я готов.'],
    act:[{t:.8,face:'viewer'},{t:.9,face:'viewer',nod:.24,slow:1},{t:1.2,face:'viewer',wave:1}]},
  wary:{rest:45,need:c=>c.bond<.3&&c.viewer<6?64:0,lines:['Близко не надо. Я помню, как меня хватали.','Держим дистанцию.'],
    act:[{t:.9,face:'viewer',shake:.2},{t:1.8,walk:'space'}]},
  marvel:{rest:30,need:c=>c.device&&c.curious>.2?54+c.curious*36:0,thing:c=>c.device,lines:['Работает! А если наоборот?','Интересно, что у него внутри.','Запоминаю, как это двигается.'],
    act:[{t:1.4,face:'thing',tilt:.18},{t:1.1,face:'thing',tilt:-.18},{t:.6,face:'thing',nod:.12}]},
  tired:{rest:120,need:c=>c.busy>150?62:0,lines:['Перерыв. Гидравлике тоже нужен отдых.','Уф. Поработал на славу.'],
    act:[{t:1.6,nod:.3,slow:1},{t:1.2,face:'left',arm:1},{t:1.2,face:'right'}]},
  ponder:{rest:45,need:c=>c.bored>.3?38+c.bored*24:0,lines:['Думаю, что бы такое построить.','Есть одна мысль. Точнее, половина.','Если ящик квадратный, почему он катится?'],
    act:[{t:1.8,tilt:.16},{t:.9,face:'viewer',tilt:-.12},{t:.5,nod:.18}]}
};
export const reactions=Object.keys(cards);

export function createMood({robot,objects,eyes,gravity,wind=()=>0,viewer=()=>null,links=[],random=Math.random,storage,around=()=>({})}){
  const calm={joy:.2,anger:0,fear:0,bored:0,curious:.15,proud:0},mood={...calm,bored:.1};
  const self=character(storage,random);
  const good={},bad={},any={}; // причины отдельно для хорошего и плохого
  const why=k=>k==='joy'||k==='proud'?good.text:k==='anger'||k==='fear'?bad.text:cause;
  let main='calm',since=0,cause='',said=0,note='',work=0;const diary=[];
  const last=new Map(),lines=new Map(),noises=[];
  let time=0,next=6,play=null,heard=null,facts=null,checked=-9,busyAt=0;
  // force - сила удара: от лёгкого толчка до полного замаха.
  function feel(event,force=1){
    const e=events[event];if(!e)return;
    // Смелый меньше боится, игривый сильнее радуется.
    const t=self.data.traits,scale={fear:1.4-.8*t.bold,anger:.85+.35*t.bold,joy:.8+.4*t.playful,proud:.8+.4*t.inventive};
    keys.forEach((k,i)=>{mood[k]=clamp(mood[k]+e[i]*force*(e[i]>0?scale[k]??1:1))});
    const bond=clamp(self.data.bond+e[6]);
    if(bond!==self.data.bond){self.data.bond=bond;self.save()}
    if(e[7]){cause=e[7];const sign=e[0]>0||e[5]>.1?1:e[1]>0||e[2]>0?-1:0;(sign>0?good:sign<0?bad:any).text=e[7];if(diary[0]?.text===cause&&time-diary[0].time<40){diary[0].n++;diary[0].time=time}else diary.unshift({text:cause,time,n:1,sign});diary.length=Math.min(6,diary.length)}
  }
  // Удачное занятие понемногу меняет характер.
  function grow(trait){
    const t=self.data.traits;
    if(Object.hasOwn(t,trait)&&t[trait]<1){t[trait]=clamp(t[trait]+.015,.15,1);self.save()}
  }
  function reset(){
    Object.assign(mood,calm);main='calm';since=said=work=0;note=cause='';delete good.text;delete bad.text;diary.length=0;last.clear();lines.clear();noises.length=0;time=0;next=6;play=heard=facts=null;checked=-9;
  }
  // Что сейчас вокруг. Дорогие проверки раз в полсекунды.
  function sense(){
    const here=at(robot),eye=viewer(),c={...mood,gravity:gravity(),wind:Math.abs(wind()),near:0,loose:0,high:robot.feet().y>.4,noise:noises.length};
    c.viewer=eye?eye.distanceTo(here):12;c.bond=self.data.bond;c.busy=work;Object.assign(c,around());
    for(const o of objects){
      if(o.type==='deck'||o.type==='base')continue;
      const p=at(o),d=flat(p.clone().sub(here)).length();
      if(d<2.3&&p.y<2.4)c.near++;
      if(!o.fixed)c.loose++;
      if(!eyes.inView.has(o)||o.fixed)continue;
      const speed=v(o.body.linvel()).length(),turn=v(o.body.angvel()).length();
      const hung=links.some(l=>l.end&&(l.a===o||l.b===o));
      if(p.y>2&&!hung&&!o.dream&&o.type!=='drone'&&!o.inventing){
        if(speed>.12&&speed<1.6&&d<4.5)c.wobble=o;
        else if(speed<.1&&(!c.tall||p.y>at(c.tall).y))c.tall=o;
      }
      if(turn>2.5&&speed<1.5&&o.type==='wheel')c.spin=o;
      if(o.active&&(o.type==='fan'||o.type==='piston'||o.type==='magnet')&&d<6)c.device=o;
      if(o.type==='magnet'&&o.active&&d<3)c.magnet=o;
    }
    return c;
  }
  // Раз в кадр: настроение остывает, шум забывается.
  function update(dt,working){
    time+=dt;
    for(const k in mood)if(k!=='bored')mood[k]+=(calm[k]-mood[k])*(1-Math.exp(-dt/cool[k]));
    work=working?work+dt:Math.max(0,work-dt*1.5);
    // Смена главного чувства. Робот называет причину, но не чаще раза в 25 секунд.
    const now=ruling();
    if(now!==main){since+=dt;if(since>1){
      if(now!=='calm'&&time-said>25){const l=shifts[now];note=now==='bored'?l[Math.floor(random()*l.length)]:why(now)?l[Math.floor(random()*l.length)]+' '+why(now)+'.':'';said=time}
      main=now;since=0}
    }else since=0;
    // Интересное дело разгоняет скуку, а долгая однообразная работа её копит.
    mood.bored=clamp(mood.bored+(working==='work'?dt/170:working?-dt/45:dt/55));
    if(mood.anger>.5)mood.joy=Math.min(mood.joy,1.1-mood.anger);
    if(eyes.heard&&eyes.heard!==heard){heard=eyes.heard;noises.push({time,at:heard.location})}
    while(noises.length&&time-noises[0].time>10)noises.shift();
  }
  // Выбирает случайно, но чаще то, что лучше подходит. Одно и то же подряд не повторяет.
  function choose(urgent=false){
    if(play||time<checked+.5)return;
    checked=time;facts=sense();
    if(!urgent&&time<next&&!facts.wobble)return;
    const rows=Object.entries(cards).filter(([id,c])=>time-(last.get(id)??-999)>c.rest)
      .map(([id,c])=>({id,score:c.need(facts)})).filter(r=>r.score>=(urgent?70:45)).sort((a,b)=>b.score-a.score).slice(0,4);
    if(!rows.length)return;
    const top=rows[0].score,weights=rows.map(r=>Math.exp((r.score-top)/11));
    let pick=random()*weights.reduce((a,b)=>a+b,0),i=0;
    while(i<rows.length-1&&(pick-=weights[i])>0)i++;
    const {id}=rows[i],card=cards[id];
    play={id,step:0,t:0,yaw:robot.yaw,thing:card.thing?.(facts),from:at(robot)};
    last.set(id,time);next=time+9+random()*11;feel('react');
    const n=(lines.get(id)??Math.floor(random()*card.lines.length))+1;lines.set(id,n);
    return card.lines[n%card.lines.length];
  }
  function space(away){
    const here=at(robot),map=survey(objects,here);let best,top=-Infinity;
    for(let k=0;k<12;k++){
      const dir=new V(Math.sin(k*Math.PI/6),0,Math.cos(k*Math.PI/6));
      let r=0;while(r<3&&map.clear(here,here.clone().addScaledVector(dir,r+.5)))r+=.5;
      const score=r+(away?-1.6*dir.dot(flat(at(away).sub(here)).normalize()):0);
      if(r>=.5&&score>top){top=score;best=dir}
    }
    return best;
  }
  function tick(dt){
    const p=play,step=cards[p.id].act[p.step],here=at(robot);
    const out={move:new V(),turn:p.yaw,attention:null,id:p.id};
    p.t+=dt;
    const eye=viewer(),dir=d=>Math.atan2(d.x,d.z);
    if(p.thing&&!objects.includes(p.thing))p.thing=null;
    const target={viewer:eye,thing:p.thing&&at(p.thing),sound:noises.at(-1)?.at}[step.face];
    let yaw=p.yaw,point;
    if(target){yaw=dir(target.clone().sub(here));point=target.clone();if(step.high)point.y+=.4}
    else if(step.face==='left')yaw=p.yaw+.9;
    else if(step.face==='right')yaw=p.yaw-.9;
    else if(step.face==='back')yaw=p.yaw+2.7;
    else if(step.face==='wind')yaw=wind()>0?-Math.PI/2:Math.PI/2;
    else if(step.face==='side')yaw=0;
    if(step.spin)yaw=robot.yaw+Math.sign(step.spin)*.6;
    out.turn=step.hop?robot.yaw:yaw;
    const wave=Math.sin(p.t*9);
    point??=here.clone().add(new V(3*Math.sin(yaw),.6,3*Math.cos(yaw)));
    if(step.shake)point=here.clone().add(new V(3*Math.sin(yaw+step.shake*wave),.6,3*Math.cos(yaw+step.shake*wave)));
    out.attention={point,work:step.arm?1:step.wave?.45+.45*wave:0,nod:step.nod?step.nod*Math.sin(p.t*(step.slow?3:8)):0,
      listen:step.tilt||0};
    if(step.walk){
      p.dir??=space(step.walk==='away'?p.thing:null)||new V();
      if(p.dir.lengthSq()&&survey(objects,here).clear(here,here.clone().addScaledVector(p.dir,.6))){
        out.move.copy(p.dir).multiplyScalar(.6);
        if(step.walk!=='away')out.turn=dir(p.dir);
      }
    }
    // Прыгает, только когда уже стоит спокойно.
    if(step.hop&&!p.hopped&&p.t>.5&&robot.balance.speed<.12&&robot.state==='Равновесие')p.hopped=robot.jump(new V(),.55);
    if(p.t>=step.t){
      p.t=0;p.hopped=false;p.dir=null;if(step.spin)p.yaw=robot.yaw;
      if(++p.step>=cards[p.id].act.length)play=null;
    }
    return out;
  }
  function ruling(){
    const [k,n]=Object.entries(mood).sort((a,b)=>b[1]-a[1])[0];
    if(mood.anger>.28&&mood.anger>=n*.8)return 'anger';
    return n>(k==='fear'?.32:.42)?k:'calm';
  }
  const word=()=>{
    const k=ruling(),n=mood[k];if(k==='calm')return 'спокоен';
    return k==='anger'?names.anger[n>.85?2:n>.55?1:0]:names[k][n>.72?1:0];
  };
  const raging=()=>mood.anger>.55;
  return {mood,feel,grow,reset,update,choose,tick,word,sense,traits:self.data.traits,diary,
    restore({bond,traits}){self.data.bond=bond;Object.assign(self.data.traits,traits)},
    get bond(){return self.data.bond},get temper(){return self.word()},get look(){const [color,pace,head,haste]=looks[main==='calm'?ruling():main];return {color,pace,head,haste}},
    get ruling(){return ruling()},get raging(){return raging()},get effect(){return effects[raging()?'rage':ruling()]},
    // Через сколько секунд злость спадёт до раздражения.
    get calmIn(){return mood.anger>.28?Math.round(cool.anger*Math.log(mood.anger/.28)):0},
    tell(){const t=note;note='';return t},cancel(){play=null},wait(s){next=Math.max(next,time+s)},
    get active(){return play?.id}};
}
