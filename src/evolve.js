import {V,Q,v,q,dt,parts,createWorld,addBody,makeLink,updateDrive,driveBearing} from './physics.js';
import {stepDevices} from './devices.js';
import {windLoad} from './dynamics.js';

// Изобретатель. Здесь нет готовых чертежей: только детали, способы их соединить и проверка в скрытом мире.
// Идея - это список деталей: к чему крепится, какой гранью, чем и с какими настройками.
const half=Math.PI/2;
export const turns=[]; // 24 положения кубика
for(const [x,z] of [[0,0],[1,0],[2,0],[3,0],[0,1],[0,3]])for(let y=0;y<4;y++)
  turns.push(new Q().setFromAxisAngle(new V(0,1,0),y*half).multiply(new Q().setFromAxisAngle(new V(1,0,0),x*half)).multiply(new Q().setFromAxisAngle(new V(0,0,1),z*half)));
const faces=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(a=>new V(...a));
const abs=a=>new V(Math.abs(a.x),Math.abs(a.y),Math.abs(a.z));
const snap=a=>a.set(Math.round(a.x),Math.round(a.y),Math.round(a.z));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const middle={motor:new V(0,-.14,0)}; // центр корпуса относительно центра детали
const dims=n=>n.t==='custom'?n.d:parts[n.t][1];
// Насколько охотно робот берёт деталь, пока опыта ещё нет. Опыт потом меняет эти числа.
export const taste={crate:.5,beam:1.4,panel:1.4,pillar:.8,wheel:2.4,motor:2.6,ball:.15,barrel:.4,piston:1.5,fan:.4,magnet:.2,jumper:.35,custom:1.6};
export const blueprint=n=>{const [w,h,d]=n.d;return {points:[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]],depth:d}};

export function pickPart(rand,love,allowed){
  const rows=Object.keys(taste).filter(t=>allowed(t)).map(t=>[t,taste[t]*(love?.[t]??1)]);
  let k=rand()*rows.reduce((n,r)=>n+r[1],0);
  for(const [t,w] of rows)if((k-=w)<=0)return t;
  return rows.at(-1)?.[0];
}
// Сколько шагов машина обязана простоять до пуска.
export const STAND=60;
// Что умеет двигаться само. Без хотя бы одной такой детали механизма нет.
export const live=new Set(['motor','piston','fan','magnet','jumper']);
const tenth=(rand,a,b)=>Math.round((a+rand()*(b-a))*5)/5; // шаг чертежа 20 см
function sprout(gene,rand,o){
  const hosts=gene.nodes.map((n,i)=>i).filter(i=>!gene.nodes[i].load);
  // Мотор с пустым валом и поршень без площадки ничего не делают. Такие детали достраивает охотнее.
  const idle=hosts.filter(i=>['motor','piston'].includes(gene.nodes[i].t)&&!gene.nodes.some(n=>n.p===i&&(n.j==='turn'||n.j==='slide')));
  const list=idle.length&&rand()<.6?idle:hosts;
  const parent=list[Math.floor(rand()*list.length)],host=gene.nodes[parent];
  let t=host.t==='motor'&&rand()<.6?(rand()<.7?'wheel':rand()<.5?'beam':'custom'):
    host.t==='piston'&&rand()<.6?(rand()<.5?'panel':'custom'):pickPart(rand,o.love,o.allowed);
  if(t&&!o.allowed(t))t=pickPart(rand,o.love,o.allowed);
  if(!t)return;
  const n={t,p:parent,f:Math.floor(rand()*6),u:Math.round((rand()*2-1)*4)/4,w:Math.round((rand()*2-1)*4)/4,r:rand()<.55?0:Math.floor(rand()*24),
    j:'weld',k:rand()<(o.drive?.3:.5)?0:rand()<.5?1:rand()<.7?3:2};
  if(host.t==='motor'&&rand()<.88){n.j='turn';n.f=rand()<.5?0:1;if(t==='wheel')n.r=0}
  else if(host.t==='piston'&&rand()<.9){n.j='slide';n.f=2;n.r=0}
  else if(rand()<.08&&!live.has(t)&&!live.has(host.t))n.j='swing';
  else if(rand()<.05)n.j='rest';
  if(t==='motor')n.rpm=Math.round((rand()<.8?1:-1)*(20+rand()*200)/10)*10;
  if(t==='piston'||t==='fan')n.rpm=Math.round((40+rand()*200)/10)*10;
  if(t==='piston'||t==='jumper'||t==='magnet')n.g=Math.round((40+rand()*160)/20)*20;
  if(t==='custom')n.d=[tenth(rand,.2,1.4),tenth(rand,.2,1),tenth(rand,.2,1)];
  gene.nodes.push(n);return n;
}
const copy=g=>JSON.parse(JSON.stringify(g));
function prune(gene,i){ // убрать деталь вместе со всем, что на ней держится
  const gone=new Set([i]);
  gene.nodes.forEach((n,k)=>{if(k&&gone.has(n.p))gone.add(k)});
  const map=[];const left=gene.nodes.filter((n,k)=>{map[k]=gone.has(k)?-1:map.reduce((c,x)=>c+(x>=0),0);return !gone.has(k)});
  for(const n of left)if(n.p>=0)n.p=map[n.p];
  gene.nodes=left;
}
export function newborn(rand,o){
  const g={nodes:[{...o.root,p:-1}],steer:o.drive?1.5:0};
  const n=2+Math.floor(rand()*4);
  for(let i=0;i<n;i++)sprout(g,rand,o);
  return g;
}
// Причина прошлой неудачи подсказывает, что менять чаще.
const cures={ // добавить, убрать, сдвинуть, обороты, повтор детали, соединение, подъём
  stuck:[4,1,2,1,2,2,2], weak:[3,.5,1,4,3,1,1], tipped:[2,2,4,1,3,1,1], short:[1,.5,2,5,1,1,1],
  far:[.5,1,2,5,.5,1,1], broken:[1,3,3,1,1,2,1], astray:[1,1,3,3,4,1,1], fine:[1,2,2,2,1,1,1]};
