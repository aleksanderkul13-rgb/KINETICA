// Любое поручение в любой сцене: робот либо делает, либо объясняет, почему не может. Ошибок и зависаний быть не должно.
import assert from 'node:assert/strict';
import {V,Q,v,catalog,parts} from '../src/physics.js';
import {createSim} from './bench.mjs';
const part=process.argv[2]===undefined?null:+process.argv[2];
const actions=['tower','axle','stabilizer','cart','stack','rideTest','pins','tidy','football','domino','pyramid','praise','gadget','quiet','rage','gate','invent','invent:haul','invent:throw','invent:lift','invent:topple','dream','dream:home','dream:rocket','dream:pads','visit:home','visit:rocket','rebuild:home','rebuild:pads'];
const onPart=['scan','paint','move','throw','break','pulse','magnet','invent','gate'];
let n=0,quiet=[];
function trial(name,fill,action,target){
  let base=0,mark=0;const s=createSim({seed:7,at:new V(3,.025,6),think:()=>base+performance.now()-mark});fill(s);
  const step=()=>{base+=16.67;mark=performance.now();s.step()};for(let i=0;i<20;i++)step();
  const before=s.mind.log[0];s.mind.order(action,target!==undefined?s.objects.filter(o=>o.type===target)[0]:undefined);
  for(let i=0;i<60*5;i++){step();if(i===130)s.robot.push(new V(1,.1,.3),3)}
  if(s.mind.log.length<2&&s.mind.log[0]===before)quiet.push(name+' '+action);
  for(const o of s.objects){const p=o.body.translation();assert(Number.isFinite(p.x+p.y+p.z)&&p.y>-.4,action+' '+o.type)}
  n++;s.free();
}
const scenes={
  'пусто':()=>{},
  'склад':s=>{for(let i=0;i<4;i++)s.spawn('pillar',new V(6+i*.9,.92,5));for(let i=0;i<4;i++)s.spawn('crate',new V(-7+i*1.2,.46,6));s.spawn('ball',new V(5,.4,-5));s.spawn('motor',new V(-5,.6,-5));s.spawn('wheel',new V(-6.5,.53,-5));s.spawn('panel',new V(8,.1,-3))},
  'каждого по одному':s=>catalog.forEach((t,i)=>s.spawn(t,new V(Math.sin(i*.274)*(i%2?7:10),parts[t][1][1]/2+.05,Math.cos(i*.274)*(i%2?7:10))))
};
const jobs=[];for(const [k,f] of Object.entries(scenes))for(const a of actions)jobs.push([k,f,a]);
for(const t of catalog)for(const a of onPart)jobs.push(['каждого по одному',scenes['каждого по одному'],a,t]);
for(const [i,j] of jobs.entries())if(part===null?i%6===0:i%6===part){try{trial(...j)}catch(e){e.message=j[0]+' · '+j[2]+' · '+(j[3]||'')+': '+e.message;throw e}}
console.log('поручений',n,quiet.length?'молча: '+quiet.slice(0,8).join(', '):'');console.log('Orders OK');
