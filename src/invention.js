import {Vector3 as V,Quaternion as Q,MathUtils} from 'three';
import {cap,availableParts,v,support} from './physics.js';
import {journal} from './journal.js';
import {project,eligible} from './designer.js';

export const goals={delivery:'Доставка груза',brake:'Погасить толчок',swing:'Сохранить раскачку'};
export const memoryKey='kinetica.experiments.v1';
const round=n=>Math.round(n*1000)/1000;
const {clamp}=MathUtils;
const p=(x,y,z)=>new V(x,y,z);
const pos=o=>v(o.body.translation());
const weighted=(random,options)=>options[Math.floor(random()*options.length)];
const resultKey=r=>JSON.stringify(r.design);
const pointOk=(a,max=5)=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<=max);
const limit=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const delivery=d=>Array.isArray(d?.edges)&&d.edges.length>0&&d.edges.length<=5&&
  limit(d.rate,0,70000)&&limit(d.span,0,5)&&limit(d.rise,0,5)&&
  d.edges.every(e=>e&&['spring','rope'].includes(e.kind)&&pointOk(e.anchor,16)&&pointOk(e.socket)&&
    limit(e.length,0,16)&&limit(e.stiffness,0,14000)&&limit(e.damping,0,1450)&&Number.isInteger(e.reuse));