const deeds=['add','drop','shift','rpm','twin','joint','lift'];
export function mutate(parent,rand,o,flaw='stuck'){
  const g=copy(parent),w=cures[flaw]||cures.stuck,total=w.reduce((a,b)=>a+b,0),did=[];
  const times=1+(rand()<.45)+(rand()<.2);
  for(let c=0;c<times;c++){
    let k=rand()*total,i=0;while((k-=w[i])>0&&i<w.length-1)i++;
    const n=g.nodes.length>1?g.nodes[1+Math.floor(rand()*(g.nodes.length-1))]:null,deed=deeds[i];
    did.push(deed);
    if(deed==='add'||!n){sprout(g,rand,o);if(rand()<.4)sprout(g,rand,o)}
    else if(deed==='drop'){if(!n.load)prune(g,g.nodes.indexOf(n))}
    else if(deed==='shift'){
      if(n.load&&rand()<.55){const h=g.nodes.map((x,i)=>i).filter(i=>!g.nodes[i].load);n.p=h[Math.floor(rand()*h.length)];n.u=n.w=0;continue}
      if(rand()<.6){n.u=clamp(n.u+Math.round((rand()-.5)*6)/4,-1,1);n.w=clamp(n.w+Math.round((rand()-.5)*6)/4,-1,1)}
      else if(rand()<.5&&n.j!=='slide'&&n.j!=='turn'&&!n.load)n.f=Math.floor(rand()*6);
      else if(n.t==='custom')n.d=n.d.map((x,i)=>clamp(Math.round((x+(rand()-.5)*.8)*5)/5,.2,i?1:1.4));
      else if(n.t!=='wheel'&&n.j!=='slide'&&!n.load)n.r=Math.floor(rand()*24);
    }else if(deed==='rpm'){
      const m=g.nodes.filter(x=>x.rpm!==undefined||x.g!==undefined),x=m[Math.floor(rand()*m.length)];
      if(!x)continue;
      if(x.g!==undefined&&rand()<.6)x.g=clamp(Math.round((x.g+(rand()-.5)*120)/10)*10,0,200);
      else if(x.rpm!==undefined)x.rpm=rand()<.15?-x.rpm:clamp(Math.round(x.rpm*(.6+rand()*.9)/5)*5,-240,240)||60;
    }else if(deed==='twin'){if(!n.load)n.k=Math.floor(rand()*4)}
    else if(deed==='joint'&&!n.load){if(n.j==='weld')n.j=live.has(n.t)||live.has(g.nodes[n.p].t)?'rest':rand()<.6?'swing':'rest';else if(n.j!=='turn'&&n.j!=='slide')n.j='weld'}
  }
  if(g.steer!==undefined&&rand()<.15&&o.drive)g.steer=Math.round(rand()*40)/10;
  // Груз всегда последний в списке: его опора должна появиться раньше.
  const at=g.nodes.findIndex(n=>n.load);
  if(at>0&&at<g.nodes.length-1){const [n]=g.nodes.splice(at,1);if(n.p>at)n.p--;for(const x of g.nodes)if(x.p>at)x.p--;g.nodes.push(n)}
  g.did=did;return g;
}
// После пересадки модуля опора может смениться. Нельзя создавать
// выдвижной шток на плите или привод на детали без мотора.
function fitJoint(n,host){
  if(n.j==='slide'&&host.t!=='piston')n.j='weld';
  if(n.j==='turn'&&host.t!=='motor')n.j='swing';
}
export function cross(a,b,rand){ // взять у одной идеи узел целиком и пересадить другой
  const g=copy(a),i=1+Math.floor(rand()*(b.nodes.length-1));
  if(b.nodes.length<2)return g;
  const take=[i];b.nodes.forEach((n,k)=>{if(take.includes(n.p)&&!take.includes(k)&&k)take.push(k)});
  const map=new Map();
  for(const k of take){
    const n={...b.nodes[k]};
    // Груз принадлежит заданию. Переносим только узел машины.
    if(n.load)continue;
    n.p=k===i?0:map.get(n.p);if(n.p===undefined)continue;
    fitJoint(n,g.nodes[n.p]);if(n.d)n.d=[...n.d];
    map.set(k,g.nodes.length);g.nodes.push(n);
  }
  return g;
}

