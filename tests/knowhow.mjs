// Робот сам разбирается с каждой новой вещью и потом пользуется ею: телепорт, зарядка, фонарь, упавшая панель.
import assert from 'node:assert/strict';
import {V,Q,v,parts} from '../src/physics.js';
import {createSim} from './bench.mjs';
const at=o=>v(o.body.translation()),flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,x)=>m.set(k,x)}};
const run=(s,sec,stop)=>{for(let i=0;i<sec*60;i++){s.step();if(stop?.())return i/60}return sec};
const only=process.argv[2];
const cases={
  lessons(){
    for(const type of ['solar','battery','lamp','charger','printer','conveyor','teleport','drone']){
      const s=createSim({seed:3,stand:false,at:new V(-9.5,.025,0),storage:store()});
      const o=s.spawn(type,new V(-6,parts[type][1][1]/2+.02,0));if(type==='teleport')s.spawn('teleport',new V(5,.07,4));
      s.spawn('crate',new V(-8,.46,2.6));s.mind.configure({on:true,goal:false,invent:false});run(s,1.4);if(s.mind.play.active!=='gadget')s.mind.order('gadget');
      const start=s.mind.play.active;const t=run(s,45,()=>!s.mind.play.active);
      console.log(type.padEnd(9),t.toFixed(0)+' с',s.mind.log.find(l=>l.length)||'','| падений',s.falls);
      assert.equal(start,'gadget',type+' не заинтересовал');assert(t<44,type+' не закончил');
      const fresh=JSON.stringify(s.mind.report());s.mind.order('gadget');if(type!=='teleport')assert(!s.mind.play.active,type+' изучен один раз');s.free();
    }
  },
  teleport(){ // срезает путь, когда через площадки короче
    const mem=store();mem.setItem('kinetica_devices_v1','["teleport"]');
    const s=createSim({seed:2,stand:false,at:new V(-9,.025,-9),storage:mem});s.spawn('teleport',new V(-7,.07,-8));s.spawn('teleport',new V(8,.07,7));
    const k=s.spawn('crate',new V(10,.46,9));run(s,1);s.mind.order('paint',k);let seen=false;const t=run(s,60,()=>{if(/телепорт/.test(s.mind.report().status))seen=true;return k.paint});
    console.log('через телепорт за',t.toFixed(0)+' с',seen);assert(k.paint&&seen&&t<22);assert.equal(s.falls,0);s.free();
  },
  charge(){ // садится батарея - идёт к зарядке сам
    const s=createSim({seed:4,at:new V(5,.025,5)}),c=s.spawn('charger',new V(-7,.81,3),new Q().setFromAxisAngle(new V(0,1,0),Math.PI/2));s.spawn('battery',new V(-7,.46,5.5),new Q(),{charge:1});
    s.mind.configure({on:true,goal:false,invent:false});run(s,2);s.mind.daily.cell=.2;const t=run(s,60,()=>s.mind.daily.cell>.95);
    console.log('зарядился за',t.toFixed(0)+' с, до зарядки',flat(at(s.robot),at(c)).toFixed(1)+' м');assert(s.mind.daily.cell>.95);assert(flat(at(s.robot),at(c))<1.8);s.free();
  },
  evening(){ // темнеет - включает фонарь; упавшую панель поднимает и поворачивает к свету
    const s=createSim({seed:5,at:new V(5,.025,5)}),l=s.spawn('lamp',new V(6,.96,-3),new Q(),{active:false});s.mind.configure({on:true,goal:false,invent:false});
    run(s,2);s.tech.clock.t=.72;const t=run(s,50,()=>l.active);console.log('включил свет за',t.toFixed(0)+' с');assert(l.active);s.free();
    const z=createSim({seed:6,at:new V(5,.025,5)}),p=z.spawn('solar',new V(7,.6,1),new Q().setFromAxisAngle(new V(1,0,0),1.7));z.mind.configure({on:true,goal:false,invent:false});
    run(z,4);const u=run(z,70,()=>new V(0,1,0).applyQuaternion(p.body.rotation()).y>.95&&(p.output||0)>.5&&!z.mind.daily.active);console.log('поправил панель за',u.toFixed(0)+' с, даёт',(p.output||0).toFixed(2));assert(u<69);z.free();
  }
};
for(const [k,f] of Object.entries(cases))if(!only||only===k)f();
console.log('Know-how OK');