export function validRecord(r){
  const d=r?.design;
  if(r?.goal==='delivery')return delivery(d)&&
    [d.rate,d.span,d.rise,r.gravity,r.wind,r.mass,r.score,r.miss,r.speed].every(Number.isFinite)&&
    pointOk(r.offset)&&typeof r.pass==='boolean'&&Array.isArray(r.drafts)&&r.drafts.length<=12&&r.drafts.every(x=>delivery(x?.design))&&Number.isFinite(r.baseline);
  return !!d&&Object.hasOwn(goals,r.goal)&&typeof r.pass==='boolean'&&Number.isFinite(r.score)&&
    Number.isFinite(r.gravity)&&Number.isFinite(r.wind)&&Number.isFinite(r.tail)&&Number.isFinite(r.travel)&&
    Number.isFinite(r.floor)&&Number.isInteger(d.count)&&d.count>=0&&d.count<=2&&
    limit(d.k,1,12001)&&limit(d.d,0,1500)&&limit(d.span,0,2)&&limit(d.slack,0,1)&&Number.isInteger(d.density)&&
    limit(d.density,1,5)&&Array.isArray(d.edges)&&d.edges.length>0&&d.edges.length<=16&&
    d.edges.every(e=>e&&Number.isInteger(e.from)&&Number.isInteger(e.to)&&e.from>=0&&e.from<e.to&&e.to<=d.count+1&&
      ['spring','rope'].includes(e.kind)&&pointOk(e.a)&&pointOk(e.b)&&limit(e.length,.05,6));
}
export function archive(storage){return journal(storage,memoryKey,validRecord)}
// A design is a directed graph. A node may hang from the frame, from a
// previously suspended mass, or from both. The payload is always the last node.
function node(count,i){
  if(!i)return p(0,3.72,0);
  if(i>count)return p(0,1.42,0);
  return p(count===1?0:i===1?-.53:.53,2.63,0);
}
function weave(d,random){
  const edges=[];
  for(let to=1;to<=d.count+1;to++){
    const payload=to===d.count+1;
    const parents=payload&&d.count?Array.from({length:d.count},(_,i)=>i+1):[0];
    const n=payload?d.density:2;
    for(let i=0;i<n;i++){
      const sign=i%2?1:-1;
      const from=payload&&i>=parents.length&&random()<.38?0:parents[i%parents.length];
      const start=node(d.count,from),end=node(d.count,to);
      const z=sign*(i<2?1:-1);
      const a=from?p(sign*.15,-.14,z*.13):p(clamp(end.x+sign*d.span,-1.02,1.02),-.12,-z*.145);
      const b=payload?p(sign*.37,.42,z*.39):p(sign*.14,.16,z*.14);
      const kind=random()<(i===0?.12:.35)?'rope':'spring';
      const gap=start.add(a).distanceTo(end.add(b));
      const length=round(gap*(kind==='rope'?1+d.slack:1-d.slack));
      edges.push({from,to,a:a.toArray(),b:b.toArray(),kind,length});
    }
  }
  // Cross-bracing adds lateral damping where vertical suspension barely
  // stretches. The two lower columns become independent attachment nodes.
  if(d.braces){
    for(const side of [-1,1])for(const sign of [-1,1]){
      const a=p(-side*.19,.52,sign*.18),b=p(side*.405,0,-sign*.4);
      const gap=p(1.14*side,.9,0).add(a).distanceTo(node(d.count,d.count+1).add(b));
      edges.push({from:0,column:side,to:d.count+1,a:a.toArray(),b:b.toArray(),kind:'spring',
        length:round(gap*(1-d.slack*.4))});
    }
  }
  return edges;
}
export function propose(history,goal,gravity,wind,random=Math.random){
  const local=history.filter(r=>r.goal===goal&&Math.abs(r.gravity-gravity)<.5&&Math.abs(r.wind-wind)<2);
  const ranked=local.slice().sort((a,b)=>b.score-a.score);
  const best=ranked[0],last=local.at(-1),past=new Set(local.map(resultKey));
  const choose=options=>weighted(random,options);
  const d=best?{...best.design}:{
    count:choose([0,1,2]),density:choose([2,3,4]),k:choose([410,960,1800]),d:choose([28,95,190]),
    span:choose([.38,.69,.97]),slack:choose([.03,.08,.14]),braces:false
  };
  let idea='Начну с новой схемы. Гайки, держитесь.';
  if(best){
    const failure=!last.pass;
    if(failure&&last.floor<.53){
      d.k=Math.min(11000,Math.max(d.k,last.design.k)*1.75);
      d.slack=Math.min(.18,d.slack+.03);d.density=Math.min(5,d.density+1);
      idea='Груз задел пол. Усилю подвеску.';
    }else if(goal==='brake'&&failure&&!d.braces){
      d.braces=true;
      d.d=Math.max(150,d.d*2);
      idea='Подвеску болтает. Добавлю боковые пружины.';
    }else if(goal==='brake'){
      d.d=clamp(d.d*(failure?1.8:choose([.82,1.17])),4,1100);
      d.density=clamp(d.density+choose([-1,1]),2,5);
      idea=failure?'Качает как на море. Добавлю демпфирование.':'Проверю, можно ли остановить груз быстрее.';
    }else{
      d.d=clamp(d.d*(failure ? .5 : choose([.73,1.18])),4,1100);
      d.span=clamp(d.span+choose([-.12,.12]),.15,1);
      idea=failure?'Колебания затухают. Ослаблю торможение.':'Изменю плечо подвеса и сравню размах.';
    }
    if(local.length%3===2||random()<.28){
      d.count=(d.count+choose([1,2]))%3;
      idea+=' Поменяю число промежуточных звеньев.';
    }
    d.k=Math.round(clamp(d.k*(.89+random()*.23),220,12000));
    d.d=Math.round(d.d);
  }
  const parent=best?.design;
  const retain=parent&&['count','density','span','slack'].every(k=>d[k]===parent[k]);
  // Keep the tested topology when changing damper coefficients or adding
  // lateral supports. A topology mutation instead resamples the connections.
  d.edges=retain?[...parent.edges.filter(e=>!e.column),...weave(d,random).filter(e=>e.column)]:weave(d,random);
  while(past.has(JSON.stringify(d)))d.k=d.k>=12000?220:d.k+.01;
  return {design:d,idea,parent:best?history.indexOf(best)+1:null};
}

