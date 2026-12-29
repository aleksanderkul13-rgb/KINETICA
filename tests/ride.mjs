// Поездка: быстрее шага, с поворотами, от стены отъезжает, после поездки слезает на пол.
import assert from 'node:assert/strict';
import {V,Q,v,q} from '../src/physics.js';
import {createSim} from './bench.mjs';
import {buildRover} from '../src/rover.js';
let falls=0;
for(const seed of [1,2,4]){
  const s=createSim({seed,at:new V(6,.025,-5)}),{frame}=buildRover(s.spawn,s.connect,new V(7,0,-1+seed%4));
  s.mind.order('rideTest');
  let top=0,turn=0,yaw,path=0,last,perch=0,done=false;
  for(let i=0;i<85*60;i++){
    s.step();const r=s.mind.report(),p=v(frame.body.translation()).setY(0);
    if(r.ride==='tour'){
      top=Math.max(top,v(frame.body.linvel()).setY(0).length());if(last)path+=p.distanceTo(last);
      const d=new V(0,0,1).applyQuaternion(q(frame.body.rotation())),y=Math.atan2(d.x,d.z);
      if(yaw!==undefined)turn+=Math.abs(Math.atan2(Math.sin(y-yaw),Math.cos(y-yaw)));yaw=y;done=true;
    }
    last=p;
    if(done&&!r.ride){perch=s.robot.feet().y>.5?perch+1:0;assert(perch<360,'застрял на тележке: '+r.status);if(!perch&&s.robot.feet().y<.2)break}
  }
  console.log('путь',path.toFixed(0)+' м, до',top.toFixed(1)+' м/с, повороты',Math.round(turn*57)+'°');
  assert(top>1.4&&path>15&&turn>2);falls+=s.falls;s.free();
}
assert(falls<=2);
console.log('Ride OK');
