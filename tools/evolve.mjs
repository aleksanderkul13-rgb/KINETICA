// Offline comparison only. Never rewrite the game or train on validation scenes.
import {workshop} from '../tests/bench.mjs';
import {baseWorth} from '../src/intellect.js';
let state=701;
const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
function mutate(parent){
  return Object.fromEntries(Object.entries(parent).map(([k,v])=>[k,Math.max(1,Math.min(120,v+Math.round(random()*20-10)))]));
}
function score(worth,seeds,seconds){
  let builds=0,falls=0;
  const previous=Math.random;
  try{
    for(const seed of seeds){
      const s=workshop(seed,worth,'forge');
      try{
        for(let i=0;i<60*seconds;i++)s.step();
        builds+=s.builds;falls+=s.falls;
      }finally{s.free()}
    }
  }finally{Math.random=previous}
  return {worth,builds,falls,value:10*builds-falls};
}
const generations=Number(process.argv[2]||20);
if(!Number.isInteger(generations)||generations<1||generations>20)throw Error('1–20');
let parents=[baseWorth],winner;
for(let g=1;g<=generations;g++){
  const results=Array.from({length:10},(_,i)=>score(mutate(parents[i%parents.length]),[81,82],60));
  results.sort((a,b)=>b.value-a.value);
  parents=results.slice(0,3).map(r=>r.worth);
  if(!winner||winner.value<results[0].value)winner=results[0];
  console.log('generation',g,JSON.stringify(winner));
  if(winner.builds===6&&!winner.falls)break;
}
const validate=w=>score(w,[101,102,103],120);
console.log('baseline',JSON.stringify(validate(baseWorth)));
console.log('candidate',JSON.stringify(validate(winner.worth)));
