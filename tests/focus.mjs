import assert from 'node:assert/strict';
import {V} from '../src/physics.js';
import {createSim} from './bench.mjs';

const modes=['normal','other','target','robot','anger','manual','off','remove','cancel'];
for(const mode of modes){
  const s=createSim({seed:3,stand:false,at:new V(-5,.025,0)}),m=s.mind;
  const goal=s.spawn('crate',new V(5,.46,0)),other=s.spawn('beam',new V(1,.13,-6.8));
  for(let i=0;i<60;i++)s.step();
  m.configure({on:true,goal:false,invent:false,create:false});
  m.order('paint',goal);
  let replacement;
  try{
    for(let i=0;i<75*60;i++){
      const hold=i>=46&&i<346;
      if(i===46){
        if(mode==='anger')for(let j=0;j<3;j++)m.mood.feel('push');
        if(mode==='off')s.robot.setPower(false);
        if(mode==='remove'||mode==='cancel'){
          s.drop(goal);replacement=s.spawn('crate',new V(5,.46,0));m.notice(replacement);
          assert.equal(m.retry?.action,'paint');
          assert(!m.retry.target);
          if(mode==='cancel')m.order('dismissRetry');
        }
      }
      if(i===346){
        if(mode==='remove')m.order(m.retry.action,replacement);
        if(mode==='off')s.robot.setPower(true);
      }
      s.step(hold?(mode==='target'?goal:mode==='other'?other:mode==='robot'?s.robot:null):null,hold&&mode==='manual');
      const painted=(replacement||goal).paint;
      if(hold&&['remove','target','robot','manual','off'].includes(mode))assert(!painted,mode);
      if(mode==='cancel'){
        assert(!m.retry&&!painted);
        if(i>760)break;
      }
      if(painted){console.log(mode,(i/60).toFixed(2));break}
      if(mode==='other'&&i===345)assert.fail('посторонняя балка блокирует работу');
    }
    if(mode!=='cancel')assert((replacement||goal).paint,mode);
    assert(!m.retry);
  }finally{s.free()}
}
console.log('Focus OK',modes.length);
