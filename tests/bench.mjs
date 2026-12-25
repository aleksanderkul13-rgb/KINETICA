// Замеры ума К-01 без графики. Запуск: node tests/bench.mjs build|carry|deck|wheel [номер части]
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {V,Q,q,v,dt,parts,createWorld,addBody,bearing,applyGyro,makeLink,removeLink,
  rebuildSuspension,driveBearing,defaultSettings} from '../src/physics.js';
import {customModel} from '../src/sketch.js';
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

export function createSim({seed,worth,stand=true,at=new V(0,.925,0)}){
  const rand=random(seed);Math.random=rand;
  const world=createWorld(),scene=new T.Scene(),objects=[],links=[],settings=defaultSettings();
  const robot=createRobot({world,scene,position:at});
  let mind,builds=0,falls=0,wasFallen=false,time=0,archive='[]';
  const attached=o=>links.filter(l=>l.a===o||l.b===o);
  const detach=l=>{removeLink(world,l);links.splice(links.indexOf(l),1)};
  function spawn(type,p,rot=new Q(),o={}){
    const model=o.data?customModel(o.data):null;
    const body=addBody(world,type,p,rot,o.mass,o.fixed,model);
    Object.assign(body,{size:model?.size,data:o.data,root:new T.Object3D(),paint:o.paint});
    if(o.fragment)body.fragment=true;
    objects.push(body);return body;
  }
  const connect=(...args)=>{const l=makeLink(world,...args);links.push(l);return l};
  function drop(o){
    mind.forget(o);attached(o).forEach(detach);
    objects.splice(objects.indexOf(o),1);world.removeRigidBody(o.body);
  }
  function split(o){ // то же, что split в game.js, но без графики
    const joints=attached(o);
    if(joints.length){joints.forEach(detach);return 'Снял крепления · '+joints.length+'.'}
    if(objects.length>=152||o.mass<2||o.fragment)return 'Дальше резать нельзя.';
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
  mind=createMind({worth,spawn,drop,detach,robot,objects,links,attached,kit,lab,remember,split,gravity:()=>9.81,
    paint:(o,color)=>{o.paint=color},connect:(...args)=>{builds++;connect(...args)},
    ground:()=>new V(robot.body.translation().x,.025,robot.body.translation().z)});
  let deck;
  if(stand){
    const base=spawn('base',new V(0,.36,0),new Q(),{fixed:true});
    deck=spawn('deck',new V(0,.72,0));bearing(world,base,deck);
  }
  return {world,robot,objects,links,mind,lab,spawn,drop,connect,rand,
    get builds(){return builds},get falls(){return falls},get time(){return time},
    step(grab=false){
      for(const l of links){
        if(l.bearingAxis)driveBearing(l);
        else if(l.end)rebuildSuspension(world,l,true);
      }
      if(deck)applyGyro(deck.body,settings);
      const move=mind.step(dt,false,grab);
      robot.step(dt,move,mind.yaw,mind.attention);
      world.step();robot.sync();time+=dt;
      if(robot.fallen&&!wasFallen)falls++;
      wasFallen=robot.fallen;
    },
    free(){robot.dispose();world.free()}};
}

export function workshop(seed,worth){
  const s=createSim({seed,worth}),{spawn}=s,r=()=>(s.rand()-.5)*2.5;
      spawn('crate',new V(-4.3,.46,-1.7),turned(.15));
      spawn('crate',new V(-5.4,.46,-1.62),turned(-.04));
      spawn('crate',new V(-5.31,1.38,-1.66),turned(-.08));
      spawn('beam',new V(2.94,.14,-4.32),turned(-.5));
      spawn('pillar',new V(4.66,.91,-3.95));
      spawn('motor',new V(3.4+r(),.75,3.6+r()));spawn('wheel',new V(5+r(),.8,1+r()));
      spawn('panel',new V(-3.5+r(),.4,5+r()));spawn('gyro',new V(-1+r(),.6,6+r()));
      s.mind.configure({on:true});
  return s;
}

const tests={
  // 12 расстановок по 2 минуты. В каждой возможны 3 сборки.
  build(part){
    for(let k=0;k<3;k++){
      const s=workshop(part*10+k);
      let idle=0,longest=0;
      for(let i=0;i<60*120;i++){
        s.step();
        idle=s.mind.report().action||s.lab.active?0:idle+dt;
        longest=Math.max(longest,idle);
      }
      add({builds:s.builds,of:3,falls:s.falls,longestIdle:Math.round(longest)});s.free();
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
