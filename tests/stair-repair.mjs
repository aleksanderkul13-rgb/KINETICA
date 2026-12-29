import assert from 'node:assert/strict';
import {V,Q,q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';

// Лестница из старой сцены. Независимая геометрия нужна, чтобы не
// проверять совместимость деталью, которую породил сам текущий планировщик.
function existingFlight(s,dir){
  const turn=new Q().setFromAxisAngle(new V(0,1,0),Math.atan2(dir.x,dir.z)-Math.PI/2);
  for(let i=1;i<=8;i++){
    const h=i*.05;
    const points=[[-.25,-h],[.25,-h],...i>1?[[.25,h-.1]]:[],[-.05,h],[-.25,h]];
    s.spawn('custom',dir.clone().multiplyScalar(7.25-.5*i).setY(h),turn,{fixed:true,data:{step:true,depth:1,points}});
  }
}

for(const mode of ['borrow','replace','twin','close','rotated','moved']){
  let done=0;
  for(let k=0;k<16;k++){
    const angle=Math.PI*k/8,dir=new V(Math.cos(angle),0,Math.sin(angle));
    const s=createSim({seed:240+k,at:dir.clone().multiplyScalar(mode==='close'?6.8:8.4).setY(.025)});
    const {mind}=s,label=mode+' '+k*22.5+'°';
    const box=s.spawn('crate',new V(.45,1.4,0));
    const flight=()=>s.objects.filter(o=>o.data?.step&&o.fixed);
    const supply=mode==='twin'||mode==='close',manual=mode==='borrow'||mode==='replace';
    let original,at,rotation,waiting=false;
    for(let i=0;i<60;i++)s.step();
    mind.configure({create:!supply});mind.order('paint',box);
    for(let i=0;i<60*39&&!box.paint;i++){
      if(supply&&i===180){
        assert.equal(flight().length,0,label);
        existingFlight(s,dir);
        if(mode==='twin')existingFlight(s,new V(-dir.z,0,dir.x));
      }
      if(!supply&&i>=240&&!original&&flight().length===8){
        original=flight()[5];
        if(mode==='rotated')s.objects[1].body.applyTorqueImpulse(new V(dir.z*25,12,-dir.x*25),true);
        else{
          if(manual){mind.configure({create:false});waiting=true}
          at=v(original.body.translation());rotation=q(original.body.rotation());
          if(mode==='replace')s.drop(original);
          else original.body.setTranslation(new V(10,.3,-9.6),true);
        }
      }
      if(waiting&&i===480){
        assert.equal(flight().length,mode==='replace'?7:8,label);
        assert(!box.paint,label);
        if(mode==='replace')s.spawn('custom',at,rotation,{fixed:true,data:original.data});
        else original.body.setTranslation(at,true);
        waiting=false;
      }
      s.step(mode==='borrow'&&waiting?original:null);
    }
    assert(supply||original,label);
    assert(!waiting&&box.paint,label+' поручение должно завершиться без повторной команды');
    assert.equal(flight().length,mode==='twin'?16:mode==='moved'?9:8,label);
    assert.equal(s.falls,0,label);
    done++;s.free();
  }
  console.log('Лестница',mode,done,'из 16, падений 0');
}