// Раскрыть идею в список деталей с координатами. Всё, что пересеклось, отбрасывается.
export function express(gene,limit=16){
  const items=[],boxes=[];
  const place=(n,pos,rot,parent,flip)=>{
    const h=snap(new V(...dims(n)).multiplyScalar(500).applyQuaternion(rot)),box=abs(h).multiplyScalar(.001);
    const mid=pos.clone().add((middle[n.t]||new V()).clone().applyQuaternion(rot));
    return {n,pos,rot,box,mid,parent,flip};
  };
  const hits=a=>boxes.some(b=>Math.abs(a.mid.x-b.mid.x)<a.box.x+b.box.x-.012&&Math.abs(a.mid.y-b.mid.y)<a.box.y+b.box.y-.012&&Math.abs(a.mid.z-b.mid.z)<a.box.z+b.box.z-.012);
  // Деталь обязана касаться того, к чему крепится. Сварки по воздуху не бывает.
  const touch=(a,b)=>['x','y','z'].every(k=>Math.abs(a.mid[k]-b.mid[k])<a.box[k]+b.box[k]+.03);
  const made=gene.nodes.map(()=>[]);
  let placedLoad=false;
  gene.nodes.forEach((n,i)=>{
    if(!i){
      const r=n.rot?new Q(...n.rot):new Q(),it=place(n,new V(),r,null,0);
      items.push(it);boxes.push(it);made[0].push(it);return;
    }
    for(const host of made[n.p]||[]){
      const sides=host.parent===null||!host.flip?[0,1,2,3].filter(k=>!k||(n.k&k)===k):[host.flip];
      for(const k of host.flip?[host.flip]:sides){
        const mx=k&1?-1:1,mz=k&2?-1:1;
        const mirror=a=>new V(a.x*mx,a.y,a.z*mz);
        let rot=turns[n.r]||turns[0],base=host.n===gene.nodes[0]?host.rot:host.source;
        // Сначала считаем для исходной половины, потом отражаем.
        const hr=host.sourceRot||host.rot,hp=host.sourcePos||host.pos;
        if(n.j==='turn'||n.j==='slide')rot=n.j==='turn'&&n.t!=='wheel'?hr.clone().multiply(turns[n.r]):hr.clone();
        const own=snap(new V(...dims(n)).multiplyScalar(500).applyQuaternion(rot)),hb=abs(own).multiplyScalar(.001);
        let pos;
        const hostBox=host.sourceBox||host.box,hostMid=hp.clone().add((middle[host.n.t]||new V()).clone().applyQuaternion(hr));
        if(n.j==='turn'){
          const a=new V(n.f===0?1:-1,0,0).applyQuaternion(hr),reach=.3+abs(a).dot(hb)+.005;
          pos=hp.clone().addScaledVector(a,reach);
          // Плечо: насадить рычаг не за середину, а за край.
          if(n.t!=='wheel'){const t=Math.abs(a.y)>.5?new V(0,0,1):Math.abs(a.x)>.5?new V(0,0,1):new V(1,0,0);pos.addScaledVector(t,n.u*Math.max(0,abs(t).dot(hb)-.12))}
        }else{
          const face=n.j==='slide'?new V(0,1,0).applyQuaternion(hr):faces[n.f].clone();
          const [a,b]=Math.abs(face.x)>.5?[new V(0,1,0),new V(0,0,1)]:Math.abs(face.y)>.5?[new V(1,0,0),new V(0,0,1)]:[new V(1,0,0),new V(0,1,0)];
          pos=hostMid.clone().addScaledVector(face,abs(face).dot(hostBox)+abs(face).dot(hb)+.004);
          const slip=n.j==='slide'?0:1;
          pos.addScaledVector(a,slip*n.u*(abs(a).dot(hostBox)+abs(a).dot(hb)*.6)).addScaledVector(b,slip*n.w*(abs(b).dot(hostBox)+abs(b).dot(hb)*.6));
          pos.sub((middle[n.t]||new V()).clone().applyQuaternion(rot));
        }
        const sourcePos=pos.clone(),sourceRot=rot.clone();
        if(k){pos=mirror(pos);rot=new Q(rot.x*(k&2?-1:1)*(k&1?1:1),rot.y*(k&1?-1:1)*(k&2?-1:1),rot.z*(k&1?-1:1),rot.w)}
        const it=place(n,pos,rot,host,k||host.flip);
        Object.assign(it,{sourcePos,sourceRot,sourceBox:hb});
        if(items.length>=limit||!touch(it,host)||hits(it)||n.load&&placedLoad)continue;
        if(n.load)placedLoad=true;
        items.push(it);boxes.push(it);made[i].push(it);
      }
    }
  });
  return items;
}

