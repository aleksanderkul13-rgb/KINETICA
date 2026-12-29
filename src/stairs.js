import R from '@dimforge/rapier3d-compat';
import {V,Q,v,q,availableParts} from './physics.js';
import {survey} from './navigation.js';

const up=new V(0,1,0);
const level=p=>p.clone().setY(0);
const gap=(p,r)=>Math.hypot(p.x-r.x,p.z-r.z);
const yaw=d=>Math.atan2(d.x,d.z);
const isStep=o=>o.fixed&&o.data?.step===true;
const clearance=new R.Cuboid(.255,1.08,.64);

// Привязка к восьми конкретным местам, а не к числу ступеней в ангаре.
// Площадка высотой 90 см. Восемь ступеней и последняя кромка по 10 см.
function layout(dir){
  const turn=new Q().setFromAxisAngle(up,yaw(dir)-Math.PI/2);
  const sites=Array.from({length:8},(_,i)=>dir.clone().multiplyScalar(6.75-.5*i).setY(.05*(i+1)));
  return {dir,turn,sites,entry:dir.clone().multiplyScalar(8.15)};
}
function scan(s,objects){
  const existing=objects.filter(isStep);
  const matches=s.sites.map(p=>existing.find(o=>{
    const at=v(o.body.translation());
    return gap(at,p)<.055&&Math.abs(at.y-p.y)<.035&&q(o.body.rotation()).angleTo(s.turn)<.075;
  }));
  const skip=new Set(matches);
  const other=objects.filter(o=>!skip.has(o)&&o.type!=='deck'&&o.type!=='base'&&o.collider.collisionGroups());
  for(const p of s.sites){
    const c=p.clone().setY(1.09+p.y);
    const block=other.find(o=>o.collider.intersectsShape(clearance,c,s.turn));
    if(block)return {block};
  }
  return {missing:s.sites.filter((p,i)=>!matches[i])};
}
function plan(objects,origin,canBuild){
  const map=survey(objects,origin),radial=level(origin).normalize();
  const candidates=[],propose=dir=>{
    if(candidates.some(s=>s.dir.dot(dir)>.99998))return;
    candidates.push(layout(dir));
  };
  // Готовый пролёт и пролёт для ремонта имеют преимущество перед новой стройкой.
  for(const o of objects)if(isStep(o))propose(level(v(o.body.translation())).normalize());
  propose(radial);
  for(let i=1;i<=12;i++)for(const side of [-1,1])propose(radial.clone().applyAxisAngle(up,i*side*Math.PI/12));
  let best,score=Infinity,block;
  for(const s of candidates){
    const check=scan(s,objects);
    if(check.block){block??=check.block;continue}
    const n=check.missing.length;
    if(n&&(!canBuild||n>availableParts(objects)))continue;
    const distance=gap(s.entry,origin),price=n*1.6;
    if(price+distance>score+.4)continue;
    const route=map.clear(origin,s.entry)?{length:distance,points:[]} : map.route(s.entry,.57);
    if(!route)continue;
    const rank=price+route.length+Math.acos(Math.min(1,radial.dot(s.dir)));
    if(rank>=score)continue;
    score=rank;
    const onLine=origin.dot(s.dir),onFlight=n<8&&onLine>2.65&&onLine<7.25&&gap(origin,s.dir.clone().multiplyScalar(onLine))<.43;
    best={...s,points:[...route.points,s.entry],aligned:onFlight,missing:check.missing};
  }
  return best||{failed:true,block};
}
export function climb({objects,robot,job,origin,goal,settings,time,spawn,reserved,say,remember}){
  const radius=Math.hypot(origin.x,origin.z);
  if(!job.ordered||job.action==='project'||!spawn||goal.y<=1||Math.hypot(goal.x,goal.z)>=2.8||
     !objects.some(o=>o.type==='deck')||radius<2.64&&origin.y>1.5)return;
  const wait=(status,message)=>{
    if(job.stairMessage!==message){say(message,5,'request');job.stairMessage=message}
    return {status};
  };
  let s=job.stairs;
  if(s?.crossed){
    if(radius<3.1&&origin.y>1.5)return;
    s=job.stairs=null;
  }
  if(!s&&radius<3.1&&origin.y>1.5)return;
  if(!s||s.failed&&time>=s.next){
    job.stairs=s=plan(objects,origin,settings.create);
    s.next=time+.45;
    job.path=null;job.blocked=false;job.blockedAt=undefined;job.nextCheck=0;
  }
  if(s.failed){
    if(!settings.create)return wait('Жду лестницу · создание выключено','Мне нужна лестница к стенду. Разреши создавать детали или верни ступени.');
    if(availableParts(objects)<8)return wait('Жду места для ступеней','Освободи место в ангаре для лестницы.');
    return wait('Нет безопасного подхода',s.block?.type==='beam'?'Балка перекрывает подъём. Освободи проход.':'Нужен свободный проход к стенду.');
  }
  if(!s.aligned){
    while(s.points.length&&gap(origin,s.points[0])<.19)s.points.shift();
    if(s.points.length){
      const dir=level(s.points[0]).sub(level(origin)),distance=dir.length();
      return {status:radius<7.5?'Отхожу к первой ступени':'Подхожу к лестнице',dir:dir.normalize(),speed:Math.min(.57,.14+distance*.63)};
    }
    s.aligned=true;s.next=time;
  }
  if(s.sites.some(p=>objects.some(o=>o.data?.step&&reserved(o)&&gap(o.body.translation(),p)<.25))){
    s.inspect=0;return wait('Жду ступень','Верни ступень на место, чтобы я мог пройти.');
  }
  if(time>=(s.inspect||0)){
    const state=scan(s,objects);s.inspect=time+.12;
    if(state.block){
      s.inspect=0;
      if(radius>7.2){job.stairs=null;return {status:'Ищу свободный пролёт'}}
      return wait('Пролёт перекрыт','На ступенях препятствие. Жду, пока путь освободится.');
    }
    s.missing=state.missing;
  }
  if(s.missing.length){
    const p=s.missing[0],step=s.sites.indexOf(p)+1;
    if(!settings.create)return wait('Не хватает ступени · создание выключено','Нет ступени № '+step+'. Разреши создание или верни её на место.');
    if(!availableParts(objects))return wait('Нет места для ступени','Освободи место для ступени.');
    if(gap(p,origin)<.5&&robot.feet().y<2*p.y-.02)return {status:'Отступаю от края',dir:s.dir,speed:.22};
    if(time>=s.next){
      if(!s.building){
        remember();s.building=true;
        say(s.missing.length===8?'Соберу лестницу до края стенда.':s.missing.length===1?'Ступень № '+step+' пропала. Хорошо, что я сначала посмотрел.':'Заменю ступени. Не хватает '+s.missing.length+' из восьми.');
      }
      const h=p.y;
      const data={step:true,depth:1,points:[[-.25,-h],[.25,-h],...h>.06?[[.25,h-.1]]:[],[-.05,h],[-.25,h]]};
      spawn('custom',p.clone(),s.turn.clone(),{data,fixed:true,paint:'sun'});
      s.next=time+.25;s.inspect=0;
    }
    return {status:'Ставлю ступени'};
  }
  s.building=false;
  const along=origin.dot(s.dir);
  if(along<=2.42&&origin.y>1.5){s.crossed=true;return}
  if(Math.abs(origin.x*s.dir.z-origin.z*s.dir.x)>.53){job.stairs=null;return {status:'Ищу вход на лестницу'}}
  const dir=s.dir.clone().multiplyScalar(along-1.1).sub(level(origin)).normalize();
  return {status:'Иду по центру ступеней',dir,speed:along<3.5?.54:.5};
}
