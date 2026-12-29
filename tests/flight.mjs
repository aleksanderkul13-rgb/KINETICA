// За полёт отвечает бортовой контроллер. Потеря связи с К-01 допустима,
// потеря двигателя требует снять тягу со всех оставшихся винтов.
import assert from 'node:assert/strict';
import {V,v} from '../src/physics.js';
import {validPilot,rocketOf} from '../src/flight.js';
import {createSim} from './bench.mjs';

for(const seed of [3,5])for(const mode of ['normal','power','g25','remove','split','freeze','off']){
  let clock=0;
  const s=createSim({seed,at:new V(2,.025,6),think:()=>clock+=.04});
  const d=s.mind.dream,step=()=>{clock+=1000/60;s.step()};
  const label=mode+' №'+seed;
  try{
    s.mind.configure({on:true,invent:false});
    // В ранних главах уже есть нужные здания. Саму ракету строит К-01.
    d.load({list:['home','power','workshop','beacon'].map((id,i)=>({
      id,name:id,at:[(i%2?1:-1)*9.2,0,i<2?-9.2:0],yaw:0,radius:1,finished:true,opened:true,slots:[],level:2
    }))},s.objects);
    s.mind.order('dream:rocket');
    for(let i=0;i<60*110&&!d.find('rocket')?.flying;i++)step();
    const b=d.find('rocket');assert(b?.flying,label);
    const {fans,body}=rocketOf(b),initial=v(body.body.translation());
    const live=()=>fans.filter(x=>s.objects.includes(x)&&x.active).length;
    const ok=['normal','power','off'].includes(mode);
    const pilot=d.save(s.objects).list.find(t=>t.id==='rocket').pilot;
    assert(validPilot(pilot));
    assert(!validPilot({...pilot,t:Infinity})&&!validPilot({...pilot,speed:[0,0]}));
    if(mode==='g25')s.world.gravity=new V(0,-25,0);
    let peak=0,stopped=false;
    for(let i=1;i<=60*15;i++){
      step();
      peak=Math.max(peak,body.body.translation().y-initial.y);
      if(!b.flying&&!stopped){
        stopped=true;
        assert.equal(live(),0,label);
        assert.equal(b.flights||0,Number(ok),label);
        assert.equal(b.flight.crash,!ok,label);
        if(ok)assert(peak>3.5&&b.best>3.5,label);
        else assert(b.flight.reason,label);
      }
      if(i===60){
        if(mode==='power')s.robot.setPower(false);
        if(mode==='off')s.mind.configure({on:false});
        if(mode==='remove')s.drop(fans[0]);
        if(mode==='split')s.links.filter(l=>l.a===fans[0]||l.b===fans[0]).forEach(s.detach);
        if(mode==='freeze')for(const o of fans)o.active=false;
      }
      if(!ok&&i>60)assert(!b.flying&&live()===0,label+' повторно включена тяга');
    }
    assert(stopped&&live()===0,label);
    if(mode==='split')assert(fans[0].cutout,'отделённый двигатель не заблокирован');
    assert.equal(b.flights||0,Number(ok),label);
    if(mode==='g25')assert(peak<.1);
    console.log(label,peak.toFixed(2),b.flights||0,'полётов');
  }finally{s.free()}
}