const toWorld=(job,p)=>p.clone().applyQuaternion(job.turn).add(job.at);
const bodyPos=o=>v(o.body.translation());
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const fits=(items,job)=>{ // машина не должна уходить под пол и задевать соседей
  const low=Math.min(...items.map(i=>i.mid.y-i.box.y));
  return Math.max(job.rest,.012-low);
};
// Соединить готовые тела. Работает и в скрытом мире, и в ангаре: connect приходит снаружи.
export function wire(items,bodies,connect,lifted){
  items.forEach((it,i)=>{
    if(!it.parent||it.n.j==='rest')return;
    const h=items.indexOf(it.parent),a=bodies[h],b=bodies[i],n=it.n;
    const pa=bodyPos(a),pb=bodyPos(b);
    if(n.j==='turn'){
      const x=new V(1,0,0).applyQuaternion(a.body.rotation()),s=Math.sign(pb.clone().sub(pa).dot(x))||1;
      connect(a,b,'hinge',pa.addScaledVector(x,s*.3),'x');
    }else if(n.j==='slide')connect(a,b,'slide',pa.add(new V(0,.41,0).applyQuaternion(a.body.rotation())),'y');
    else connect(a,b,n.j==='swing'?'hinge':'weld',lifted(it),['x','y','z'][Math.floor((n.r||0)/4)%3]);
  });
}
const joint=(job,y)=>it=>toWorld(job,it.pos.clone().lerp(it.parent.pos,it.parent.box.length()/(it.box.length()+it.parent.box.length())>.5?.45:.55)).add(new V(0,y,0));
export {joint as jointAt};
// Настройки детали из идеи. До команды «старт» всё выключено.
export function arm(o,n){
  if(n.rpm!==undefined)o.rpm=n.rpm;
  if(n.g!==undefined)o.gain=n.g;
  o.active=n.t==='motor';
  o.plan=n.rpm;
}
// Управление одинаковое для расчёта и для настоящей машины: левые и правые моторы крутятся по-разному.
export function pilot({job,motors,root,links,phase,goal}){
  const way=job.reverse?-1:1,f=new V(0,0,way).applyQuaternion(job.turn);
  if(job.kind!=='haul'){
    if(phase===1)for(const m of motors)if(m.type==='motor')spinUp(m,m.plan,links);
    return;
  }
  const at=bodyPos(root),d=new V(goal.x-at.x,0,goal.z-at.z),near=d.length();
  const now=f.applyQuaternion(q(job.startRot).invert()).applyQuaternion(root.body.rotation()).setY(0).normalize();
  const err=Math.atan2(now.z*d.x-now.x*d.z,now.dot(d));
  const stop=near<.45||job.arrived;
  if(near<.45)job.arrived=true;
  const slow=clamp(near/1.6,.35,1);
  for(const m of motors)if(m.type==='motor'){
    const k=clamp(1-job.steer*err*m.sideX*way,-.6,1.7);
    spinUp(m,stop?0:Math.round(m.plan*way*slow*k),links);
  }else if(m.type==='fan'){ // вентилятор-движитель: тормозит, выключаясь
    m.active=!stop;if(m.plan)m.rpm=m.plan*way;
  }
}
function spinUp(m,rpm,links){
  if(m.rpm===rpm&&m.active)return;
  m.rpm=rpm;m.active=true;
  for(const l of links)if(l.drive===m)updateDrive(l);
}

