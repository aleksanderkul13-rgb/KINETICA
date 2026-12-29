// Замеры ума К-01 без графики. Запуск: node tests/bench.mjs build|carry|deck|wheel [номер части]
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {availableParts,V,Q,q,v,dt,parts,tilt,shaftSpeed,createWorld,addBody,bearing,applyGyro,makeLink,removeLink,
  holdDeck,safeguard,rebuildSuspension,driveBearing,defaultSettings} from '../src/physics.js';
import {customModel} from '../src/sketch.js';
import {stepDevices,startsOn} from '../src/devices.js';
import {createWelder} from '../src/rigid.js';
import {createTech} from '../src/tech.js';
import {createRobot} from '../src/robot.js';
import {createMind} from '../src/intellect.js';
import {createLab} from '../src/invention.js';
await R.init();

function random(seed){ // повторяемая случайность
  return ()=>{
    seed|=0;seed=seed+0x6D2B79F5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const turned=a=>new Q().setFromAxisAngle(new V(0,1,0),a);

export function createSim({seed,worth,stand=true,think=()=>0,storage,at=new V(0,.925,0)}){
  const rand=random(seed);Math.random=rand;
  const world=createWorld(),scene=new T.Scene(),objects=[],links=[],settings=defaultSettings();
  const robot=createRobot({world,scene,position:at});
  let mind,connections=0,falls=0,wasFallen=false,time=0,archive='[]';
  const attached=o=>links.filter(l=>l.a===o||l.b===o);
  const welder=createWelder({world,objects,links});
  const detach=l=>{removeLink(world,l);links.splice(links.indexOf(l),1);welder.touch();welder.refresh()};
  function spawn(type,p,rot=new Q(),o={}){
    const model=o.data?customModel(o.data):null;
    const body=addBody(world,type,p,rot,o.mass,o.fixed,model);
    Object.assign(body,{size:model?.size,data:o.data,root:new T.Object3D(),paint:o.paint,active:o.active??startsOn[type]??true,rpm:o.rpm??(type==='conveyor'?60:45),charge:o.charge,gain:o.gain??100});
    if(o.fragment)body.fragment=true;
    objects.push(body);return body;
  }
  const connect=(...args)=>{const l=makeLink(world,...args);links.push(l);welder.touch();welder.refresh();return l};
  function drop(o){
    mind.forget(o);tech.forget(o);attached(o).forEach(detach);
    objects.splice(objects.indexOf(o),1);world.removeRigidBody(o.body);
  }
  function split(o){ // то же, что split в game.js, но без графики
    const joints=attached(o);
    if(joints.length){joints.forEach(detach);return 'Снял крепления · '+joints.length+'.'}
    if(!availableParts(objects)||o.mass<2||o.fragment)return 'Дальше резать нельзя.';
    const [w,h,d]=o.size||parts[o.type][1],fit=(x,a,b)=>Math.max(a,Math.min(b,x));
    const x=fit(Math.floor(w*5),1,16)/20,y=fit(Math.floor(h*10),1,22)/20;
    const data={points:[[-x,-y],[x,-y],[x,y],[-x,y]],depth:Math.min(1,d)};
    const p=v(o.body.translation()),r=q(o.body.rotation()),mass=o.mass/2;
    drop(o);
    for(const side of [-1,1]){
      const dir=new V(side,0,0).applyQuaternion(r);
      const half=spawn('custom',p.clone().addScaledVector(dir,x+.01),r,{mass,data,fragment:true});
      half.body.setLinvel(dir.multiplyScalar(.81),true);
    }
    return 'Разрезал деталь. Обе половины можно использовать.';
  }
  const kit={fit(){},flash(){}},remember=()=>{};
  const lab=createLab({robot,objects,links,attached,kit,remember,drop,spawn,connect,view(){},
    conditions:()=>settings,storage:{getItem:()=>archive,setItem:(k,x)=>{archive=x}},random:rand});
  const tech=createTech({world,objects,robot,attached,spawn});
  mind=createMind({world,tech,worth,think,storage,spawn,drop,detach,robot,objects,links,attached,kit,lab,remember,split,gravity:()=>9.81,
    paint:(o,color)=>{o.paint=color},connect:(...args)=>{
      const l=connect(...args);connections++;l.order=mind.report().action;return l;
    },
    ground:()=>new V(robot.body.translation().x,.025,robot.body.translation().z)});
  let deck,base;
  if(stand){
    base=spawn('base',new V(0,.36,0),new Q(),{fixed:true});
    deck=spawn('deck',new V(0,.72,0));bearing(world,base,deck);
  }
  return {tech,welder,detach,world,robot,objects,links,mind,lab,spawn,drop,connect,rand,
    get connections(){return connections},get falls(){return falls},get time(){return time},
    step(grab=false,manual=false){
      welder.step();
      for(const l of links){
        if(l.bearingAxis)driveBearing(l);
        else if(l.end)rebuildSuspension(world,l,true);
      }
      if(deck)applyGyro(deck.body,settings);
      for(const o of objects)if(o.type==='gyro'&&o.active){ // как в game.js
        const l=links.find(l=>l.kind==='weld'&&(l.a===o||l.b===o)),t=l?(l.a===o?l.b:l.a):o;
        applyGyro(t.body,{stabilizer:true,x:true,z:true,gain:o.gain},Math.max(.002,Math.min(1,t.mass/180)));
      }
      mind.dream.flightSafety();stepDevices({world,objects,links,robot});tech.step();
      const move=mind.step(dt,manual,grab);
      robot.step(dt,move,mind.yaw,mind.attention);
      world.step();{const [a,b]=objects;if(b?.type==='deck')holdDeck(a,b)}safeguard(objects);robot.sync();time+=dt;
      if(robot.fallen&&!wasFallen)falls++;
      wasFallen=robot.fallen;
    },
    free(){robot.dispose();world.free()}};
}

// Насколько глубоко детали зашли друг в друга.
export function worst(list,links=[]){let m=0;for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){if(list[i].type==='base'||list[j].type==='base')continue;if(links.some(l=>l.a===list[i]&&l.b===list[j]||l.b===list[i]&&l.a===list[j])||list[i].body.whole&&list[i].body.whole===list[j].body.whole)continue;const c=list[i].collider.contactCollider(list[j].collider,0);if(c)m=Math.max(m,-c.distance)}return m}
export function workshop(seed,worth,style='auto'){
  const s=createSim({seed,worth}),{spawn}=s,r=()=>(s.rand()-.5)*2.5;
      spawn('crate',new V(-4.3,.46,-1.7),turned(.15));
      spawn('crate',new V(-5.4,.46,-1.62),turned(-.04));
      spawn('crate',new V(-5.31,1.38,-1.66),turned(-.08));
      spawn('beam',new V(2.94,.14,-4.32),turned(-.5));
      spawn('pillar',new V(4.66,.91,-3.95));
      spawn('motor',new V(3.4+r(),.75,3.6+r()));spawn('wheel',new V(5+r(),.8,1+r()));
      spawn('panel',new V(-3.5+r(),.4,5+r()));spawn('gyro',new V(-1+r(),.6,6+r()));
      s.mind.configure({on:true,style});
  return s;
}

// Считаем три исходные задачи в расстановке, отдельно от всех строек базы.
// Один и тот же проект может несколько раз потерять крепление и вернуться в строй.
export function assemblyStats(s){
  const given=new Set(s.objects),done=new Set(),working=new Set(),history=new Map(),active=new Map();
  let attempts=0,repeatWelds=0,repairs=0,last;
  function recipe({a,b,kind}){
    if(!given.has(a)||!given.has(b))return;
    if(kind==='hinge'&&[a.type,b.type].sort().join()==='motor,wheel')return 'axle';
    if(kind==='weld'&&[a.type,b.type].sort().join()==='gyro,panel')return 'stabilizer';
    if(kind==='weld'&&a.type==='crate'&&b.type==='crate')return 'tower';
  }
  function loaded(l,kind){
    const {a,b,drive}=l;
    if(kind==='axle')return drive?.active&&Math.abs(shaftSpeed(l))>2*Math.PI/30;
    if(kind==='tower')return Math.abs(a.body.translation().y-b.body.translation().y)>.76&&
      Math.max(v(a.body.linvel()).length(),v(b.body.linvel()).length())<.35;
    const [panel,gyro]=a.type==='panel'?[a,b]:[b,a];
    return gyro.active&&gyro.gain>0&&tilt(panel)<8&&v(panel.body.angvel()).length()<.5;
  }
  function step(action){
    if(action!==last&&['axle','stabilizer','tower'].includes(action))attempts++;
    last=action;
    for(const l of active.keys())if(!s.links.includes(l))active.delete(l);
    for(const l of s.links){
      let row=active.get(l);
      if(!row){
        const kind=recipe(l);if(!kind||l.order!==kind)continue;
        const old=history.get(l.a)?.has(l.b);
        if(old&&l.kind==='weld')repeatWelds++;
        if(done.has(kind)&&![...active.values()].some(t=>t.kind===kind))repairs++;
        for(const [a,b] of [[l.a,l.b],[l.b,l.a]]){
          if(!history.has(a))history.set(a,new Set());
          history.get(a).add(b);
        }
        active.set(l,row={kind,frames:0});done.add(kind);
      }
      if(working.has(row.kind))continue;
      row.frames=loaded(l,row.kind)?row.frames+1:0;
      if(row.frames>=36)working.add(row.kind);
    }
  }
  return {step,report:()=>({builds:done.size,of:3,working:working.size,attempts,repeatWelds,repairs,connections:s.connections,
    axles:+working.has('axle'),platforms:+working.has('stabilizer'),towers:+working.has('tower')})};
}

const tests={
  // 12 расстановок по 2 минуты. В каждой возможны 3 сборки.
  build(part){
    for(let k=0;k<3;k++){
      const s=workshop(part*10+k,undefined,'forge'); // сборки по рецептам делает «Инженер»
      const stats=assemblyStats(s);let idle=0,longest=0;
      for(let i=0;i<60*120;i++){
        s.step();
        const {action}=s.mind.report();stats.step(action);
        idle=action||s.lab.active?0:idle+dt;
        longest=Math.max(longest,idle);
      }
      add({...stats.report(),falls:s.falls,longestIdle:Math.round(longest)});s.free();
    }
  },
  // Приказ собрать привод, когда мотор и колесо лежат далеко друг от друга.
  carry(part){
    for(const gap of [5,8.5,12]){
      const s=createSim({seed:part,stand:false,at:new V(-6,.025,0)}),z=2+(part-2)*2;
      s.spawn('motor',new V(-4.5,.45,z));s.spawn('wheel',new V(-4.5+gap,.53,z));
      for(let i=0;i<30;i++)s.step();
      s.mind.order('axle');
      for(let i=0;i<60*45&&!s.links.length;i++)s.step();
      add({gap,done:s.links.length?1:0,of:1,falls:s.falls});s.free();
    }
  },
  // Спуск со стенда и подъём на него: приказ покрасить ящик.
  deck(part){
    const paint=(kind,s,x,y,z)=>{
      const o=s.spawn('crate',new V(x,y,z));
      for(let i=0;i<60;i++)s.step();
      s.mind.order('paint',o);
      for(let i=0;i<60*40&&!o.paint;i++)s.step();
      add({kind,done:o.paint?1:0,of:1,falls:s.falls});s.free();
    };
    for(const n of [part,part+4])if(n<=6)
      paint('down',createSim({seed:n}),6*Math.cos(n*1.05),.46,6*Math.sin(n*1.05));
    if(part<=3)paint('up',createSim({seed:part,at:new V(-6,.025,5.6)}),.3*part,1.4,0);
  },
  // Колёса катятся наперерез на 5 м/с. Считаем попадания.
  wheel(part){
    for(const mass of [10,65]){
      const s=createSim({seed:part,stand:false,at:new V(-8,.025,0)}),speed=5;
      const goal=s.spawn('crate',new V(8,.46,0));
      for(let i=0;i<30;i++)s.step();
      s.mind.order('paint',goal);
      let spotted,thrownAt,ball,thrown=0,hits=0,hit=false;
      for(let i=0;i<60*60&&!goal.paint;i++){
        if(i%150===60&&thrown<4){
          if(ball)s.drop(ball);
          const p=s.robot.body.translation(),side=thrown%2?1:-1;
          const lead=s.robot.body.linvel().x*(5/speed)+(s.rand()-.5)*.5;
          ball=s.spawn('wheel',new V(p.x+lead,.53,side*5+p.z),new Q(),{mass});
          ball.body.setLinvel(new V(0,0,-side*speed),true);
          ball.body.setAngvel(new V(-side*speed/.52,0,0),true);
          thrown++;hit=false;spotted=false;thrownAt=i;
        }
        s.step();
        if(process.env.TRACE&&ball&&!hit){
          if(!spotted&&s.mind.eyes.threat){spotted=true;console.log('eta',s.mind.eyes.threat.eta)}
          if((i-thrownAt)%15===0&&i-thrownAt<=60)console.log(i-thrownAt,s.robot.body.linvel().x.toFixed(2));
        }
        if(ball&&!hit){
          for(const b of s.robot.bodies)for(let k=0;k<b.numColliders();k++)
            s.world.contactPair(b.collider(k),ball.collider,()=>{hit=true});
          if(hit)hits++;
        }
      }
      add({mass,thrown,hits,falls:s.falls});s.free();
    }
  }
};
const total={};
function add(row){
  console.log(JSON.stringify(row));
  for(const [k,n] of Object.entries(row))if(!['gap','kind','mass','longestIdle'].includes(k))total[k]=(total[k]||0)+n;
}
const [,,mode='build',part]=process.argv;
if(process.argv[1]?.endsWith("bench.mjs")){
if(!tests[mode])throw Error('Режимы: '+Object.keys(tests).join(', '));
for(const n of part?[+part]:[1,2,3,4])if(mode!=='carry'||n<4)tests[mode](n);
console.log('ИТОГО',mode,JSON.stringify(total));
}
