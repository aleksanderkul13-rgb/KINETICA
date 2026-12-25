import {createSim} from './bench.mjs';
import {V,Q,v} from '../src/physics.js';
import assert from 'node:assert/strict';
const turned=a=>new Q().setFromAxisAngle(new V(0,1,0),a);
let wins=0;
for(let n=0;n<10;n++){
  const s=createSim({seed:n}),{spawn}=s;
  s.robot.reset(new V(0,.925,0),.22+n*.005);
  const crate=spawn('crate',new V(-4.3,.46,-1.7),turned(.15));
      spawn('crate',new V(-5.4,.46,-1.62),turned(-.04));
      spawn('crate',new V(-5.31,1.38,-1.66),turned(-.08));
      spawn('beam',new V(2.94,.14,-4.32),turned(-.5));
      spawn('pillar',new V(4.66,.91,-3.95));

  s.mind.throwTo(crate,.5,-6.6);
  let hold=0;
  for(let i=0;i<1200&&hold<120;i++){
    s.step();
    hold=v(crate.body.translation()).distanceTo(new V(.5,.46,-6.6))<1.2?hold+1:0;
  }
  if(hold>=120)wins++;
  else console.log(n,crate.body.translation(),s.mind.log.slice(-3));
  s.free();
}
console.log(wins);
assert(wins>=9);
