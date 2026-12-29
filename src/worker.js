import R from '@dimforge/rapier3d-compat';
import {createQuest,unpack} from './quest.js';

// Фоновый поток: считает идеи, пока робот ходит и собирает.
const slim=r=>r&&{gene:r.gene,result:r.result,id:r.id};
let quest=null,id=0,told=0,shown=null;
const wait=()=>new Promise(r=>setTimeout(r));
function report(done){
  const best=quest.best;
  postMessage({id,tried:quest.tried,best:slim(best),solved:!!quest.solved,top:done||best!==shown?quest.pool.slice(0,6).map(r=>r.gene):undefined});
  shown=best;told=performance.now();
}
async function loop(mine){
  while(quest&&id===mine){
    const end=performance.now()+24;
    while(quest.solved===null&&performance.now()<end)quest.tick();
    if(quest.solved){report(true);quest=null;return}
    if(quest.best!==shown||performance.now()-told>250)report();
    await wait();
  }
}
const ready=R.init();
onmessage=async({data})=>{
  await ready;
  if(data.stop){quest=null;id=0;return}
  id=data.id;shown=null;
  let s=data.seed|0;const rand=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
  const job=unpack(data.job);
  quest=createQuest({job,rand,love:data.love,seeds:data.seeds,ban:new Map(data.ban),clock:()=>performance.now(),allowed:t=>!job.stock||job.stock[t]>0});
  loop(id);
};
postMessage({hello:true});