// Испытание в скрытом мире. Возвращает оценку от 0 до 1 и то, что пошло не так.
// Это генератор: между порциями шагов игра продолжает рисовать кадры.
// Выкинуть из идеи детали, которым не нашлось места.
function weed(gene,items){
  const used=new Set(items.map(i=>i.n)),map=[];let k=0;
  gene.nodes.forEach((n,i)=>map[i]=used.has(n)?k++:-1);
  gene.nodes=gene.nodes.filter(n=>used.has(n));
  for(const n of gene.nodes)if(n.p>=0)n.p=map[n.p];
}
// Где и под каким углом поставить машину. После замера робот переставляет её под цель.
const spin=(a,yaw)=>a.clone().applyAxisAngle(new V(0,1,0),yaw);
export function site(gene,job){
  if(gene.aim===undefined)return job;
  const turn=new Q().setFromAxisAngle(new V(0,1,0),gene.aim);
  if(job.kind==='haul')return {...job,turn};
  return {...job,turn,at:job.goal.clone().setY(0).sub(new V(...gene.hit).applyQuaternion(turn))};
}
// Машина уехала или бросила не туда, но стабильно? Не выбрасывать идею, а развернуть и передвинуть.
export function calibrate(gene,job,move){
  const reach=Math.hypot(move.x,move.z);
  if(reach<(job.kind==='throw'?job.far:1.5))return null;
  const g=copy(gene),local=move.clone().applyQuaternion(site(gene,job).turn.clone().invert());
  const bearing=Math.atan2(local.x,local.z);
  if(job.kind==='haul'){
    const d=job.goal.clone().sub(job.at);
    g.aim=Math.atan2(d.x,d.z)-bearing;g.did=['aim'];return g;
  }
  const hit=job.kind==='topple'?local.multiplyScalar(.72):local;
  let best,cost=Infinity;
  for(let k=0;k<16;k++){
    const yaw=k*Math.PI/8,p=job.goal.clone().setY(0).sub(spin(hit,yaw));
    if(Math.max(Math.abs(p.x),Math.abs(p.z))>10.6)continue;
    if(job.keepOut?.some(o=>Math.hypot(o.x-p.x,o.z-p.z)<o.r+1.3))continue;
    const c=p.distanceTo(job.at)+(job.scene.some(o=>!o.tower&&Math.hypot(o.pos.x-p.x,o.pos.z-p.z)<2)?4:0);
    if(c<cost){cost=c;best=yaw}
  }
  if(best===undefined)return null;
  g.aim=best;g.hit=[hit.x,0,hit.z];g.did=['aim'];return g;
}
export function* trial(gene,plan,chunk=3,clock){
  const job=site(gene,plan);
  const items=express(gene);weed(gene,items);
  const out={score:0,flaw:'stuck',parts:items.length,done:false};
  if(items.length<2||!items.some(i=>live.has(i.n.t)))return out;
  if(job.load&&!items.some(i=>i.n.load))return out;
  if(job.stock){ // детали печатать нельзя: хватит ли тех, что лежат в ангаре
    const need={};for(const i of items.slice(1))if(!i.n.load)need[i.n.t]=(need[i.n.t]||0)+1;
    if(Object.entries(need).some(([t,n])=>n>(job.stock[t]||0)))return out;
  }
  const world=createWorld(),objects=[],links=[];
  try{
    world.gravity=new V(0,-job.gravity,0);world.maxCcdSubsteps=1;
    const y=fits(items,job);
    const bodies=items.map((it,i)=>{
      const n=it.n,custom=n.t==='custom'?shape(n):null;
      const o=addBody(world,n.t,toWorld(job,it.pos).add(new V(0,y,0)),job.turn.clone().multiply(it.rot),n.m,false,custom);
      o.size=custom?.size;arm(o,n);o.sideX=Math.sign(Math.round(it.pos.x*10));
      o.body.enableCcd(false);
      if(plan.grip)o.collider.setFriction(o.collider.friction()*plan.grip);
      if(n.nudge)o.body.setTranslation(bodyPos(o).add(new V(n.nudge[0],0,n.nudge[1])),true);
      return o;
    });
    // Пересечения с тем, что уже стоит в ангаре.
    const around=[];
    for(const s of job.scene){
      const b=addBody(world,s.type,s.pos,s.rot,s.mass,s.fixed,s.type==='custom'?{vertices:s.vertices,size:s.size}:undefined);
      b.size=s.size;b.tower=s.tower;around.push(b);
    }
    world.step();
    for(const [i,o] of bodies.entries())for(const a of around){
      let deep=false;
      world.contactPair(o.collider,a.collider,m=>{for(let c=0;c<m.numContacts();c++)if(m.contactDist(c)<-.03)deep=true});
      if(deep){out.flaw='astray';return out}
    }
    wire(items,bodies,(a,b,kind,p,axis)=>{const l=makeLink(world,a,b,kind,p,axis);links.push(l);return l},joint(job,y));
    objects.push(...bodies,...around);
    const root=bodies[0],load=job.load?bodies[items.findIndex(i=>i.n.load)]:root,motors=bodies.filter((b,i)=>i&&['motor','piston','fan','magnet'].includes(b.type));
    for(const m of motors)if(m.type==='motor'){const r=m.rpm;m.rpm=0;for(const l of links)if(l.drive===m)updateDrive(l);m.plan=r}
    const state={job:{...job,arrived:false,startRot:q(root.body.rotation()),steer:gene.steer??1.5},motors,root,links,goal:job.goal,phase:0};
    const start=bodyPos(load),high=around.filter(a=>a.tower).map(a=>bodyPos(a));
    const bodies0=job.at.clone(),rest=bodies.map(bodyPos),near=around.map(bodyPos);
    const D=job.goal?flat(start,job.goal):1;
    let best=0,landed=null,top=start.y,hold=0,moved=0,stir=0,close=0;
    const steps=Math.round(job.seconds*60)+STAND;let spent=0;
    for(let i=0;i<steps;i++){
      const t=i*dt;
      if(i===STAND){
        // Секунду машина стоит сама, без рук и без креплений к полу. Качается или оседает - не годится.
        const calm=(o,p)=>bodyPos(o).distanceTo(p)<.07&&v(o.body.linvel()).length()<.12;
        if(!bodies.every((o,k)=>calm(o,rest[k]))||!around.every((o,k)=>calm(o,near[k]))){out.flaw=bodies.some((o,k)=>new V(0,1,0).applyQuaternion(o.body.rotation()).angleTo(new V(0,1,0).applyQuaternion(job.turn.clone().multiply(items[k].rot)))>.12)?'tipped':'broken';return out}
        state.phase=1;for(const m of motors)if(m.type!=='motor')m.active=true;
      }
      if(state.phase)pilot(state);
      for(const l of links)if(l.bearingAxis)driveBearing(l);
      const t0=clock?.()||0;
      stepDevices({world,objects,links});
      if(job.wind)for(const o of bodies)windLoad(o.body,o.size||parts[o.type][1],job.wind,dt);
      world.step();
      // Куча деталей, которая считается слишком долго, не стоит времени: такую идею робот бросает.
      if(clock&&(spent+=clock()-t0)>170){out.flaw='broken';out.score=0;return out}
      // Хоть что-то шевелится по делу - уже подсказка, в какую сторону думать.
      if(i>STAND&&i%12===0)for(const [k,b] of bodies.entries())if(b!==load){
        const c=bodyPos(b);
        stir=Math.max(stir,job.kind==='lift'?c.y-rest[k].y:c.distanceTo(rest[k]));
        if(job.goal)close=Math.max(close,1-flat(c,job.goal)/D);
      }
      const p=bodyPos(load);
      // Детали разлетелись с нереальной скоростью: такой чертёж держится на ошибке, а не на инженерии.
      if(!Number.isFinite(p.y)||p.y>13||p.y<-1||bodies.some(b=>{const s=b.body.linvel();return !(s.x*s.x+s.y*s.y+s.z*s.z<1600)})){out.flaw='broken';return out}
      if(job.kind==='haul'){
        const g=1-flat(p,job.goal)/D;best=Math.max(best,g);moved=Math.max(moved,flat(p,start));
        if(i===STAND+80&&moved<.1)break;
        if(i===STAND+170&&best<.08||i===STAND+290&&best<.3)break;
        if(state.job.arrived&&++hold>50)break;
      }else if(job.kind==='throw'){
        top=Math.max(top,p.y);
        if(state.phase&&!landed&&i>STAND+4&&p.y<job.loadRest+.12&&flat(p,start)>.4)landed=p;
        if(landed&&++hold>4)break;
        if(i===STAND+90&&flat(p,start)<.25&&top<start.y+.2)break;
      }else if(job.kind==='lift'){
        top=Math.max(top,p.y);if(i>=steps-72)hold+=p.y/72;
        if(i===STAND+100&&top<start.y+.08)break;
      }else if(job.kind==='topple'){
        if(i%20===0&&i>STAND){
          const n=around.filter(a=>a.tower).reduce((n,a,k)=>n+(high[k].y-bodyPos(a).y>.3||flat(bodyPos(a),high[k])>.7),0);
          best=n/high.length;if(best===1)break;
          for(const [k,b] of bodies.entries()){const m=flat(bodyPos(b),rest[k]);if(m>moved){moved=m;out.move=bodyPos(b).sub(rest[k]).setY(0)}}
          if(i===STAND+90&&moved<.3)break;
        }
      }
      if(i%chunk===chunk-1)yield i;
    }
    const p=bodyPos(load),cost=.006*items.length,hint=.05*Math.min(1,stir/(job.kind==='lift'?job.height:1.5));
    const up0=new V(0,1,0).applyQuaternion(root.body.rotation()).y,flipped=up0<.3&&!job.anyway;
    const fell=['throw','lift'].includes(job.kind)&&(up0<.8||flat(bodyPos(root),rest[0])>.8);
    if(job.kind==='haul'){
      const left=flat(p,job.goal),g=1-left/D;
      out.move=p.clone().sub(start).setY(0);
      out.done=left<.8&&v(load.body.linvel()).length()<1.1;out.miss=left;
      out.score=clamp(.86*g+.14*best+(out.done?.12:0)+hint-cost-(flipped?.05:0),0,1);
      out.flaw=out.done?'fine':flipped&&g<.3?'tipped':best-g>.25?'far':moved>1&&g<moved/D*.6?'astray':g>.12?'weak':'stuck';
    }else if(job.kind==='throw'){
      const e=flat(landed||p,job.goal);out.move=(landed||p).clone().sub(bodies0).setY(0);
      out.miss=e;out.done=!!landed&&e<job.radius&&flat(landed,start)>=job.far;
      out.score=clamp((.45*Math.max(0,1-e/(D+1))+.43*Math.min(1,flat(landed||p,start)/job.far))+(landed?.04:0)+(out.done?.1:0)+hint-cost-(fell?.1:0),0,1);
      const went=flat(landed||p,start);
      out.flaw=out.done?'fine':went<.4?'stuck':went>=job.far?'astray':went>D+1?'far':e>went*.8?'astray':'short';
    }else if(job.kind==='lift'){
      const h=hold-start.y,g=clamp(h/job.height,0,1.3);
      out.miss=job.height-h;out.done=g>.82;
      out.score=clamp(.8*Math.min(1,g)+.1*clamp((top-start.y)/job.height,0,1)+(out.done?.12:0)+hint-cost-(fell?.1:0),0,1);
      out.flaw=out.done?'fine':top-start.y>job.height*.6?'short':g>.1?'weak':'stuck';
    }else{
      out.done=best>=.6;out.miss=1-best;
      out.score=clamp(.8*best+.16*Math.max(0,close)+(out.done?.12:0)+hint-cost,0,1);
      out.flaw=out.done?'fine':moved<.4?'stuck':best>0?'weak':'astray';
    }
    return out;
  }finally{world.free()}
}
const shapes=new Map();
function shape(n){
  const key=n.d.join();
  if(!shapes.has(key)){
    const {points,depth}=blueprint(n);
    shapes.set(key,{vertices:new Float32Array(points.flatMap(([x,y])=>[x,y,-depth/2,x,y,depth/2])),size:[...n.d]});
  }
  return shapes.get(key);
}