// Assemble with the same bodies, anchors and joints that the player edits.
export function fabricate(api,center,d,frame){
  const {spawn,connect}=api;
  const at=x=>center.clone().add(x);
  if(!frame.length){
    for(const x of [-1.14,1.14])for(const y of [.9,2.7])
      frame.push(spawn('pillar',at(p(x,y,0)),new Q(),{fixed:true,paint:'night'}));
    frame.push(spawn('beam',at(node(0,0)),new Q(),{fixed:true,paint:'ocean'}));
  }
  const moving=[];
  for(let i=1;i<=d.count;i++){
    const data={points:[[-.2,-.2],[.2,-.2],[.2,.2],[-.2,.2]],depth:.4};
    moving.push(spawn('custom',at(node(d.count,i)),new Q(),{mass:9,data,paint:'sun'}));
  }
  const load=spawn('crate',at(node(d.count,d.count+1)),new Q(),{mass:36,paint:'cobalt'});
  moving.push(load);
  const all=[frame.at(-1),...moving];
  const joints=d.edges.map(e=>{
    const a=e.column?frame[e.column===1?2:0]:all[e.from],b=all[e.to];
    return connect(a,b,e.kind,pos(a).add(new V(...e.a)),'x',
      {end:pos(b).add(new V(...e.b)),length:e.length,stiffness:d.k,damping:d.d});
  });
  return {moving,load,joints};
}
export function measure(load,goal){
  const start=pos(load);
  let min=0,max=0,tail=0,samples=0,floor=start.y,spin=0;
  return {
    sample(t){
      const a=pos(load),x=a.z-start.z;
      min=Math.min(min,x);max=Math.max(max,x);floor=Math.min(floor,a.y);
      if(t>1.55){
        tail+=Math.hypot(x,v(load.body.linvel()).length()*.32);
        spin+=v(load.body.angvel()).length();samples++;
      }
    },
    result(){
      const travel=max-min,remaining=tail/Math.max(1,samples);
      const control=spin/Math.max(1,samples);
      const reward=goal==='brake'?1-remaining*.86-control*.04-travel*.045:
        .44*remaining+.22*travel-control*.035;
      const score=Math.round(clamp(reward-(floor<.53 ? .66 : 0),0,1)*100);
      return {pass:score>=65&&floor>=.53,score,travel:round(travel),floor:round(floor),tail:round(remaining)};
    }
  };
}

