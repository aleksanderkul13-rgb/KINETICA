// Длинная проверка движения по исходной сетке аудита. Запускается отдельно от npm test.
import assert from 'node:assert/strict';
import {V,Q,v,dt} from '../src/physics.js';
import {createSim} from './bench.mjs';
import {supportImpulse} from './impact.mjs';

for(const mode of ['clear','near','missing','off','beam']){
  let done=0;
  for(let k=0;k<16;k++){
    const angle=Math.PI*k/8,dir=new V(Math.cos(angle),0,Math.sin(angle));
    const s=createSim({seed:12+k,at:dir.clone().multiplyScalar(mode==='near'?6.8:8.4).setY(.025)});
    const {robot,mind}=s;
    const label=mode+' '+k*22.5+'°';
    let block,removed=false;
    if(mode==='beam'){
      const rot=new Q().setFromAxisAngle(new V(0,1,0),-angle+Math.PI/2);
      block=s.spawn('beam',dir.clone().multiplyScalar(5.5).setY(1.42).add(new V(-dir.z*1.41,0,dir.x*1.41)),rot,{fixed:true});
    }
    const box=s.spawn('crate',new V(.45,1.4,0));
    for(let i=0;i<60;i++)s.step();
    mind.configure({create:mode!=='off'});mind.order('paint',box);
    for(let i=0;i<60*55&&!box.paint;i++){
      const before=v(robot.body.translation());s.step();
      const steps=s.objects.filter(o=>o.data?.step&&o.fixed);
      if(steps.length===8&&mode==='missing'&&!removed){s.drop(steps[5]);removed=true}
      if(mode==='off')assert.equal(steps.length,0,label);
      if(block)assert(!robot.touches(block),label);
      assert(before.distanceTo(robot.body.translation())<1,label+' скачок за один шаг');
    }
    if(mode==='missing')assert(removed,label);
    assert.equal(s.falls,0,label);
    if(mode==='off')assert(!box.paint&&mind.report().status.includes('лестниц'),label);
    else{assert(box.paint,label);done++}
    s.free();
  }
  console.log('Лестница',mode,done,'из 16, падений 0');
}
for(const power of [2.6,5.2,8])for(const stand of [true,false]){
  const times=[];let contacts=0,peak=0;
  for(const warm of [30,90,170])for(let dir=0;dir<16;dir++){
    const s=createSim({seed:11,stand,at:new V(0,stand?.925:.025,0)}),r=s.robot,h=r.bodyFor(r.eye);
    const label=[power,stand,warm,dir*22.5].join('/');
    r.mechanics.enabled=true;
    for(let i=0;i<warm;i++)s.step();
    r.push(new V(Math.sin(dir*Math.PI/8),.1,Math.cos(dir*Math.PI/8)).normalize(),power);
    let touch=0,last=0;
    for(let i=1;i<=600;i++){
      const before=v(r.body.translation());s.step();
      touch=Math.max(touch,supportImpulse(s.world,r,h));
      if(r.fallen)last=i*dt;
      assert(before.distanceTo(r.body.translation())<1,label+' скачок за один шаг');
    }
    assert(!r.fault&&!r.mechanics.broken,label+' поломка');
    assert(last<9&&r.state!=='Нет опоры',label+' не восстановил опору');
    if(power===2.6)assert.equal(s.falls,0,label);
    times.push(last);contacts+=Number(touch>0);peak=Math.max(peak,touch);s.free();
  }
  times.sort((a,b)=>a-b);
  const median=(times[23]+times[24])/2;
  console.log(stand?'Стенд':'Пол',power,'м/с, контакты',contacts,'из 48, пик',peak.toFixed(2),'Н·с, медиана',median.toFixed(2),'с');
  const limits=power===2.6?[0,0,.1]:stand?(power===8?[14,200,4.4]:[7,100,3.8]):power===8?[5,122,4.05]:[0,0,3.65];
  assert(contacts<=limits[0]&&peak<=limits[1]&&median<limits[2],'ухудшилась защита при падении');
}