// Поиск идеи. step() тратит заданное число испытаний, а не время, поэтому в тестах всё повторяется.
const mark=g=>JSON.stringify(g.nodes.map(({t,p,f,u,w,r,j,k,rpm,g,d})=>[t,p,f,u,w,r,j,k,rpm,g,d]).slice(1));
export {mark as signature};
// ban - чертежи, которые в уме работали, а на деле подвели. Причину провала робот помнит.
export function search({job,rand=Math.random,love,allowed=()=>true,seeds=[],size=14,ban=new Map(),clock}){
  const o={rand,love,allowed,drive:job.kind==='haul',root:job.root};
  const pool=[];let tried=0,run=null,cand=null,since=0,champion=null,failures={};
  const fresh=()=>{const g=newborn(rand,o);if(job.load)g.nodes.push(seat(g,rand,job));return g};
  const waiting=seeds.map(g=>adapt(g,job));
  function next(){
    if(waiting.length)return waiting.shift();
    if(tried<size*3||rand()<(!champion||champion.result.score<.2?.55:since>90?.3:.07))return fresh();
    const pick=()=>pool[Math.floor(rand()**2*pool.length)];
    const a=pick(),b=pick();
    const child=mutate(rand()<.15&&a!==b?cross(a.gene,b.gene,rand):a.gene,rand,o,a.result.flaw);
    if(job.load&&!child.nodes.some(n=>n.load))child.nodes.push(seat(child,rand,job));
    child.parent=a;return child;
  }
  function settle(gene,result){
    const bad=ban.get(mark(gene));
    if(bad)result={...result,score:result.score*.55,done:false,flaw:bad,move:undefined};
    tried++;since++;failures[result.flaw]=(failures[result.flaw]||0)+1;
    const parent=gene.parent;delete gene.parent;
    // Стабильно, но мимо: перенацелить и проверить ещё раз.
    if(!result.done&&result.move&&!(gene.did?.[0]==='aim'&&rand()<.5)){
      const g=calibrate(gene,job,result.move);if(g){g.parent=parent||undefined;waiting.unshift(g)}
    }
    const row={gene,result,id:tried,from:parent?.id,did:gene.did};
    if(!champion||result.score>champion.result.score+.004){
      champion=row;since=0;
      // Заработало - пробует убрать каждую деталь: вдруг она лишняя.
      if(result.done)gene.nodes.forEach((n,i)=>{if(i&&!n.load){const g=copy(gene);prune(g,i);if(g.nodes.length>1&&(!job.load||g.nodes.some(x=>x.load))){g.did=['drop'];g.parent=row;waiting.push(g)}}});
    }
    pool.push(row);pool.sort((a,b)=>b.result.score-a.result.score);
    // Не держать десять копий одной и той же находки.
    const kinds=new Map();
    for(let i=0;i<pool.length;i++){
      const key=pool[i].result.score.toFixed(2)+pool[i].result.parts,n=(kinds.get(key)||0)+1;kinds.set(key,n);
      if(n>2){pool.splice(i--,1)}
    }
    pool.length=Math.min(size,pool.length);
    return row;
  }
  return {
    // Выполнить порцию расчёта. budget() говорит, можно ли ещё считать в этом кадре.
    step(budget){
      let last=null;
      do{
        if(!run){cand=next();run=trial(cand,job,3,clock)}
        const r=run.next();

        if(r.done){last=settle(cand,r.value);run=null}
      }while(budget());
      return last;
    },
    // Настоящее испытание показало другое - учесть его и искать дальше.
    correct(row,real){row.result={...row.result,...real};pool.sort((a,b)=>b.result.score-a.result.score);
      champion=pool[0]||null;since=0},
    get best(){return champion},get tried(){return tried},get since(){return since},get pool(){return pool},get failures(){return failures},get idea(){return cand}};
}
// Куда положить груз: сверху на одну из деталей.
function seat(g,rand,job){
  const hosts=g.nodes.map((n,i)=>i).filter(i=>!g.nodes[i].load);
  return {...job.load,p:hosts[Math.floor(rand()*hosts.length)],f:2,u:Math.round((rand()*2-1)*4)/4,w:Math.round((rand()*2-1)*4)/4,r:0,j:'rest',k:0,load:true};
}
function adapt(g,job){
  const n=copy(g);n.nodes[0]={...job.root,p:-1};
  if(job.load)n.nodes=n.nodes.map(x=>x.load?{...x,...job.load,load:true}:x);
  for(const x of n.nodes.slice(1))fitJoint(x,n.nodes[x.p]);
  return n;
}