export function createLab(api){
  const {robot,objects,links,attached,kit,remember,drop,conditions,storage}=api;
  const book=archive(storage);
  let trial=null,automatic=false,ran=false,last=null;
  const direction=new V(),still=new V();
  function cancel(){
    if(trial)for(const o of trial.owned)delete o.experiment;
    trial=null;
  }
  function reset(){
    cancel();ran=false;last=null;
  }
  function locate(){
    return [[0,6],[6,2],[-6,3],[6,-7],[-6,-7],[0,-8]].map(([x,z])=>p(x,0,z))
      .find(c=>objects.slice(2).every(o=>{
        const at=pos(o);
        return Math.abs(c.x-at.x)>3||Math.abs(c.z-at.z)>3.2;
      })&&pos(robot).setY(0).distanceTo(c)>2.1);
  }
  const cargo=()=>objects.filter(o=>eligible(o,attached));
  function start(goal,say,focus=true,options){
    if(trial)return false;
    if(goal==='delivery'){
      const {load,offset}=options;
      if(!cargo().includes(load)||objects.length>127||links.length>295){
        say('Нужны свободный груз и место для креплений и стоек.');return false;
      }
      const plan=project(api,load,offset,book.records,say,focus);
      if(!plan)return false;
      load.experiment=true;ran=true;
      trial={...plan,goal,say,results:[],stage:plan.label()};
      return true;
    }
    const center=locate();
    ran=true;
    if(!center||availableParts(objects)<8||links.length>cap.links-13){
      say('Нужно свободное место для стенда и восемь деталей в запасе.');return false;
    }
    const {gravity,wind}=conditions();
    if(gravity<=0){say('Без тяжести подвеска отдыхает. Включи гравитацию.');return false}
    remember();
    trial={center,gravity,wind,goal,frame:[],owned:[],results:[],elapsed:0,stage:'Подготовка',say};
    if(focus)api.view(center);
    say(goal==='brake'?'Задача — погасить удар. Попробую обойтись без кратера.':
      'Проверю, какая подвеска дольше качается. Ради науки, конечно.');
    return true;
  }
  function removeSample(t){
    if(!t.sample)return;
    for(const o of t.sample.moving)drop(o);
    t.sample=null;
  }
  function assemble(t,design){
    api.sound?.('spring',.7,1,t.center);
    removeSample(t);
    t.sample=fabricate(api,t.center,design,t.frame);
    t.owned=[...t.frame,...t.sample.moving];
    for(const o of t.owned)o.experiment=true;
  }
  function interrupted(t){
    if(t.owned.some(o=>!objects.includes(o)))return true;
    if(t.sample){
      const own=t.sample.joints;
      if(own.some(j=>!links.includes(j))||t.owned.some(o=>attached(o).some(j=>!own.includes(j))))return true;
    }
    const c=conditions();
    return c.gravity!==t.gravity||c.wind!==t.wind;
  }
  function tick(dt){
    const t=trial;if(!t)return null;
    if(t.goal==='delivery'){
      if(interrupted(t)||objects.length>cap.parts||links.length>cap.links){cancel();t.say('Условия изменились. Прерву расчёт.');return null}
      const state=t.tick(dt);t.stage=t.label();
      if(!state){cancel();return null}
      if(state.record){last=state.record;book.add(last);cancel()}
      return state.response;
    }
    if(interrupted(t)||availableParts(objects)<(t.frame.length?3-t.sample.moving.length:8)||links.length-(t.sample?.joints.length||0)>cap.links-13){
      cancel();t.say('Условия изменились. Этот замер пропущу.');return null;
    }
    const {center,goal,wind,gravity}=t;
    const delta=direction.subVectors(center,robot.body.translation()).setY(0);
    const yaw=Math.atan2(delta.x,delta.z);
    const target=t.sample?pos(t.sample.load):center.clone().setY(1.65);
    const response={move:still,yaw,attention:{point:target,work:0},status:t.stage};
    t.elapsed+=dt;
    if(t.stage==='Подготовка'){
      if(delta.length()>3.35&&t.elapsed<5){response.move=delta.normalize().multiplyScalar(.69);return response}
      t.elapsed=0;t.stage='Проектирование';
      t.next=propose(book.records,goal,gravity,wind);t.say(t.next.idea);
    }else if(t.stage==='Проектирование'){
      response.attention.work=t.elapsed;
      kit.flash(target,0x4bf9e7,.1);
      if(t.elapsed>=1.15){
        assemble(t,t.next.design);t.stage='Установка';t.elapsed=0;
      }
    }else if(t.stage==='Установка'&&t.elapsed>=1.1){
      t.meter=measure(t.sample.load,goal);
      const body=t.sample.load.body;
      body.applyImpulse(p(0,0,body.mass()*2.9),true);
      api.sound?.('pulse',.65,1.25,t.center);
      kit.flash(target,0xffac37,.31);
      t.elapsed=0;t.stage='Испытание';
    }else if(t.stage==='Испытание'){
      t.meter.sample(t.elapsed);
      if(t.elapsed>=2.7){
        const result={goal,gravity,wind,design:t.next.design,parent:t.next.parent,idea:t.next.idea,...t.meter.result()};
        book.add(result);t.results.push(result);last=result;
        t.stage='Сравнение';t.elapsed=0;
        t.say((result.pass?'Работает! ':'Есть над чем подумать. ')+result.score+' из ста. Размах '+Math.round(result.travel*100)+' сантиметров.');
      }
    }else if(t.stage==='Сравнение'&&t.elapsed>=1.65){
      if(t.results.length<3){
        t.next=propose(book.records,goal,gravity,wind);
        t.stage='Проектирование';t.elapsed=0;t.say(t.next.idea);
      }else{
        const best=t.results.reduce((a,b)=>a.score>b.score?a:b);
        if(best!==last)assemble(t,best.design);
        last=best;
        t.say((best.pass?'Оставляю лучший вариант. ':'Порог не пройден. Сохраню и ошибки. ')+best.score+' из ста.',5);
        for(const o of t.owned)o.prototypePart=true;
        cancel();
      }
    }
    return response;
  }
  function auto(say,known=[]){
    if(!automatic||ran)return false;
    const load=known.find(o=>eligible(o,attached)&&v(o.body.linvel()).length()<.55);
    if(!load)return false;
    const at=pos(load);
    const halfHeight=support(load.type,load.body.rotation(),p(0,1,0));
    const offset=p(0,Math.max(.5,2.45+halfHeight-at.y),0);
    if(!start('delivery',say,false,{load,offset}))return false;
    say('Освобожу пол. Подвешу деталь выше головы и проверю, не раскачается ли.');
    return true;
  }
  function report(){
    return {active:!!trial,goal:trial?.goal,stage:trial?.stage,attempt:trial?Math.min(3,trial.results.length+(trial.stage==='Сравнение'?0:1)):0,
      scores:trial?.results.map(r=>r.score),total:book.records.length,score:last?.score,automatic};
  }
  return {book,start,auto,tick,report,cancel,reset,cargo,get active(){return !!trial},get target(){return trial?.target},
    owns:o=>!!o?.experiment,setAuto:value=>{automatic=value}};
}
